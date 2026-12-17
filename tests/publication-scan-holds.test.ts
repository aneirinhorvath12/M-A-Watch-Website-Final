import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { publicationScanHold } from "../lib/publication-scan-holds";

test("empty holds are disabled and malformed holds stop dispatch", () => {
  assert.equal(publicationScanHold(undefined, 0), null);
  assert.equal(publicationScanHold(" ", 0), null);
  assert.throws(() => publicationScanHold("job_invalid", 0), /Invalid/);
});

test("only listed queued publication scans are held and a repeat does not consume attempts", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE background_jobs (
      id TEXT PRIMARY KEY, type TEXT, status TEXT, payload TEXT, claim_token TEXT,
      attempts INTEGER DEFAULT 0, updated_at INTEGER DEFAULT 0)`);
    const ids = Array.from({ length: 6 }, () => "job_" + crypto.randomUUID());
    const upload = JSON.stringify({ publicationId: "one", key: "private/publications/one/sample.pdf" });
    const cv = JSON.stringify({ applicationId: "two", key: "private/applicants/two/cv.pdf" });
    const insert = db.prepare("INSERT INTO background_jobs(id,type,status,payload) VALUES(?,?,?,?)");
    insert.run(ids[0], "file_scan", "queued", upload);
    insert.run(ids[1], "file_scan", "queued", upload);
    insert.run(ids[2], "file_scan", "queued", cv);
    insert.run(ids[3], "publication_parse", "queued", upload);
    insert.run(ids[4], "file_scan", "running", upload);
    insert.run(ids[5], "file_scan", "queued", upload);
    const hold = publicationScanHold(ids.slice(0, 5).join(", "), 123);
    assert.ok(hold);
    const update = db.prepare(hold.sql);
    assert.equal(update.run(...hold.params).changes, 2);
    assert.equal(update.run(...hold.params).changes, 0);
    const rows = db.prepare("SELECT status, attempts FROM background_jobs ORDER BY rowid").all();
    assert.deepEqual(rows.map(r => r.status), ["held", "held", "queued", "queued", "running", "queued"]);
    assert.ok(rows.every(r => r.attempts === 0));
  } finally {
    db.close();
  }
});
