import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { migratedD1, setTestEnv } from "./sqlite-d1";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2028, 11, 21, 9, 2);
const TWO_YEARS_AGO = Date.UTC(2026, 11, 21, 9, 2);
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const report = (n: number) => `publication_${uuid(n)}`;
const applicant = (n: number) => `application_${uuid(n)}`;
const pdfKey = (n: number) => `private/publications/${report(n)}/source.pdf`;
const cvKey = (n: number) => `private/applicants/${applicant(n)}/cv.pdf`;

type StoredObject = { size: number; httpEtag: string; uploaded: Date; customMetadata: Record<string, string>; body: string; writeHttpMetadata(): void };

function fixture() {
  const { sql, DB } = migratedD1();
  sql.exec("INSERT INTO admin_users (id,external_user_id,name,email,role,status,created_at,updated_at) VALUES ('editor','editor','Editor','editor@example.test','admin','active',1,1)");
  const objects = new Map<string, StoredObject>();
  const store = (key: string, scanStatus = "clean") => objects.set(key, {
    size: 4, httpEtag: '"tag"', uploaded: new Date(1), customMetadata: { scanStatus }, body: "%PDF", writeHttpMetadata() {},
  });
  const FILES = {
    head: async (key: string) => objects.get(key) ?? null,
    get: async (key: string) => objects.get(key) ?? null,
    delete: async (key: string) => { objects.delete(key); },
    list: async ({ prefix }: { prefix: string }) => ({
      objects: [...objects].filter(([key]) => key.startsWith(prefix)).map(([key, object]) => ({ key, ...object })),
    }),
  };
  setTestEnv({ DB, FILES });
  return {
    sql, store, objects,
    publication: (n: number, status = "published", body = "[]") => {
      sql.prepare(`INSERT INTO publications (id,type,title,slug,publication_date,status,source_pdf_key,web_body,created_at,updated_at)
        VALUES (?, 'legal', 'Report', ?, 1, ?, ?, ?, 1, 1)`).run(report(n), `report-${n}`, status, pdfKey(n), body);
      store(pdfKey(n));
    },
    applicant: (n: number) => {
      sql.prepare(`INSERT INTO applicants (id,submission_key,name,university,email,division,cv_key,cv_filename,cv_size,
        privacy_acknowledged_at,privacy_policy_version,submitted_at,retention_expires_at,updated_at)
        VALUES (?, ?, 'A', 'U', 'a@example.test', 'law', ?, 'cv.pdf', 4, 1, 'v', ?, ?, 1)`)
        .run(applicant(n), `key-${n}`, cvKey(n), NOW - 100 * DAY, NOW + 80 * DAY);
      store(cvKey(n));
    },
    job: (id: string, type: string, status: string, payload: unknown, createdAt: number, updatedAt = createdAt) =>
      sql.prepare(`INSERT INTO background_jobs (id,type,status,payload,attempts,run_after,created_at,updated_at) VALUES (?,?,?,?,1,0,?,?)`)
        .run(id, type, status, typeof payload === "string" ? payload : JSON.stringify(payload), createdAt, updatedAt),
    revision: (id: string, n: number, number: number, note: string | null, body = "[]") =>
      sql.prepare(`INSERT INTO publication_revisions (id,publication_id,revision_number,web_body,note,created_at) VALUES (?,?,?,?,?,?)`)
        .run(id, report(n), number, body, note, number),
    audit: (id: string, createdAt: number, action = "publication.updated", entityId: string | null = null) =>
      sql.prepare("INSERT INTO audit_log (id,action,entity_type,entity_id,created_at) VALUES (?,?,'publication',?,?)").run(id, action, entityId, createdAt),
    ids: (table: string) => (sql.prepare(`SELECT id FROM ${table} ORDER BY rowid`).all() as { id: string }[]).map((row) => row.id),
  };
}

/** The dry run must announce exactly what enabling deletion then removes. */
async function reportThenDelete(now = NOW) {
  const { runRetentionCleanup } = await import("../lib/retention-cleanup");
  const due = await runRetentionCleanup(now, undefined);
  assert.equal(due.deletionEnabled, false);
  const removed = await runRetentionCleanup(now, "true");
  assert.deepEqual(removed, { ...due, deletionEnabled: true });
  const { deletionEnabled, ...counts } = await runRetentionCleanup(now, "true");
  assert.equal(deletionEnabled, true);
  assert.deepEqual(counts, { auditRecords: 0, autosaves: 0, documentJobs: 0 });
  return due;
}

test("nothing is removed unless the switch is exactly true", async () => {
  const f = fixture();
  const { runRetentionCleanup } = await import("../lib/retention-cleanup");
  f.publication(1);
  f.audit("old", TWO_YEARS_AGO - 1);
  for (let n = 1; n <= 53; n++) f.revision(`save-${n}`, 1, n, "Editorial save");
  f.job("orphan", "file_scan", "succeeded", { publicationId: "gone" }, 1);
  const before = ["audit_log", "publication_revisions", "background_jobs"].map(f.ids);
  for (const value of [undefined, "", "TRUE", "True", " true", "1", "yes", "false"]) {
    assert.deepEqual(await runRetentionCleanup(NOW, value),
      { deletionEnabled: false, auditRecords: 1, autosaves: 3, documentJobs: 1 }, String(value));
  }
  assert.deepEqual(["audit_log", "publication_revisions", "background_jobs"].map(f.ids), before);
  f.sql.close();
});

test("audit records go only once they are more than two calendar years old", async () => {
  const f = fixture();
  f.audit("older", TWO_YEARS_AGO - 1);
  f.audit("exactly", TWO_YEARS_AGO);
  f.audit("recent", NOW - 1);
  assert.equal((await reportThenDelete()).auditRecords, 1);
  assert.deepEqual(f.ids("audit_log"), ["exactly", "recent"]);
  f.sql.close();
});

test("the latest 50 autosaves per report stay, and every milestone does", async () => {
  const f = fixture();
  for (const n of [1, 2, 3]) f.publication(n);
  // Milestones older than every autosave, using each note the site records.
  const notes = ["Initial source upload", "Imported from Squarespace", "Parser candidate applied to the empty draft",
    "Parser candidate retained; current editorial body preserved", "Source replaced; prior approved content preserved",
    "Manual recovery from automatic parsing", "Parser warnings reviewed and acknowledged",
    "Snapshot before applying revision #2", "Previous live report", "Published version", null];
  notes.forEach((note, i) => f.revision(`milestone-${i}`, 1, i + 1, note));
  for (let n = 1; n <= 52; n++) f.revision(`one-${n}`, 1, 100 + n, "Editorial save");
  f.revision("latest", 1, 200, "Previous live report");
  for (let n = 1; n <= 50; n++) f.revision(`two-${n}`, 2, n, "Editorial save");
  for (let n = 1; n <= 51; n++) f.revision(`three-${n}`, 3, n, "Editorial save");
  const before = f.ids("publication_revisions");
  assert.equal((await reportThenDelete()).autosaves, 3);
  assert.deepEqual(before.filter((id) => !f.ids("publication_revisions").includes(id)), ["one-1", "one-2", "three-1"]);
  f.sql.close();
});

test("images stay while a surviving revision or draft uses them, then the orphan sweep removes them", async () => {
  const f = fixture();
  f.publication(1);
  const file = (n: number) => `${uuid(n)}.png`;
  const body = (n: number) => JSON.stringify([{ id: "i", type: "image", src: `/api/publications/${report(1)}/images/${file(n)}`, alt: "Chart" }]);
  for (const n of [1, 2, 3, 4]) f.store(`private/publication-assets/${report(1)}/${file(n)}`);
  f.revision("milestone", 1, 1, "Previous live report", body(1));
  f.revision("dropped-restored", 1, 2, "Editorial save", body(2));
  f.revision("dropped", 1, 3, "Editorial save", body(3));
  for (let n = 4; n <= 53; n++) f.revision(`save-${n}`, 1, n, "Editorial save", n === 4 ? body(4) : "[]");
  // Restoring a revision copies its body into the draft; the draft holds no revision ID.
  f.sql.prepare(`INSERT INTO publication_drafts (publication_id,version,base_updated_at,details,web_body,updated_by,updated_at)
    VALUES (?, 'draft_1', 1, '{}', ?, 'editor', 1)`).run(report(1), body(2));
  assert.equal((await reportThenDelete()).autosaves, 2);
  const { sweepOrphanedPrivateObjects } = await import("../lib/orphan-sweep");
  await sweepOrphanedPrivateObjects(NOW);
  const images = [...f.objects.keys()].filter((key) => key.includes("publication-assets")).map((key) => key.split("/").at(-1));
  assert.deepEqual(images, [file(1), file(2), file(4)]);
  assert.ok(f.objects.has(pdfKey(1)), "source documents are never swept");
  f.sql.close();
});

test("published PDFs and applicant CVs stay available after document jobs are removed", async () => {
  const f = fixture();
  const old = NOW - 400 * DAY;
  f.publication(1);
  f.publication(2, "draft");
  f.applicant(1);
  f.applicant(2);
  // Report 1: replaced source, so only its second scan and parse are current.
  f.job("scan-1-old", "file_scan", "succeeded", { publicationId: report(1), key: "old" }, old);
  f.job("scan-1", "file_scan", "succeeded", { publicationId: report(1), key: pdfKey(1) }, old + 10);
  f.job("parse-1-old", "publication_parse", "failed", { publicationId: report(1) }, old + 1);
  f.job("parse-1", "publication_parse", "succeeded", { publicationId: report(1) }, old + 11);
  // Report 2: a failed scan must never give way to an older clean result.
  f.job("scan-2-clean", "file_scan", "succeeded", { publicationId: report(2), key: "old" }, old);
  f.job("scan-2-failed", "file_scan", "failed", { publicationId: report(2), key: pdfKey(2) }, old + 10);
  f.job("cv-1", "file_scan", "succeeded", { applicationId: applicant(1), key: cvKey(1) }, NOW - 100 * DAY);
  // Two jobs with one timestamp are both "newest", so neither goes.
  f.job("cv-2-a", "file_scan", "succeeded", { applicationId: applicant(2), key: cvKey(2) }, NOW - 100 * DAY);
  f.job("cv-2-b", "file_scan", "succeeded", { applicationId: applicant(2), key: cvKey(2) }, NOW - 100 * DAY);
  assert.equal((await reportThenDelete()).documentJobs, 3);
  assert.deepEqual(f.ids("background_jobs"), ["scan-1", "parse-1", "scan-2-failed", "cv-1", "cv-2-a", "cv-2-b"]);

  const { scanReady } = await import("../lib/publications/scan-ready");
  assert.deepEqual(await scanReady(report(1), pdfKey(1)), { ok: true });
  assert.equal((await scanReady(report(2), pdfKey(2))).ok, false);
  const pdf = await import("../app/api/publications/[slug]/pdf/route");
  const served = await pdf.GET(new Request("http://127.0.0.1/api/publications/report-1/pdf"), { params: Promise.resolve({ slug: "report-1" }) });
  assert.equal(served.status, 200);
  assert.equal(await served.text(), "%PDF");
  f.sql.close();
});

test("only finished document jobs past their period go; other work is never touched", async () => {
  const f = fixture();
  const gone = { publicationId: "gone", key: "k" };
  const month = NOW - 30 * DAY;
  const quarter = NOW - 90 * DAY;
  for (const status of ["queued", "held", "running"]) {
    for (const type of ["file_scan", "publication_parse", "applicant_delete", "email"]) f.job(`${type}-${status}`, type, status, gone, 1);
  }
  f.job("deletion-failed", "applicant_delete", "failed", { applicationId: "gone" }, 1);
  f.job("future-type", "something_new", "succeeded", gone, 1);
  f.job("email-done", "email", "succeeded", gone, 1); // pruneFinishedJobs owns email
  f.job("success-recent", "file_scan", "succeeded", gone, 1, month + 1);
  f.job("failure-recent", "file_scan", "failed", gone, 1, quarter + 1);
  const kept = f.ids("background_jobs");
  f.job("success-due", "file_scan", "succeeded", gone, 1, month);
  f.job("failure-due", "publication_parse", "failed", gone, 1, quarter);
  f.job("malformed", "file_scan", "failed", "not json", 1);
  assert.equal((await reportThenDelete()).documentJobs, 3);
  assert.deepEqual(f.ids("background_jobs"), kept);
  f.sql.close();
});

test("a backlog drains in bounded batches", async () => {
  const f = fixture();
  const { runRetentionCleanup } = await import("../lib/retention-cleanup");
  f.publication(1);
  for (let n = 1; n <= 450; n++) f.audit(`a-${n}`, n);
  for (let n = 1; n <= 95; n++) f.revision(`s-${n}`, 1, n, "Editorial save");
  for (let n = 1; n <= 230; n++) f.job(`j-${n}`, "file_scan", "succeeded", {}, 1);
  assert.deepEqual(await runRetentionCleanup(NOW, "false"), { deletionEnabled: false, auditRecords: 450, autosaves: 45, documentJobs: 230 });
  const runs = [];
  for (let n = 0; n < 4; n++) {
    const { auditRecords, autosaves, documentJobs } = await runRetentionCleanup(NOW, "true");
    runs.push([auditRecords, autosaves, documentJobs]);
  }
  assert.deepEqual(runs, [[200, 20, 100], [200, 20, 100], [50, 5, 30], [0, 0, 0]]);
  assert.equal(f.ids("publication_revisions").length, 50);
  assert.equal(f.ids("publication_revisions")[0], "s-46");
  f.sql.close();
});

test("maintenance runs the clean-up early in the hour, only with spare capacity, and survives its failure", async (t) => {
  const f = fixture();
  const { runMaintenance } = await import("../lib/job-runner");
  f.audit("old", 1);
  t.after(() => { t.mock.timers.reset(); f.sql.close(); });
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  assert.deepEqual((await runMaintenance()).retention, { deletionEnabled: false, auditRecords: 1, autosaves: 0, documentJobs: 0 });
  // Five claimed jobs fill the default run. They fail here, which is irrelevant.
  for (let n = 0; n < 5; n++) f.job(`busy-${n}`, "unknown", "queued", {}, 1);
  t.mock.method(console, "error", () => {});
  const busy = await runMaintenance();
  assert.deepEqual([busy.processed, busy.retention], [5, null]);
  t.mock.timers.setTime(NOW + 13 * 60_000);
  assert.equal((await runMaintenance()).retention, null, "09:15 is outside the window");
  t.mock.timers.setTime(NOW + 58 * 60_000);
  assert.ok((await runMaintenance()).retention, "10:00 is inside the next one");
  f.sql.exec("ALTER TABLE audit_log RENAME TO audit_log_unavailable");
  assert.equal((await runMaintenance()).retention, null);
  assert.equal((f.sql.prepare("SELECT last_completed_at AS at FROM maintenance_state").get() as { at: number }).at, NOW + 58 * 60_000);
});

test("migration 0015 accepts malformed payloads and keeps earlier published versions out of autosave trimming", () => {
  const sql = new DatabaseSync(":memory:");
  const files = readdirSync("drizzle").filter((name) => name.endsWith(".sql")).sort();
  const migration = files.findIndex((name) => name.startsWith("0015_"));
  for (const name of files.slice(0, migration)) sql.exec(readFileSync("drizzle/" + name, "utf8"));
  sql.exec(`INSERT INTO background_jobs (id,type,payload,run_after,created_at,updated_at) VALUES ('bad','email','not json',0,1,1);
    INSERT INTO publications (id,type,title,slug,publication_date,created_at,updated_at) VALUES ('p','legal','P','p',1,1,1)`);
  const revision = sql.prepare("INSERT INTO publication_revisions (id,publication_id,revision_number,web_body,note,created_at) VALUES (?, 'p', ?, '[]', ?, ?)");
  revision.run("draft", 1, "Editorial save", 10);
  revision.run("published", 2, "Editorial save", 20);
  revision.run("later", 3, "Editorial save", 40);
  revision.run("scheduled", 4, "Editorial save", 50);
  revision.run("parser", 5, "Parser output", 60);
  const audit = sql.prepare("INSERT INTO audit_log (id,action,entity_type,entity_id,created_at) VALUES (?, ?, 'publication', 'p', ?)");
  audit.run("1", "publication.publish", 30);
  audit.run("2", "publication.scheduled_publish", 50);
  audit.run("3", "publication.publish", 70);
  sql.exec(readFileSync("drizzle/" + files[migration], "utf8"));
  sql.exec("INSERT INTO background_jobs (id,type,payload,run_after,created_at,updated_at) VALUES ('bad-2','email','{',0,1,1)");
  assert.deepEqual(sql.prepare("SELECT id, note FROM publication_revisions ORDER BY revision_number").all().map((row) => ({ ...row })), [
    { id: "draft", note: "Editorial save" },
    { id: "published", note: "Published version" },
    { id: "later", note: "Editorial save" },
    { id: "scheduled", note: "Published version" },
    { id: "parser", note: "Parser output" },
  ]);
  sql.close();
});
