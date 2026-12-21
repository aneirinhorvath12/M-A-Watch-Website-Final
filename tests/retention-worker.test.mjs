import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";

// Drives the built Worker against the real migrations, recording every executed
// statement so that the plans checked are those of the queries it really sends.
const DAY = 24 * 60 * 60 * 1000;
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const report = `publication_${uuid(1)}`;
const applicant = `application_${uuid(1)}`;
const pdfKey = `private/publications/${report}/source.pdf`;
const cvKey = `private/applicants/${applicant}/cv.pdf`;

async function fixture(t) {
  const sql = new DatabaseSync(":memory:");
  for (const name of readdirSync("drizzle").filter((n) => n.endsWith(".sql")).sort()) {
    sql.exec(readFileSync("drizzle/" + name, "utf8"));
  }
  const executed = [];
  let subrequests = 0;
  let inBatch = false;
  const DB = {
    prepare(query) {
      const statement = sql.prepare(query);
      const ran = () => { executed.push(query); if (!inBatch) subrequests += 1; };
      const bind = (...args) => ({
        bind,
        first: async () => { ran(); return statement.get(...args) ?? null; },
        all: async () => { ran(); return { results: statement.all(...args) }; },
        run: async () => { ran(); return { meta: statement.run(...args) }; },
      });
      return bind();
    },
    async batch(statements) {
      subrequests += 1;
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
  const objects = new Map([pdfKey, cvKey].map((key) => [key, {
    size: 4, httpEtag: '"tag"', uploaded: new Date(1), customMetadata: { scanStatus: "clean" }, body: "%PDF", writeHttpMetadata() {},
  }]));
  const r2 = (operation) => async (...args) => { subrequests += 1; return operation(...args); };
  const FILES = {
    head: r2((key) => objects.get(key) ?? null), get: r2((key) => objects.get(key) ?? null),
    delete: r2((key) => { objects.delete(key); }), list: r2(() => ({ objects: [] })),
  };
  const now = Date.now();
  sql.exec("INSERT INTO admin_users(id,name,email,role,status,created_at,updated_at) VALUES ('a','Owner','owner@example.test','super_user','active',1,1)");
  sql.prepare(`INSERT INTO publications (id,type,title,slug,publication_date,status,source_pdf_key,web_body,created_at,updated_at,published_at)
    VALUES (?,'legal','Report','report',1000,'published',?,?,1,10,8)`)
    .run(report, pdfKey, JSON.stringify([{ type: "paragraph", id: "p", content: [{ text: "Published words" }] }]));
  sql.prepare(`INSERT INTO applicants (id,submission_key,name,university,email,division,cv_key,cv_filename,cv_size,
    privacy_acknowledged_at,privacy_policy_version,submitted_at,retention_expires_at,updated_at)
    VALUES (?,'key','A','U','a@example.test','law',?,'cv.pdf',4,1,'v',?,?,1)`).run(applicant, cvKey, now - 100 * DAY, now + 80 * DAY);
  const job = sql.prepare("INSERT INTO background_jobs (id,type,status,payload,run_after,created_at,updated_at) VALUES (?,?,?,?,0,?,?)");
  job.run("scan-report", "file_scan", "succeeded", JSON.stringify({ publicationId: report, key: pdfKey }), 2, 2);
  job.run("scan-replaced", "file_scan", "succeeded", JSON.stringify({ publicationId: report, key: "old" }), 1, 1);
  job.run("scan-cv", "file_scan", "succeeded", JSON.stringify({ applicationId: applicant, key: cvKey }), 2, 2);
  job.run("malformed", "email", "failed", "not json", 1, now);
  const env = {
    DB, FILES, PUBLICATION_CONTENT_MODE: "managed", ADMIN_IDENTITY_HOSTS: "127.0.0.1", MAINTENANCE_TOKEN: "test-token",
    ASSETS: { fetch: async () => new Response("Missing", { status: 404 }) },
  };
  globalThis.__testCloudflareEnv = env;
  t.after(() => { delete globalThis.__testCloudflareEnv; sql.close(); });
  const { default: worker } = await import("../dist/server/index.js");
  const call = (path, data) => worker.fetch(new Request("http://127.0.0.1" + path, {
    method: data ? "POST" : "GET", body: data && JSON.stringify(data),
    headers: { host: "127.0.0.1", origin: "http://127.0.0.1", "content-type": "application/json",
      accept: path.startsWith("/api/") ? "*/*" : "text/html", authorization: "Bearer test-token",
      "oai-authenticated-user-id": "local-owner", "oai-authenticated-user-email": "owner@example.test" },
  }), env, { waitUntil() {}, passThroughOnException() {} });
  const maintain = async () => {
    subrequests = 0;
    const response = await call("/api/maintenance", {});
    assert.equal(response.status, 200);
    return { ...(await response.json()).summary, subrequests };
  };
  const plan = (query) => sql.prepare("EXPLAIN QUERY PLAN " + query).all().map((row) => row.detail).join("\n");
  return { sql, env, executed, call, maintain, plan };
}

test("job lookups by record and the retention selections use the 0015 indexes", async (t) => {
  const f = await fixture(t);
  const lookups = async (label, request, index) => {
    f.executed.length = 0;
    const response = await request();
    assert.ok(response.status === undefined || response.status === 200, `${label}: ${response.status}`);
    const queries = [...new Set(f.executed.filter((query) => /background_jobs/.test(query) && query.includes(index.endsWith("publication") ? "'$.publicationId'" : "'$.data.applicationId'")))];
    assert.equal(queries.length, 1, `${label}: one lookup, found ${queries.length}`);
    const plan = f.plan(queries[0]);
    assert.match(plan, new RegExp(`USING (?:COVERING )?INDEX ${index} \\(<expr>=\\?`), `${label}: ${plan}`);
    assert.doesNotMatch(plan, /SCAN (?:background_jobs|jobs)\b|TEMP B-TREE/, `${label}: ${plan}`);
    t.diagnostic(`${label}: ${plan.replaceAll("\n", " | ")}`);
  };
  await lookups("CV download", () => f.call(`/api/files/applicants/${applicant}/cv`), "idx_jobs_applicant");
  await lookups("applicant page", () => f.call(`/admin/applicants/${applicant}`), "idx_jobs_applicant");
  await lookups("report page", () => f.call(`/admin/publications/${report}`), "idx_jobs_publication");
  // The list sorts reports, so its own temporary B-tree is expected.
  f.executed.length = 0;
  assert.equal((await f.call("/admin/publications")).status, 200);
  const list = f.plan(f.executed.find((query) => query.includes("AS scan_status")));
  assert.match(list, /SEARCH jobs USING INDEX idx_jobs_publication \(<expr>=\?\)/, list);
  t.diagnostic(`report list: ${list.replaceAll("\n", " | ")}`);

  const draft = { action: "save", base: 10, version: null, edits: { title: "Revised report" } };
  const { version } = await (await f.call(`/api/admin/publications/${report}/draft`, draft)).json();
  await lookups("publish check", () => f.call(`/api/admin/publications/${report}/draft`, { action: "publish", base: 10, version }), "idx_jobs_publication");

  // Both applicant deletion paths: with the record present, and already gone.
  const deletion = f.sql.prepare("INSERT INTO background_jobs (id,type,status,payload,run_after,created_at,updated_at) VALUES ('deletion','applicant_delete','queued',?,0,1,1)");
  const email = f.sql.prepare("INSERT INTO background_jobs (id,type,status,payload,run_after,created_at,updated_at) VALUES ('legacy-email','email','failed',?,0,1,?)");
  const reason = "retention_expired";
  f.sql.exec("UPDATE applicants SET deletion_requested_at = 1, retention_expires_at = 1, submitted_at = 1");
  for (const label of ["applicant deletion", "interrupted applicant deletion"]) {
    deletion.run(JSON.stringify({ applicationId: applicant, key: cvKey, reason }));
    email.run(JSON.stringify({ template: "x", data: { applicationId: applicant } }), Date.now());
    f.executed.length = 0;
    assert.equal((await f.maintain()).succeeded, 1);
    const query = f.executed.find((item) => item.includes("DELETE FROM background_jobs") && item.includes("'$.data.applicationId'") && item.includes("claimed_job"));
    const plan = f.plan(query);
    assert.match(plan, /SEARCH background_jobs USING (?:COVERING )?INDEX idx_jobs_applicant \(<expr>=\?\)/, plan);
    assert.doesNotMatch(plan, /SCAN background_jobs/);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM background_jobs WHERE payload LIKE ?").get(`%${applicant}%`).n, 0, label);
    t.diagnostic(`${label}: ${plan.replaceAll("\n", " | ")}`);
  }
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM applicants").get().n, 0);

  t.mock.timers.enable({ apis: ["Date"], now: Math.ceil(Date.now() / 3_600_000) * 3_600_000 });
  f.executed.length = 0;
  await f.maintain();
  const counting = f.plan(f.executed.find((query) => query.includes("AS auditRecords")));
  t.mock.timers.reset();
  assert.match(counting, /SEARCH audit_log USING COVERING INDEX idx_audit_created|SEARCH audit_log USING INDEX idx_audit_created/);
  assert.match(counting, /SCAN publication_revisions USING (?:COVERING )?INDEX idx_publication_revisions_autosave/);
  assert.match(counting, /SEARCH newer USING INDEX idx_jobs_publication/);
  assert.match(counting, /SEARCH newer USING INDEX idx_jobs_applicant/);
  t.diagnostic(`retention: ${counting.replaceAll("\n", " | ")}`);
});

test("with clean-up on, the CV and published PDF are still served, at one extra subrequest", async (t) => {
  const f = await fixture(t);
  const hour = Math.ceil(Date.now() / 3_600_000) * 3_600_000;
  t.mock.timers.enable({ apis: ["Date"], now: hour + 30 * 60_000 });
  const idle = await f.maintain();
  assert.equal(idle.retention, null);
  t.mock.timers.setTime(hour + 60 * 60_000);
  const counted = await f.maintain();
  assert.deepEqual(counted.retention, { deletionEnabled: false, auditRecords: 0, autosaves: 0, documentJobs: 1 });
  f.env.RETENTION_CLEANUP_ENABLED = "true";
  const removed = await f.maintain();
  assert.deepEqual(removed.retention, { deletionEnabled: true, auditRecords: 0, autosaves: 0, documentJobs: 1 });
  assert.equal(counted.subrequests, removed.subrequests);
  assert.equal(removed.subrequests, idle.subrequests + 1);
  t.diagnostic(JSON.stringify({ idle: idle.subrequests, idleWithRetention: removed.subrequests }));
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM background_jobs WHERE id = 'scan-replaced'").get().n, 0);
  for (const path of ["/api/publications/report/pdf", `/api/files/applicants/${applicant}/cv`, `/api/files/publications/${report}/source`]) {
    const response = await f.call(path);
    assert.equal(response.status, 200, path);
    assert.equal(await response.text(), "%PDF", path);
  }
});

test("taking a report offline keeps its published version as a permanent milestone", async (t) => {
  const f = await fixture(t);
  const path = `/api/admin/publications/${report}/draft`;
  const revisions = () => f.sql.prepare("SELECT * FROM publication_revisions").all();
  // A change that lands between the read and the batch leaves everything as it was.
  const batch = f.env.DB.batch;
  f.env.DB.batch = (statements) => {
    f.env.DB.batch = batch;
    f.sql.exec("UPDATE publications SET updated_at = 11");
    return batch(statements);
  };
  assert.equal((await f.call(path, { action: "withdraw", base: 10, version: null })).status, 409);
  assert.equal(revisions().length, 0);
  assert.equal(f.sql.prepare("SELECT status FROM publications").get().status, "published");

  assert.equal((await f.call(path, { action: "withdraw", base: 11, version: null })).status, 200);
  assert.equal(f.sql.prepare("SELECT status FROM publications").get().status, "draft");
  const [snapshot, ...others] = revisions();
  assert.equal(others.length, 0);
  assert.equal(snapshot.note, "Previous live report");
  assert.match(snapshot.web_body, /Published words/);
  assert.equal(JSON.parse(snapshot.report_details).title, "Report");
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'publication.withdraw'").get().n, 1);
});
