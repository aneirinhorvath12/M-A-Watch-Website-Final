import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";

// Real migrations, conditional writes and rollback semantics, with no external services.
function fixture() {
  const sql = new DatabaseSync(":memory:");
  for (const name of readdirSync("drizzle").filter(n => n.endsWith(".sql")).sort()) {
    sql.exec(readFileSync("drizzle/" + name, "utf8"));
  }
  sql.exec("INSERT INTO admin_users(id,name,email,role,status,created_at,updated_at) VALUES ('a','Owner','owner@example.test','super_user','active',1,1)");
  const DB = {
    prepare(query) {
      const statement = sql.prepare(query);
      const bind = (...args) => ({
        bind, first: () => statement.get(...args) ?? null,
        all: () => ({ results: statement.all(...args) }),
        run: () => ({ meta: statement.run(...args) }),
      });
      return bind();
    },
    batch(statements) {
      sql.exec("BEGIN");
      try {
        const results = statements.map(s => s.run());
        sql.exec("COMMIT");
        return results;
      } catch (error) { sql.exec("ROLLBACK"); throw error; }
    },
  };
  const objects = new Map();
  const FILES = {
    async put(key, body, opts) { objects.set(key, { body, size: body.byteLength, ...opts }); },
    async get(key) { return objects.get(key) ?? null; },
    async head(key) { return objects.get(key) ?? null; },
    async delete(key) { objects.delete(key); },
  };
  const env = { DB, FILES, PUBLICATION_CONTENT_MODE: "managed", ADMIN_IDENTITY_HOSTS: "127.0.0.1",
    ASSETS: { fetch: async () => new Response("Missing", { status: 404 }) } };
  return { sql, env };
}

const id = "publication_20261217-0000-8000-8000-000000000012";
const original = [{ type: "heading", id: "overview", level: 2, content: [{ text: "Deal overview" }] },
  { type: "paragraph", id: "p", content: [{ text: "Published paragraph" }] }];
const endpoint = "/api/admin/publications/" + id;
function seed(sql) {
  sql.prepare(`INSERT INTO publications
    (id,type,title,slug,publication_date,status,created_at,updated_at,published_at,web_body,parser_version)
    VALUES (?,'strategic','Original headline','same-link',1000,'published',1,10,8,?,'squarespace-20261217')`)
    .run(id, JSON.stringify(original));
}

test("private edits, comparison, conflicts, publish, undo and restore preserve the live report", async t => {
  const { sql, env } = fixture();
  seed(sql);
  globalThis.__testCloudflareEnv = env;
  t.after(() => { delete globalThis.__testCloudflareEnv; sql.close(); });
  const { default: worker } = await import("../dist/server/index.js");
  async function call(path, data, admin = true, method = data ? "POST" : "GET") {
    const headers = new Headers({ host: "127.0.0.1", origin: "http://127.0.0.1", accept: data ? "application/json" : "text/html" });
    if (admin) {
      headers.set("oai-authenticated-user-id", "local-owner");
      headers.set("oai-authenticated-user-email", "owner@example.test");
      headers.set("oai-authenticated-user-full-name", "Test%20Owner");
      headers.set("oai-authenticated-user-full-name-encoding", "percent-encoded-utf-8");
    }
    const body = data instanceof FormData ? data : JSON.stringify(data);
    if (typeof body === "string") headers.set("content-type", "application/json");
    return worker.fetch(new Request("http://127.0.0.1" + path, { headers, body, method }),
      env, { waitUntil() {}, passThroughOnException() {} });
  }
  const row = () => sql.prepare("SELECT * FROM publications WHERE id=?").get(id);
  const draft = () => sql.prepare("SELECT * FROM publication_drafts WHERE publication_id=?").get(id);
  const act = (action, version, data = {}, base = 10) => call(endpoint + "/draft", { action, base, version, ...data });
  const article = "/reports/strategic/same-link";
  const before = row();
  assert.equal((await call(endpoint + "/draft", { action: "save" }, false)).status, 401);
  assert.equal((await call(endpoint, { intent: "save", title: "Invisible" }, true, "PATCH")).status, 409);
  const credits = [{ name: "Solo Writer", role: "author" },
    { name: "Alex Example", role: "president", chapter: "Cardiff" }, { name: "Taylor Example", role: "editor" }];
  const edits = { title: "Revised headline", credits, featured: true, industry: "technology",
    financialAdvisors: "Example Bank", legalAdvisors: "Example Law",
    body: [{ type: "paragraph", id: "p", content: [{ text: "Private paragraph" }] }] };
  const saved = await act("save", null, { edits });
  assert.equal(saved.status, 200);
  const v1 = (await saved.json()).version;
  assert.ok(v1);
  assert.equal((await act("save", null, { edits })).status, 409);
  assert.equal((await act("save", v1, { edits: { slug: "evil" } })).status, 422);
  assert.deepEqual(row(), before);
  const preview = "/preview/publications/" + id + "?edition=draft&base=10&version=" + v1;
  const anon = await call(preview, undefined, false);
  assert.doesNotMatch(await anon.text(), /Private paragraph/);
  const page = await call(preview);
  assert.equal(page.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.match(page.headers.get("cache-control"), /no-store/);
  const previewHtml = await page.text();
  assert.match(previewHtml, /Private paragraph/);
  assert.match(previewHtml, /legalAdvisor=Example%20Law/);
  assert.match(previewHtml, /Chapter president<\/dt><dd>Alex Example/);
  assert.match(previewHtml, /Editor<\/dt><dd>Taylor Example/);
  for (const path of [article, "/", "/api/research"]) {
    const publicPage = await call(path, undefined, false);
    assert.equal(publicPage.status, 200, path);
    assert.doesNotMatch(await publicPage.text(), /Revised headline|Private paragraph|Alex Example|Taylor Example/);
  }

  const upload = new FormData();
  upload.set("cover", new File([readFileSync("public/brand/logo-black-mark-96.png")], "logo.png", { type: "image/png" }));
  upload.set("alt", "Company logo");
  upload.set("version", v1);
  upload.set("base", "10");
  const cover = await call(endpoint + "/cover", upload);
  assert.equal(cover.status, 201);
  const { version: v2, cover: { src } } = await cover.json();
  assert.notEqual(v2, v1);
  assert.equal((await call(src, undefined, false)).status, 404);
  assert.match((await call(src)).headers.get("cache-control"), /no-store/);
  assert.doesNotMatch(await (await call(preview)).text(), /Private paragraph/);
  assert.equal((await act("publish", v1)).status, 409);
  assert.equal((await act("withdraw", v2)).status, 409);
  assert.deepEqual(row(), before);

  // A failure after the snapshot and public update must roll back both.
  sql.exec("CREATE TRIGGER fail_update BEFORE INSERT ON audit_log WHEN NEW.action = 'publication.updated_live' BEGIN SELECT RAISE(ABORT, 'test failure'); END");
  assert.equal((await act("publish", v2)).status, 503);
  assert.deepEqual(row(), before);
  assert.equal(draft().version, v2);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM publication_revisions").get().n, 0);
  sql.exec("DROP TRIGGER fail_update");
  const response = await act("publish", v2);
  assert.equal(response.status, 200);
  const { base, revision } = await response.json();
  assert.ok(revision);
  assert.equal(draft(), undefined);
  assert.equal(row().slug, before.slug);
  assert.equal(row().published_at, before.published_at);
  assert.equal(row().status, "published");
  assert.match(row().search_text, /Private paragraph/);
  assert.equal(row().featured, 1);
  assert.equal((await call(src, undefined, false)).status, 200);
  const publicHtml = await (await call(article, undefined, false)).text();
  assert.match(publicHtml, /Revised headline/);
  assert.match(publicHtml, /financialAdvisor=Example%20Bank/);
  assert.match(publicHtml, /legalAdvisor=Example%20Law/);
  assert.match(publicHtml, /<strong>Solo Writer<\/strong>/);
  assert.match(publicHtml, /Chapter president<\/dt><dd>Alex Example/);
  assert.match(publicHtml, /Cardiff/);
  assert.deepEqual(JSON.parse(row().authors), ["Solo Writer"]);
  assert.deepEqual(JSON.parse(row().contributors), credits.slice(1));
  assert.equal((await act("publish", v2)).status, 409);
  const undo = await act("undo", null, { revision }, base);
  assert.equal(undo.status, 200);
  assert.equal(row().title, before.title);
  assert.equal(row().advisors, before.advisors);
  assert.equal(row().web_body, before.web_body);
  assert.equal(row().cover_image_key, null);
  assert.equal(row().contributors, "[]");
  assert.doesNotMatch(await (await call(article, undefined, false)).text(), /Additional credits|Alex Example/);
  const undone = await undo.json();
  const restore = await act("restore", null, { revision: undone.revision }, undone.base);
  assert.equal(restore.status, 200);
  assert.equal(row().title, before.title);
  assert.equal(row().advisors, before.advisors);
  assert.equal(JSON.parse(draft().details).title, "Revised headline");
  assert.deepEqual(JSON.parse(JSON.parse(draft().details).contributors), credits.slice(1));
  assert.equal((await act("discard", draft().version, {}, undone.base)).status, 200);
  assert.equal((await call(src, undefined, false)).status, 404);
  assert.ok(await env.FILES.get("private/publication-covers/" + id + "/" + src.split("/").pop()));
  assert.equal(draft(), undefined);
  assert.equal(row().status, "published");

  sql.exec("UPDATE publications SET parser_version=NULL, source_pdf_key='missing.pdf',type='markets'");
  const pdfEdit = await act("save", null, { edits: { title: "PDF report" } }, undone.base);
  assert.equal(pdfEdit.status, 200);
  assert.equal((await act("publish", draft().version, {}, undone.base)).status, 423);
  assert.equal(row().title, before.title);
  assert.equal(row().advisors, before.advisors);
  assert.equal((await act("discard", draft().version, {}, undone.base)).status, 200);
  assert.equal((await act("withdraw", null, {}, undone.base)).status, 200);
  const saveDetails = credits => call(endpoint, { intent: "save", credits: JSON.stringify(credits),
    expectedVersion: row().edit_version }, true, "PATCH");
  assert.equal((await saveDetails(credits)).status, 200);
  assert.deepEqual(JSON.parse(row().contributors), credits.slice(1));
  assert.equal((await saveDetails([credits[0]])).status, 200);
  assert.equal(row().contributors, "[]");
  assert.deepEqual(JSON.parse(row().authors), ["Solo Writer"]);
  const solo = await (await call("/preview/publications/" + id)).text();
  assert.match(solo, /<strong>Solo Writer<\/strong>/);
  assert.doesNotMatch(solo, /Additional credits/);
});

test("published credits link both ways only for unambiguous public team members", async t => {
  const { sql, env } = fixture();
  seed(sql);
  globalThis.__testCloudflareEnv = env;
  t.after(() => { delete globalThis.__testCloudflareEnv; sql.close(); });
  const { default: worker } = await import("../dist/server/index.js");
  const get = path => worker.fetch(new Request("http://127.0.0.1" + path, { headers: { accept: "text/html" } }),
    env, { waitUntil() {}, passThroughOnException() {} });
  const profile = async slug => (await get("/api/team/profile?slug=" + slug)).json();
  const team = sql.prepare("INSERT INTO team_members (id,name,role,group_name,active,consent_at,stage,created_at,updated_at) VALUES (?,?,'Analyst','Analysts',?,?,?,1,1)");
  team.run("writer", "Zoë Green", 1, 1, "current");
  team.run("ex", "Lee White", 1, 1, "alumni");
  team.run("editor", "Jay Smith", 1, 1, "current");
  team.run("hidden", "Ali Black", 0, 1, "current");
  team.run("pending", "Mel Fox", 1, null, "current");
  team.run("sam", "Sam West", 1, 1, "current");
  team.run("other-sam", "Sam West", 1, 1, "alumni");
  sql.exec("UPDATE team_members SET display_order=10 WHERE id='editor'");
  const roster = await (await get("/team")).text();
  assert.ok(roster.includes("profile-zoe-green") && roster.indexOf("profile-zoe-green") < roster.indexOf("profile-jay-smith"));
  sql.prepare("UPDATE publications SET authors=?, contributors=?").run(
    JSON.stringify(["Zoe Green", "Ali Black", "Mel Fox", "Sam West", "Guest"]),
    JSON.stringify([{ name: "Lee White", role: "president" }, { name: "Jay Smith", role: "editor" }]));
  const path = "/reports/strategic/same-link";
  const links = async () => [...(await (await get(path)).text()).matchAll(/href="\/team#profile-([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(await links(), ["zoe-green", "lee-white", "jay-smith"]);
  const intro = await (await get("/api/research?report=" + encodeURIComponent(path))).json();
  assert.deepEqual(intro.profiles, ["zoe-green", null, null, null, null]);
  for (const [slug, role] of [["zoe-green", "author"], ["lee-white", "president"], ["jay-smith", "editor"]]) {
    const { work, details } = await profile(slug);
    assert.deepEqual(work.map(story => [story.href, story.roles]), [[path, [role]]]);
    assert.equal(details.some(item => item.label === "Published"), role === "author");
  }
  for (const slug of ["sam-west", "sam-west-2"]) assert.deepEqual((await profile(slug)).work, []);
  sql.exec("UPDATE team_members SET consent_at=NULL WHERE id='writer'");
  assert.deepEqual(await links(), ["lee-white", "jay-smith"]);
  sql.exec("UPDATE publications SET status='draft'");
  assert.deepEqual((await profile("lee-white")).work, []);
});

test("autosaves share one revision per editor burst without overwriting other history", async t => {
  const { sql, env } = fixture();
  seed(sql);
  sql.exec("UPDATE publications SET status='draft'");
  sql.exec("INSERT INTO admin_users(id,name,email,role,status,created_at,updated_at) VALUES ('b','Other','other@example.test','admin','active',1,1)");
  globalThis.__testCloudflareEnv = env;
  t.after(() => { delete globalThis.__testCloudflareEnv; sql.close(); });
  const { default: worker } = await import("../dist/server/index.js");
  const save = (text, extra = []) => worker.fetch(new Request("http://127.0.0.1" + endpoint, {
    method: "PATCH",
    headers: { host: "127.0.0.1", origin: "http://127.0.0.1", "content-type": "application/json",
      "oai-authenticated-user-id": "local-owner", "oai-authenticated-user-email": "owner@example.test" },
    body: JSON.stringify({ intent: "save", expectedVersion: sql.prepare("SELECT edit_version FROM publications").get().edit_version,
      webBody: JSON.stringify([{ type: "paragraph", id: "p", content: [{ text }] }, ...extra]) }),
  }), env, { waitUntil() {}, passThroughOnException() {} });
  const revisions = () => sql.prepare("SELECT * FROM publication_revisions ORDER BY revision_number").all();
  const audits = () => sql.prepare("SELECT count(*) AS n FROM audit_log WHERE action='publication.updated'").get().n;
  const latest = () => revisions().at(-1);

  assert.equal((await save("First")).status, 200);
  const first = latest();
  assert.equal((await save("Second")).status, 200);
  assert.equal(revisions().length, 1);
  assert.match(latest().web_body, /Second/);
  assert.equal(latest().created_at, first.created_at);
  assert.equal(audits(), 1);

  // Revisions from other flows, other editors and older bursts are never rewritten.
  sql.prepare("INSERT INTO publication_revisions (id,publication_id,revision_number,web_body,note,created_by,created_at) VALUES ('parser',?,2,'[]','Parser output',NULL,?)").run(id, Date.now());
  assert.equal((await save("Third")).status, 200);
  assert.equal(revisions().length, 3);
  assert.equal(revisions()[1].web_body, "[]");
  sql.exec("UPDATE publication_revisions SET created_by='b' WHERE revision_number=3");
  assert.equal((await save("Fourth")).status, 200);
  sql.prepare("UPDATE publication_revisions SET created_at=? WHERE revision_number=4").run(Date.now() - 11 * 60_000);
  assert.equal((await save("Fifth")).status, 200);
  // Any other recorded action, such as Review, closes the burst.
  sql.prepare("INSERT INTO audit_log (id,actor_id,action,entity_type,entity_id,metadata,created_at) VALUES ('review','a','publication.review','publication',?,'{}',?)").run(id, Date.now());
  assert.equal((await save("Sixth")).status, 200);
  assert.deepEqual(revisions().map(r => JSON.parse(r.web_body)[0]?.content[0].text), ["Second", undefined, "Third", "Fourth", "Fifth", "Sixth"]);
  assert.equal(audits(), 5);

  // Removing an image starts a new revision, so the image stays restorable.
  const key = `private/publication-assets/${id}/00000000-0000-4000-8000-000000000001.png`;
  await env.FILES.put(key, new Uint8Array([1]));
  const figure = { type: "image", id: "f", src: `/api/publications/${id}/images/${key.split("/").pop()}`, alt: "Chart", width: 10, height: 10 };
  assert.equal((await save("With image", [figure])).status, 200);
  assert.equal(revisions().length, 6);
  assert.equal((await save("Image removed")).status, 200);
  assert.equal(revisions().length, 7);
  assert.match(revisions()[5].web_body, /With image/);
  assert.ok(await env.FILES.get(key));
  assert.equal(audits(), 6);

  // A writer that lands between the editor's read and its batch changes nothing.
  const batch = env.DB.batch;
  env.DB.batch = statements => {
    env.DB.batch = batch;
    sql.exec("UPDATE publications SET title='Concurrent title', updated_at=updated_at+1");
    return batch(statements);
  };
  const before = latest();
  assert.equal((await save("Lost race")).status, 409);
  assert.deepEqual(latest(), before);
  assert.equal(revisions().length, 7);
  assert.equal(audits(), 6);
});

test("report pages rank related reports on metadata without loading the search index", async t => {
  const { sql, env } = fixture();
  seed(sql);
  sql.exec(`UPDATE publications SET structured_metadata='{"keywords":["semiconductors"]}'`);
  const other = sql.prepare(`INSERT INTO publications (id,type,title,slug,publication_date,status,created_at,updated_at,published_at,web_body,parser_version,structured_metadata,search_text)
    VALUES (?,'strategic',?,?,?,'published',1,1,1,'[]','squarespace-20261217',?,?)`);
  other.run("publication_20261217-0000-8000-8000-000000000013", "Keyword match", "keyword-match", 500, `{"keywords":["semiconductors"]}`, "");
  other.run("publication_20261217-0000-8000-8000-000000000014", "Prose match", "prose-match", 5000, "{}", "Prose match, semiconductors, other words");
  const queries = [];
  const prepare = env.DB.prepare;
  env.DB.prepare = query => { queries.push(query); return prepare(query); };
  globalThis.__testCloudflareEnv = env;
  t.after(() => { delete globalThis.__testCloudflareEnv; sql.close(); });
  const { default: worker } = await import("../dist/server/index.js");
  const response = await worker.fetch(new Request("http://127.0.0.1/reports/strategic/same-link", { headers: { accept: "text/html" } }),
    env, { waitUntil() {}, passThroughOnException() {} });
  assert.equal(response.status, 200);
  const related = (await response.text()).split('id="related-publications-title"')[1];
  assert.ok(related.indexOf("Keyword match") < related.indexOf("Prose match"));
  const catalogueReads = queries.filter(query => /FROM publications WHERE status = 'published'/.test(query) && !/slug = \?/.test(query));
  assert.ok(catalogueReads.length);
  for (const query of catalogueReads) assert.match(query, /'' AS search_text/);
});

test("managed page content saves and publishes only from the version the editor loaded", async t => {
  const { sql, env } = fixture();
  globalThis.__testCloudflareEnv = env;
  t.after(() => { delete globalThis.__testCloudflareEnv; sql.close(); });
  const { default: worker } = await import("../dist/server/index.js");
  const patch = async (key, body) => {
    const response = await worker.fetch(new Request("http://127.0.0.1/api/admin/content/" + key, {
      method: "PATCH", body: JSON.stringify(body),
      headers: { host: "127.0.0.1", origin: "http://127.0.0.1", accept: "application/json", "content-type": "application/json",
        "oai-authenticated-user-id": "local-owner", "oai-authenticated-user-email": "owner@example.test" },
    }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: response.status, body: await response.json() };
  };
  const row = key => sql.prepare("SELECT draft_value, published_value, updated_at, published_at FROM content_entries WHERE key=?").get(key);
  const hero = title => ({ title, body: "Body copy", ctaLabel: "Read", ctaHref: "/reports" });

  // First-ever save: no row yet, so the editor sends null.
  const first = await patch("homepage.hero", { intent: "save", value: hero("First"), version: null });
  assert.equal(first.status, 200);
  assert.equal(first.body.version, row("homepage.hero").updated_at);
  // A second editor who also loaded the empty section cannot overwrite it.
  const racingFirst = await patch("homepage.hero", { intent: "save", value: hero("Other first"), version: null });
  assert.equal(racingFirst.status, 409);
  assert.match(racingFirst.body.error, /Someone else changed this section/);
  assert.match(row("homepage.hero").draft_value, /"First"/);

  // Consecutive saves and a publish by one editor keep working with the returned version.
  const second = await patch("homepage.hero", { intent: "save", value: hero("Second"), version: first.body.version });
  assert.equal(second.status, 200);
  assert.ok(second.body.version > first.body.version);
  const published = await patch("homepage.hero", { intent: "publish", version: second.body.version });
  assert.equal(published.status, 200);
  assert.match(row("homepage.hero").published_value, /"Second"/);

  // Stale save and stale publish are rejected and change nothing.
  const before = row("homepage.hero");
  assert.equal((await patch("homepage.hero", { intent: "save", value: hero("Stale"), version: second.body.version })).status, 409);
  assert.equal((await patch("homepage.hero", { intent: "publish", version: first.body.version })).status, 409);
  assert.equal((await patch("homepage.hero", { intent: "save", value: hero("Unversioned") })).status, 409);
  assert.deepEqual(row("homepage.hero"), before);

  // Two writes in the same millisecond still produce distinct versions.
  const future = Date.now() + 60_000;
  sql.prepare("UPDATE content_entries SET updated_at=? WHERE key='homepage.hero'").run(future);
  const sameMs = await patch("homepage.hero", { intent: "save", value: hero("Clock skew"), version: future });
  assert.equal(sameMs.status, 200);
  assert.equal(sameMs.body.version, future + 1);
  assert.equal((await patch("homepage.hero", { intent: "save", value: hero("Lost"), version: future })).status, 409);

  // A stale Info save never deletes an image the current draft still uses.
  const assetId = "00000000-0000-4000-8000-000000000009.png";
  await env.FILES.put("private/site-assets/info/" + assetId, new Uint8Array([1]));
  const info = blocks => ({ seo: { title: "Info", description: "About the society" }, eyebrow: "About",
    title: "Info", introduction: "Introduction text", blocks: [{ type: "paragraph", text: "About us" }, ...blocks] });
  const image = { type: "image", src: "/api/content/info/assets/" + assetId, alt: "Members at an event", caption: "", width: 10, height: 10 };
  const withImage = await patch("info.page", { intent: "save", value: info([image]), version: null });
  assert.equal(withImage.status, 200, JSON.stringify(withImage.body));
  assert.equal((await patch("info.page", { intent: "save", value: info([]), version: null })).status, 409);
  assert.ok(await env.FILES.get("private/site-assets/info/" + assetId));
  const removed = await patch("info.page", { intent: "save", value: info([]), version: withImage.body.version });
  assert.equal(removed.status, 200);
  assert.equal(await env.FILES.get("private/site-assets/info/" + assetId), null, "unreferenced draft image is cleaned up");
});
