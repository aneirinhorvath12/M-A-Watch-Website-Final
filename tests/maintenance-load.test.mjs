import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";

// Submits applications through the built Worker, then drains the job queue
// with the protected maintenance endpoint against real migrations in SQLite.
// Providers are stubbed. Every D1 statement, R2 operation and outbound fetch
// is counted per run. The default is the 300-application recruitment-day
// scenario (about 2 s locally); set LOAD_APPLICATIONS to change it.
const APPLICATIONS = Number(process.env.LOAD_APPLICATIONS ?? 300);
const ORIGIN = "https://mawatch.test";

function instrumentedFixture() {
  const sql = new DatabaseSync(":memory:");
  for (const name of readdirSync("drizzle").filter((n) => n.endsWith(".sql")).sort()) {
    sql.exec(readFileSync("drizzle/" + name, "utf8"));
  }
  // statements: every SQL statement executed. d1Calls: D1 round trips
  // (subrequests): statements outside a batch plus one per batch.
  const counts = { statements: 0, d1Calls: 0, batches: 0, r2: {}, fetch: {} };
  let inBatch = false;
  const executed = () => { counts.statements += 1; if (!inBatch) counts.d1Calls += 1; };
  const statement = (query) => {
    const prepared = sql.prepare(query);
    const bind = (...args) => ({
      bind,
      first: async () => { executed(); return prepared.get(...args) ?? null; },
      all: async () => { executed(); return { results: prepared.all(...args) }; },
      run: async () => { executed(); return { meta: prepared.run(...args) }; },
    });
    return bind();
  };
  const DB = {
    prepare: statement,
    async batch(statements) {
      counts.batches += 1;
      counts.d1Calls += 1;
      sql.exec("BEGIN");
      inBatch = true;
      try {
        const results = [];
        for (const item of statements) results.push(await item.run());
        sql.exec("COMMIT");
        return results;
      } catch (error) { sql.exec("ROLLBACK"); throw error; } finally { inBatch = false; }
    },
  };
  const objects = new Map();
  const r2 = (operation) => { counts.r2[operation] = (counts.r2[operation] ?? 0) + 1; };
  const stored = (key, entry) => ({
    key, size: entry.bytes.byteLength, etag: entry.etag, uploaded: entry.uploaded,
    customMetadata: entry.customMetadata, httpMetadata: entry.httpMetadata,
    body: entry.bytes, async arrayBuffer() { return entry.bytes.buffer; }, async blob() { return new Blob([entry.bytes]); },
  });
  const FILES = {
    async put(key, value, options = {}) {
      r2("put");
      const current = objects.get(key);
      if (options.onlyIf?.etagMatches && current?.etag !== options.onlyIf.etagMatches) return null;
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(await new Response(value).arrayBuffer());
      const entry = { bytes, etag: crypto.randomUUID(), uploaded: new Date(), customMetadata: options.customMetadata ?? {}, httpMetadata: options.httpMetadata ?? {} };
      objects.set(key, entry);
      return stored(key, entry);
    },
    async get(key) { r2("get"); const entry = objects.get(key); return entry ? stored(key, entry) : null; },
    async head(key) { r2("head"); const entry = objects.get(key); return entry ? stored(key, entry) : null; },
    async delete(key) { r2("delete"); objects.delete(key); },
    async list({ prefix = "", startAfter = "", limit = 1000 } = {}) {
      r2("list");
      const keys = [...objects.keys()].filter((key) => key.startsWith(prefix) && key > startAfter).sort().slice(0, limit);
      return { objects: keys.map((key) => stored(key, objects.get(key))), truncated: false };
    },
  };
  const env = {
    DB, FILES,
    ASSETS: { fetch: async () => new Response("Missing", { status: 404 }) },
    NEXT_PUBLIC_SITE_URL: ORIGIN,
    ADMIN_IDENTITY_HOSTS: "mawatch.test",
    PUBLICATION_CONTENT_MODE: "managed",
    APPLICATION_INTAKE_ENABLED: "true",
    MAINTENANCE_SCHEDULER_ENABLED: "true",
    APPROVED_APPLICANT_RETENTION_DAYS: "180",
    APPROVED_APPLICATION_PRIVACY_VERSION: "2026-12-17",
    RESEND_API_KEY: "re_load_test",
    EMAIL_FROM: "M&A Watch <updates@mawatch.test>",
    MALWARE_SCAN_WEBHOOK_URL: "https://scanner.mawatch.test/scan",
    MALWARE_SCAN_WEBHOOK_TOKEN: "scanner-secret",
    MAINTENANCE_TOKEN: "load-test-token",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const host = new URL(String(url)).host;
    counts.fetch[host] = (counts.fetch[host] ?? 0) + 1;
    if (host === "scanner.mawatch.test") return Response.json({ status: "clean" });
    if (host === "api.resend.com") return Response.json({ id: "email" });
    throw new Error(`Unexpected outbound request to ${host}`);
  };
  const reset = () => { counts.statements = 0; counts.d1Calls = 0; counts.batches = 0; counts.r2 = {}; counts.fetch = {}; };
  return { sql, env, counts, reset, restore: () => { globalThis.fetch = originalFetch; } };
}

test(`${APPLICATIONS} applications drain through one-minute maintenance runs at the default limit`, async (t) => {
  const { sql, env, counts, reset, restore } = instrumentedFixture();
  globalThis.__testCloudflareEnv = env;
  t.after(() => { restore(); delete globalThis.__testCloudflareEnv; sql.close(); });
  const { default: worker } = await import("../dist/server/index.js");
  const context = { waitUntil() {}, passThroughOnException() {} };
  const call = (path, init) => worker.fetch(new Request(ORIGIN + path, init), env, context);

  // Readiness seeds the settings row; then open recruitment as an administrator would.
  assert.equal((await call("/apply", { headers: { accept: "text/html" } })).status, 200);
  sql.prepare(`UPDATE application_settings SET open = 1, notification_recipients = ?, privacy_policy_version = '2026-12-17',
    retention_days = 180 WHERE id = 1`).run(JSON.stringify(["recruitment@mawatch.test"]));
  sql.prepare("UPDATE maintenance_state SET last_completed_at = ? WHERE id = 1").run(Date.now());

  const submitStarted = performance.now();
  for (let n = 0; n < APPLICATIONS; n++) {
    const form = new FormData();
    form.set("name", `Applicant ${n}`);
    form.set("university", "Example University");
    form.set("email", `applicant${n}@example.test`);
    form.set("divisions", n % 2 ? "finance" : "law");
    if (n % 2) for (const [i, slug] of ["technology", "media-telecoms", "energy-resources", "industrials", "consumer-retail", "healthcare", "financial-institutions", "real-estate"].entries()) {
      form.set(`industryRank-${slug}`, String(i + 1));
    }
    form.set("yearsToGraduation", "1");
    form.set("privacyConsent", "true");
    form.set("formStartedAt", String(Date.now() - 5_000));
    form.set("submissionKey", `load-${n}`);
    form.set("cv", new File(["%PDF-1.7\nload fixture"], "cv.pdf", { type: "application/pdf" }));
    const response = await call("/api/applications", {
      method: "POST", body: form,
      headers: { origin: ORIGIN, "sec-fetch-site": "same-origin", "cf-connecting-ip": `198.51.${n >> 8}.${n & 255}` },
    });
    assert.equal(response.status, 201, `application ${n}`);
  }
  const submitMs = performance.now() - submitStarted;
  const jobs = (where = "1") => sql.prepare(`SELECT COUNT(*) AS n FROM background_jobs WHERE ${where}`).get().n;
  const windows = sql.prepare("SELECT COUNT(DISTINCT submitted_at / 3600000) AS n FROM applicants").get().n;
  assert.equal(jobs("type = 'email' AND id LIKE 'job_applications_summary_%'"), windows, "one summary per window");
  assert.equal(jobs("payload LIKE '%new-application-admin%'"), 0, "no per-application administrator email");
  assert.equal(jobs(), APPLICATIONS * 2 + windows);

  const runs = [];
  const maintain = async () => {
    reset();
    const started = performance.now();
    const response = await call("/api/maintenance", {
      method: "POST", headers: { authorization: "Bearer load-test-token" },
    });
    const { summary } = await response.json();
    assert.equal(response.status, 200);
    runs.push({
      ms: performance.now() - started, processed: summary.processed, failed: summary.failed,
      statements: counts.statements, d1Calls: counts.d1Calls, batches: counts.batches,
      r2: Object.values(counts.r2).reduce((a, b) => a + b, 0), r2Detail: { ...counts.r2 },
      fetches: Object.values(counts.fetch).reduce((a, b) => a + b, 0),
    });
    return summary;
  };
  // Every due confirmation and CV scan, then the closed summary window.
  while ((await maintain()).processed > 0) assert.ok(runs.length <= APPLICATIONS, "queue drains");
  sql.prepare("UPDATE background_jobs SET run_after = 0 WHERE id LIKE 'job_applications_summary_%'").run();
  await maintain();

  assert.equal(jobs("status = 'succeeded'"), APPLICATIONS * 2 + windows);
  assert.ok(runs.every((run) => run.failed === 0 && run.processed <= 5));
  const full = runs.filter((run) => run.processed === 5);
  const worst = (field) => Math.max(...full.map((run) => run[field]));
  const report = {
    applications: APPLICATIONS,
    jobs: APPLICATIONS * 2 + windows,
    submitMsPerApplication: Number((submitMs / APPLICATIONS).toFixed(1)),
    runsToDrainDueJobs: runs.length - 2,
    fullRuns: full.length,
    perFullRun: full.length ? {
      d1Statements: worst("statements"), d1Batches: worst("batches"), d1Subrequests: worst("d1Calls"),
      r2Operations: worst("r2"), outboundFetches: worst("fetches"),
      maxWallMs: Math.round(worst("ms")), r2Detail: full.at(-1).r2Detail,
    } : null,
    idleRun: runs.at(-2),
  };
  t.diagnostic(JSON.stringify(report));
  if (full.length) {
    // Guard against an accidental per-job explosion of subrequests.
    // The default limit must fit the lowest platform limit of 50 subrequests.
    assert.ok(report.perFullRun.outboundFetches <= 5);
    assert.ok(report.perFullRun.d1Subrequests + report.perFullRun.r2Operations + report.perFullRun.outboundFetches < 50, JSON.stringify(report.perFullRun));
  }
});
