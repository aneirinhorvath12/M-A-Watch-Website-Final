// node --import tsx scripts/test-archive-import.mjs /path/to/the/private.zip
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { readArchive } from "../lib/publications/archive-reader.ts";
import { readReview, reviewUpdate } from "../lib/publications/archive-review.ts";
import { importDraft } from "../lib/publications/import-draft.ts";
import { editorDocument, articleBlocks } from "../lib/publications/editor-document.ts";
import { validateArticleBlocks } from "../lib/article-block-validation.ts";
import { readBoundedMultipartForm } from "../lib/security-helpers.ts";

const records = await readArchive(new File([readFileSync(process.argv[2])], "archive.zip"));
let sql = new DatabaseSync(":memory:");
function migrate() {
for (const file of readdirSync("drizzle").filter(name => name.endsWith(".sql")).sort()) {
  sql.exec(readFileSync("drizzle/"+file,"utf8"));
}
sql.exec("INSERT INTO admin_users(id,name,email,role,status,created_at,updated_at) VALUES ('a','Owner','owner@example.test','super_user','active',1,1)");
}
migrate();
const db = {
  prepare(query) {
    const stmt = sql.prepare(query);
    return {bind: (...args) => ({ first: () => stmt.get(...args), run: () => stmt.run(...args) })};
  },
  batch(statements) {
    sql.exec("BEGIN");
    try { statements.forEach(s => s.run()); sql.exec("COMMIT"); }
    catch (error) { sql.exec("ROLLBACK"); throw error; }
  },
};
const files = new Map();
const bucket = {
  put(key, bytes) {files.set(key, bytes); return {};},
  delete(keys) {for (const k of keys) files.delete(k);},
};
const count = table => sql.prepare("SELECT COUNT(*) AS n FROM "+table).get().n;
const images = records.find(item => Array.from(item.form()).length>2);
let puts=0;
await assert.rejects(importDraft(images.form(),"a",db,{
  ...bucket, put(...args) {
    if (++puts===2) throw new Error("storage offline");
    return bucket.put(...args);
  },
}), /storage offline/);
assert.equal(files.size,0);
await assert.rejects(importDraft(images.form(),"invalid",db,bucket),/FOREIGN KEY/);
assert.equal(files.size,0);
assert.equal(count("publications"),0);
for (const item of records) {
  const request = new Request("https://example.test/", {method:"PUT",body:item.form()});
  const result = await readBoundedMultipartForm(request,{maxBytes:2097152,invalidMessage:"form",tooLargeMessage:"size"});
  assert.ok(result.ok,item.id);
  const before = JSON.parse(await result.form.get("record").text());
  const {id,created}=await importDraft(result.form,"a",db,bucket);
  assert.ok(created);
  const row=sql.prepare("SELECT * FROM publications WHERE id = ?").get(id);
  assert.equal(row.status,"draft");
  assert.equal(row.source_pdf_key,null);
  assert.equal(row.title,before.title);
  assert.equal(new Date(row.publication_date).toISOString().slice(0,10),before.date);
  const body=JSON.parse(row.web_body);
  const doc=editorDocument(body);
  doc.check();
  const edited=articleBlocks(doc);
  assert.ok(validateArticleBlocks(edited));
  assert.deepEqual(edited.map(b=>b.type),before.body.map(b=>b.type));
  const strings=blocks=>blocks.flatMap(b=>b.content??b.items?.flat()??[]).map(i=>i.text).join("");
  assert.equal(strings(edited),strings(before.body));
  for (const b of edited.filter(b=>b.type==="image")) {
    assert.ok(files.has("private/publication-assets/"+id+"/"+b.src.split("/").pop()));
  }
}
sql.exec("UPDATE publications SET title = 'Edited', slug='edited' WHERE id='publication_20261217-0000-8000-8000-000000000001'");
for(const item of records) assert.equal((await importDraft(item.form(),"a",db,bucket)).created,false);
assert.equal(sql.prepare("SELECT title FROM publications WHERE slug='edited'").get().title,"Edited");
for(const table of ["publications","publication_revisions","audit_log"]) assert.equal(count(table),102);
assert.equal(files.size,100);
assert.equal(count("background_jobs"),0);
console.log("102 drafts, 102 revisions, 100 image placements, 102 safe skips. Editor, rollback and storage checks passed.");

// Optional built Worker integration. Only the in-memory database and bucket are used.
if (process.argv.includes("--worker")) {
  sql = new DatabaseSync(":memory:");
  migrate();
  files.clear();
  const DB = {
    prepare(query) {
      const statement = sql.prepare(query);
      const bind = (...args) => ({
        bind, first: () => statement.get(...args) ?? null,
        all: () => ({results: statement.all(...args)}),
        run: () => ({meta:statement.run(...args)}),
      });
      return bind();
    },
    batch(statements) {
      sql.exec("BEGIN");
      try {
        const results=statements.map(s=>s.run());
        sql.exec("COMMIT");
        return results;
      } catch(error) { sql.exec("ROLLBACK"); throw error; }
    },
  };
  const env={DB, FILES:bucket, PUBLICATION_CONTENT_MODE:"managed",
    ASSETS:{fetch:async()=>new Response("Missing",{status:404})}};
  globalThis.__testCloudflareEnv=env;
  const {default:worker}=await import("../dist/server/index.js");
  async function request(path,method="GET",body,admin=true) {
    const headers = new Headers({accept:method==="GET"?"text/html":"application/json",origin:"https://mawatch.test"});
    if (admin) {
      headers.set("oai-authenticated-user-id","local-owner");
      headers.set("oai-authenticated-user-email","owner@example.test");
    }
    if (method==="PATCH") headers.set("content-type","application/json");
    const req=new Request("https://mawatch.test"+path,{method,headers,body});
    const upload=body instanceof FormData ? await req.arrayBuffer():null;
    if(upload) req.headers.set("content-length",String(upload.byteLength));
    return worker.fetch(upload?new Request(req.url,{method,headers:req.headers,body:upload}):req,env,{waitUntil(){},passThroughOnException(){}});
  }
  const reviewFile = process.argv.indexOf("--review");
  const reviews = reviewFile < 0 ? [] : await readReview(new File(
    [readFileSync(process.argv[reviewFile+1])], "review.json",
  ));
  const route="/api/admin/publications/import";
  const ui=await request("/admin/publications/import");
  assert.equal(ui.status,200);
  assert.match(await ui.text(),/M&amp;A Watch Archive.zip/);
  for(const rec of records) {
    const response=await request(route,"PUT",rec.form());
    assert.equal(response.status,201);
    const {id,created}=await response.json();
    assert.equal(created,true);
    assert.equal((await request(route,"PUT",rec.form())).status,200);
    if (reviews.length) {
      const review = reviews.find(r => r.id === id);
      const url = "/api/admin/publications/" + id;
      // Reproduce the snapshot timestamp only inside this in-memory fixture.
      sql.prepare("UPDATE publications SET updated_at=? WHERE id=?").run(review.updatedAt, id);
      const current = async () => (await (await request(url)).json()).publication;
      const row = await current();
      assert.equal(await reviewUpdate({...row,status:"published"},review),"skipped");
      assert.equal(await reviewUpdate({...row,updated_at:1},review),"skipped");
      assert.equal(await reviewUpdate({...row,web_body:"[]"},review),"skipped");
      const change = await reviewUpdate(row, review);
      assert.equal(change.intent, "save", id + " " + (typeof change === "string" ? change : ""));
      const result = await request(url, "PATCH", JSON.stringify(change));
      assert.equal(result.status, 200, id + " " + await result.text());
      const saved = await current();
      assert.equal(saved.status,"draft");
      assert.equal(saved.web_body,change.webBody);
      assert.equal(await reviewUpdate(saved,review),"done");
      const blocks = JSON.parse(saved.web_body);
      const images = bs => bs.filter(b => b.type === "image").map(b => b.src);
      assert.deepEqual(images(blocks),images(JSON.parse(row.web_body)));
      assert.ok(!blocks.some(b => b.type==="image" && !b.alt.trim()));
      const doc = editorDocument(blocks);
      doc.check();
      assert.ok(validateArticleBlocks(articleBlocks(doc)));
      assert.equal((await request(url, "PATCH", JSON.stringify(change))).status,409);
    }
    const edit=await request("/admin/publications/"+id);
    assert.equal(edit.status,200);
    const html=await edit.text();
    assert.ok(html.includes("Review &amp; publish") && !html.includes("Original PDF"),rec.id);
    const preview=await request("/preview/publications/"+id);
    assert.equal(preview.status,200);
    const rendered=await preview.text();
    const cover = sql.prepare("SELECT cover_image_key FROM publications WHERE id=?").get(id).cover_image_key;
    assert.equal(rendered.includes('aria-label="Enlarge report cover"'), Boolean(cover), rec.id);
    if (cover) {
      assert.ok(rendered.includes('data-placement="detail"'));
      assert.ok(rendered.includes("/api/publications/"+id+"/cover/"+JSON.parse(cover).assetId));
      assert.ok(!rendered.includes("/_vinext/image?url=%2Fapi%2Fpublications%2F"+id+"%2Fcover"));
    }
    assert.ok(!rendered.includes("Open source report") && !rendered.includes("Hosted PDF"),rec.id);
  }
  if (reviews.length) {
    assert.equal(reviews.length,102);
    assert.equal(count("publication_revisions"),204);
    assert.equal(files.size,100);
    console.log("102 private review updates checked, including concurrent changes, retries and image preservation.");
  }
  for (const type of ["strategic","legal","markets"]) {
    const row=sql.prepare("SELECT * FROM publications WHERE type=? LIMIT 1").get(type);
    const path=(type==="markets"?"/markets/":"/reports/"+type+"/")+row.slug;
    const patch=intent=>request("/api/admin/publications/"+row.id,"PATCH",JSON.stringify({intent,expectedVersion:sql.prepare("SELECT edit_version FROM publications WHERE id=?").get(row.id).edit_version}));
    assert.equal((await request(path,"GET",undefined,false)).status,404);
    assert.equal((await patch("publish")).status,409);
    const blocks=JSON.parse(row.web_body);
    if (blocks.some(b=>b.type==="image" && !b.alt.trim())) {
      assert.equal((await patch("review")).status,422);
      for(const block of blocks) if (block.type==="image") block.alt="Local verification fixture";
    }
    blocks.push({type:"paragraph",id:"local-edit",content:[{text:"Test edit for local rendering"}]});
    const saved=await request("/api/admin/publications/"+row.id,"PATCH",JSON.stringify({
      intent:"save",expectedVersion:row.edit_version,webBody:JSON.stringify(blocks),
    }));
    assert.equal(saved.status,200);
    assert.equal((await patch("review")).status,200);
    assert.equal((await patch("publish")).status,200);
    const page=await request(path,"GET",undefined,false);
    assert.equal(page.status,200);
    const html=await page.text();
    assert.ok(html.includes("Test edit for local rendering") && !html.includes("Open source report") && !html.includes("Hosted PDF"));
  }
  console.log("Built Worker passed. All 102 editor pages and previews checked. All three types private until review and local publication.");
}
