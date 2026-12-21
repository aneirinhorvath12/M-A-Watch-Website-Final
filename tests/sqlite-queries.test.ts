import assert from "node:assert/strict";
import test from "node:test";
import { migratedD1, setTestEnv } from "./sqlite-d1";

const DAY = 24 * 60 * 60 * 1000;
const live = "publication_00000000-0000-4000-8000-000000000001";
const other = "publication_00000000-0000-4000-8000-000000000002";
const asset = (n: number) => `00000000-0000-4000-8000-00000000000${n}.png`;
const image = (publication: string, n: number) => `/api/publications/${publication}/images/${asset(n)}`;
const body = (...sources: string[]) => JSON.stringify(sources.map((src, i) => ({ id: `i${i}`, type: "image", src, alt: "Chart" })));

function fixture() {
  const { sql, DB } = migratedD1();
  sql.exec("INSERT INTO admin_users (id,name,email,role,status,created_at,updated_at) VALUES ('editor','Editor','editor@example.test','admin','active',1,1)");
  const publication = sql.prepare(`INSERT INTO publications (id,type,title,slug,publication_date,status,web_body,created_at,updated_at)
    VALUES (?, 'legal', 'Report', ?, 1, 'published', ?, 1, 1)`);
  publication.run(live, "live", body(image(live, 1)));
  // Another report embedding the same asset id must not keep this report's object alive.
  publication.run(other, "other", body(image(live, 4)));
  sql.prepare(`INSERT INTO publication_drafts (publication_id,version,base_updated_at,details,web_body,updated_by,updated_at)
    VALUES (?, 'draft_1', 1, '{}', ?, 'editor', 1)`).run(live, body(image(live, 1), image(live, 2)));
  sql.prepare(`INSERT INTO publication_revisions (id,publication_id,revision_number,web_body,created_at)
    VALUES ('revision_1', ?, 1, ?, 1)`).run(live, body(image(live, 3)));
  const objects = new Map<string, Date>();
  const FILES = {
    async list({ prefix }: { prefix: string }) {
      return { objects: [...objects].filter(([key]) => key.startsWith(prefix)).map(([key, uploaded]) => ({ key, uploaded })) };
    },
    async delete(key: string) { objects.delete(key); },
  };
  setTestEnv({ DB, FILES });
  return { sql, objects };
}

test("orphan sweep keeps images referenced only by a live report's private draft", async () => {
  const { sql, objects } = fixture();
  const { sweepOrphanedPrivateObjects } = await import("../lib/orphan-sweep");
  const now = Date.now();
  for (const n of [1, 2, 3, 4, 5]) objects.set(`private/publication-assets/${live}/${asset(n)}`, new Date(now - 8 * DAY));
  const summary = await sweepOrphanedPrivateObjects(now);
  assert.deepEqual(summary, { inspected: 5, deleted: 2 });
  assert.deepEqual([...objects.keys()].map((key) => key.split("/").at(-1)), [asset(1), asset(2), asset(3)]);
  sql.close();
});

test("asset references are scoped to the owning publication and include its draft and history", async () => {
  const { sql } = fixture();
  const { isPublicationAssetReferenced } = await import("../lib/publications/asset-references");
  assert.equal(await isPublicationAssetReferenced(live, asset(1)), true, "live body");
  assert.equal(await isPublicationAssetReferenced(live, asset(2)), true, "draft body");
  assert.equal(await isPublicationAssetReferenced(live, asset(3)), true, "revision body");
  assert.equal(await isPublicationAssetReferenced(live, asset(4)), false, "another publication's body");
  assert.equal(await isPublicationAssetReferenced(other, asset(4)), true);
  sql.prepare("UPDATE publication_drafts SET details = ? WHERE publication_id = ?")
    .run(JSON.stringify({ cover_image_key: JSON.stringify({ assetId: asset(5) }) }), live);
  assert.equal(await isPublicationAssetReferenced(live, asset(5)), true, "draft cover");
  sql.prepare("DELETE FROM publication_drafts").run();
  sql.prepare("UPDATE publication_revisions SET report_details = ? WHERE id = 'revision_1'")
    .run(JSON.stringify({ cover_image_key: JSON.stringify({ assetId: asset(5) }) }));
  assert.equal(await isPublicationAssetReferenced(live, asset(5)), true, "cover retained by history");
  assert.equal(await isPublicationAssetReferenced(live, asset(2)), false, "discarded draft");
  sql.close();
});

test("deferred or retried jobs yield to work that has not been touched more recently", async () => {
  const { sql, DB } = migratedD1();
  setTestEnv({ DB });
  const { processableJobs } = await import("../lib/job-runner");
  const job = sql.prepare(`INSERT INTO background_jobs (id,type,status,payload,attempts,run_after,created_at,updated_at)
    VALUES (?, ?, 'queued', '{}', 0, 0, ?, ?)`);
  // Old pending extractions that were deferred moments ago.
  for (let i = 0; i < 5; i++) job.run(`parse-${i}`, "publication_parse", i, 1_000 + i);
  job.run("email-new", "email", 500, 500);
  job.run("delete", "applicant_delete", 900, 900);
  const ids = (await processableJobs(2_000, 5, ["email", "publication_parse"])).map((row) => row.id);
  assert.deepEqual(ids, ["delete", "email-new", "parse-0", "parse-1", "parse-2"]);
  sql.close();
});

test("applicant sorting accepts only its own sort names", async () => {
  const { sql, DB } = migratedD1();
  setTestEnv({ DB });
  const { listApplicants } = await import("../lib/admin-data");
  for (const sort of ["constructor", "toString", "__proto__", "name"]) {
    assert.deepEqual(await listApplicants({ sort }), [], sort);
  }
  sql.close();
});
