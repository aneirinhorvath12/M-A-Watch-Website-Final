import assert from "node:assert/strict";
import test from "node:test";
import { migratedD1, setTestEnv } from "./sqlite-d1";
import {
  APPLICATIONS_SUMMARY_INTERVAL_MS,
  APPLICATIONS_SUMMARY_SETTLE_MS,
  emailRateLimitDelayMs,
  jobRetryDelayMs,
  maintenanceJobLimit,
} from "../lib/job-policy";

const HOUR = 60 * 60 * 1000;
const applicantId = (n: number) => `application_00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function fixture(extraEnv: Record<string, unknown> = {}) {
  const { sql, DB } = migratedD1();
  const objects = new Map<string, { body: Uint8Array; customMetadata?: Record<string, string> }>();
  const FILES = {
    async get(key: string) {
      const object = objects.get(key);
      return object ? { ...object, size: object.body.byteLength, arrayBuffer: async () => object.body.buffer } : null;
    },
    async head(key: string) { return objects.get(key) ?? null; },
    async put(key: string, body: Uint8Array, options?: { customMetadata?: Record<string, string> }) {
      objects.set(key, { body, customMetadata: options?.customMetadata });
    },
    async delete(key: string) { objects.delete(key); },
    async list() { return { objects: [], truncated: false }; },
  };
  setTestEnv({
    DB,
    FILES,
    NEXT_PUBLIC_SITE_URL: "https://mawatch.example",
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "M&A Watch <updates@mawatch.example>",
    ...extraEnv,
  });
  const job = sql.prepare(`INSERT INTO background_jobs (id,type,status,payload,attempts,run_after,created_at,updated_at)
    VALUES (?, ?, 'queued', ?, 0, ?, ?, ?)`);
  const applicant = (n: number, submittedAt: number, name = `Applicant ${n}`) =>
    sql.prepare(`INSERT INTO applicants (id,submission_key,name,university,email,division,divisions,cv_key,cv_filename,cv_size,
      privacy_acknowledged_at,privacy_policy_version,submitted_at,retention_expires_at,updated_at)
      VALUES (?, ?, ?, 'Example University', ?, 'finance', '["finance","law"]', ?, 'cv.pdf', 10, ?, 'v', ?, ?, ?)`)
      .run(applicantId(n), `key-${n}`, name, `a${n}@example.test`, `private/applicants/${applicantId(n)}/cv.pdf`,
        submittedAt, submittedAt, submittedAt + 180 * 24 * HOUR, submittedAt);
  return { sql, job, applicant };
}

test("maintenance takes ten jobs: deletion, then confirmations and CV scans, then the rest", async () => {
  const { sql, job } = fixture();
  const { processableJobs } = await import("../lib/job-runner");
  const email = (template: string) => JSON.stringify({ template, to: ["x@example.test"], data: {} });
  job.run("parse-oldest", "publication_parse", "{}", 0, 1, 1);
  job.run("summary-old", "email", email("applications-summary"), 0, 2, 2);
  job.run("publication-scan", "file_scan", JSON.stringify({ publicationId: "p", key: "k" }), 0, 3, 3);
  job.run("confirmation-new", "email", email("applicant-confirmation"), 0, 50, 50);
  job.run("cv-scan-newer", "file_scan", JSON.stringify({ applicationId: "a", key: "k" }), 0, 40, 40);
  job.run("broken-payload", "email", "not json", 0, 4, 4);
  job.run("delete", "applicant_delete", "{}", 0, 90, 90);
  job.run("not-due", "email", email("applicant-confirmation"), 5_000, 0, 0);
  const ids = (await processableJobs(1_000, 10, ["email", "file_scan", "publication_parse"]))
    .map((row) => row.id);
  assert.deepEqual(ids, [
    "delete",
    "cv-scan-newer",
    "confirmation-new",
    "parse-oldest",
    "summary-old",
    "publication-scan",
    "broken-payload",
  ]);
  // Five keeps a run under the lowest platform subrequest limit; ten is the cap.
  assert.deepEqual(
    [undefined, "", "abc", "0", "-3", "2.5", "7", "10", "50"].map(maintenanceJobLimit),
    [5, 5, 5, 5, 5, 5, 7, 10, 10],
  );
  sql.close();
});

test("the retry schedule is 1, 2, 4 and 8 minutes, then the fifth failure is final", () => {
  assert.deepEqual([1, 2, 3, 4].map(jobRetryDelayMs), [60_000, 120_000, 240_000, 480_000]);
});

test("rate-limit delays honour Retry-After within one minute and one day", () => {
  const now = Date.UTC(2026, 11, 21, 18, 30);
  assert.equal(emailRateLimitDelayMs("120", null, now), 120_000);
  assert.equal(emailRateLimitDelayMs("1", null, now), 60_000);
  assert.equal(emailRateLimitDelayMs("999999", null, now), 24 * HOUR);
  assert.equal(emailRateLimitDelayMs(new Date(now + 10 * 60_000).toUTCString(), null, now), 10 * 60_000);
  assert.equal(emailRateLimitDelayMs(null, null, now), 5 * 60_000);
  assert.equal(emailRateLimitDelayMs(null, "daily", now), 5.5 * HOUR + 60_000);
  assert.equal(emailRateLimitDelayMs("nonsense", "monthly", now), 6 * HOUR);
});

test("a 429 postpones email without spending attempts while other work continues", async () => {
  const { sql, job } = fixture({
    MALWARE_SCAN_WEBHOOK_URL: "https://scanner.example/scan",
    MALWARE_SCAN_WEBHOOK_TOKEN: "scanner-secret",
  });
  const { runMaintenance } = await import("../lib/job-runner");
  const confirmation = JSON.stringify({ template: "applicant-confirmation", to: ["a@example.test"], data: { name: "A", division: "finance" } });
  for (let i = 0; i < 4; i++) job.run(`email-${i}`, "email", confirmation, 0, i, i);
  job.run("publication-scan", "file_scan", JSON.stringify({ publicationId: "missing", key: "private/publications/p/missing.pdf" }), 0, 10, 10);
  const calls: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ name: "daily_quota_exceeded" }), { status: 429, headers: { "retry-after": "120" } });
  }) as typeof fetch;
  try {
    const before = Date.now();
    const summary = await runMaintenance();
    assert.equal(calls.filter((url) => url.includes("resend")).length, 1, "an exhausted provider is called once per run");
    assert.equal(summary.deferred, 4);
    assert.equal(summary.failed, 1, "the unrelated scan job still ran");
    const rows = sql.prepare("SELECT status, attempts, run_after, error FROM background_jobs WHERE type = 'email'").all() as
      { status: string; attempts: number; run_after: number; error: string | null }[];
    for (const row of rows) {
      assert.equal(row.status, "queued");
      assert.equal(row.attempts, 0);
      assert.ok(row.run_after >= before + 120_000 && row.run_after <= Date.now() + 120_000);
    }
    // Once the provider accepts again, the postponed confirmations are delivered.
    sql.prepare("UPDATE background_jobs SET run_after = 0 WHERE type = 'email'").run();
    globalThis.fetch = (async () => Response.json({ id: "sent" })) as unknown as typeof fetch;
    const retried = await runMaintenance();
    assert.equal(retried.succeeded, 4);
  } finally {
    globalThis.fetch = originalFetch;
    sql.close();
  }
});

test("one summary per window lists applicants at send time and never a deleted one", async () => {
  const { sql, applicant } = fixture();
  const { applicationsSummaryJob, renderApplicationsSummary } = await import("../lib/applications-summary");
  const windowStart = Date.UTC(2026, 11, 21, 9);
  const first = applicationsSummaryJob(windowStart + 5, ["admins@mawatch.example"]);
  const same = applicationsSummaryJob(windowStart + APPLICATIONS_SUMMARY_INTERVAL_MS - 1, ["admins@mawatch.example"]);
  const next = applicationsSummaryJob(windowStart + APPLICATIONS_SUMMARY_INTERVAL_MS, ["admins@mawatch.example"]);
  assert.equal(first.id, same.id);
  assert.notEqual(first.id, next.id);
  assert.equal(first.runAfter, windowStart + APPLICATIONS_SUMMARY_INTERVAL_MS + APPLICATIONS_SUMMARY_SETTLE_MS);
  assert.doesNotMatch(JSON.stringify(first.job), /Applicant|application_/, "no applicant data in the outbox");

  // Overlapping submissions in one window insert one job.
  const insert = sql.prepare(`INSERT OR IGNORE INTO background_jobs (id,type,status,payload,attempts,run_after,created_at,updated_at)
    VALUES (?, 'email', 'queued', ?, 0, ?, 1, 1)`);
  for (const summary of [first, same, same]) insert.run(summary.id, JSON.stringify(summary.job), summary.runAfter);
  assert.equal((sql.prepare("SELECT COUNT(*) AS n FROM background_jobs").get() as { n: number }).n, 1);

  for (let n = 1; n <= 27; n++) applicant(n, windowStart + n);
  applicant(90, windowStart - 1, "Previous window");
  applicant(91, windowStart + APPLICATIONS_SUMMARY_INTERVAL_MS, "Next window");
  sql.prepare("UPDATE applicants SET deletion_requested_at = 1 WHERE id = ?").run(applicantId(2));
  const rendered = await renderApplicationsSummary(first.job.data, "https://mawatch.example", windowStart + 2 * HOUR);
  assert.ok(rendered);
  assert.equal(rendered.subject, "26 new M&A Watch applications");
  assert.match(rendered.text, /- Applicant 1, Example University \(Finance and Legal\): https:\/\/mawatch\.example\/admin\/applicants\/application_/);
  assert.doesNotMatch(rendered.text, /Applicant 2,|Previous window|Next window/);
  assert.match(rendered.text, /- and 1 more: https:\/\/mawatch\.example\/admin\/applicants\n/);
  assert.equal(rendered.text.match(/^- Applicant/gm)?.length, 25);

  sql.prepare("DELETE FROM applicants").run();
  assert.equal(await renderApplicationsSummary(first.job.data, "https://mawatch.example"), null);
  await assert.rejects(renderApplicationsSummary(first.job.data, undefined), /not securely configured/);
  sql.close();
});

test("a due summary is delivered once through the email provider", async () => {
  const { sql, applicant } = fixture();
  const { runMaintenance } = await import("../lib/job-runner");
  const { applicationsSummaryJob } = await import("../lib/applications-summary");
  const submittedAt = Date.now() - 3 * HOUR;
  applicant(1, submittedAt, "Ada Example");
  const summary = applicationsSummaryJob(submittedAt, ["admins@mawatch.example"]);
  sql.prepare(`INSERT INTO background_jobs (id,type,status,payload,attempts,run_after,created_at,updated_at)
    VALUES (?, 'email', 'queued', ?, 0, ?, 1, 1)`).run(summary.id, JSON.stringify(summary.job), summary.runAfter);
  const sent: { to: string[]; subject: string; text: string }[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return Response.json({ id: "sent" });
  }) as unknown as typeof fetch;
  try {
    assert.equal((await runMaintenance()).succeeded, 1);
    assert.equal((await runMaintenance()).processed, 0);
  } finally {
    globalThis.fetch = originalFetch;
    sql.close();
  }
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ["admins@mawatch.example"]);
  assert.equal(sent[0].subject, "1 new M&A Watch application");
  assert.match(sent[0].text, /Ada Example, Example University/);
});
