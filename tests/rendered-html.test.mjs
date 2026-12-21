import assert from "node:assert/strict";
import test from "node:test";

function assertArticleSourceOpenTracked(html, publicationType) {
  assert.match(
    html,
    new RegExp(
      `<a[^>]*data-analytics-event="report_pdf_view"[^>]*data-analytics-value="${publicationType}"[^>]*>\\s*Open source report`,
      "i",
    ),
  );
}

async function render(path = "/", publicationContentMode = "demo") {
  const runtimeEnv = {
    ASSETS: {
      fetch: async (input) => {
        const pathname = new URL(
          input instanceof Request ? input.url : String(input),
          "http://localhost",
        ).pathname;
        if (pathname === "/sample-reports/amd-zt-systems.pdf") {
          return new Response("%PDF-1.7 test fixture", {
            status: 200,
            headers: { "content-type": "application/pdf" },
          });
        }
        return new Response("Not found", { status: 404 });
      },
    },
    PUBLICATION_CONTENT_MODE: publicationContentMode,
  };
  globalThis.__testCloudflareEnv = runtimeEnv;
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${path}`);
  try {
    const { default: worker } = await import(workerUrl.href);
    return await worker.fetch(
      new Request(new URL(path, "http://localhost"), {
        headers: { accept: "text/html" },
      }),
      runtimeEnv,
      {
        waitUntil() {},
        passThroughOnException() {},
      },
    );
  } finally {
    delete globalThis.__testCloudflareEnv;
  }
}

test("server-renders the branded home page", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>M&amp;A Watch<\/title>/);
  assert.match(html, /Reports on major deals, written by university students/i);
  assert.match(html, /Explore our research/i);
  assert.match(html, /src="\/brand\/logo-black-mark-96\.png"/i);
  assert.match(html, /src="\/brand\/logo-white-mark-96\.png"/i);
  assert.doesNotMatch(html, /_vinext\/image\?[^"']*logo-(?:black|white)-mark/i);
  assert.doesNotMatch(html, /deal-ticker|Pause slideshow|Play slideshow/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Starter Project/i);

});

test("the header keeps the application link without a second recruitment panel", async () => {
  for (const path of ["/", "/team", "/info"]) {
    const html = (await (await render(path)).text()).replace(/<script[\s\S]*?<\/script>/g, "");
    const header = html.match(/<header\b[\s\S]*?<\/header>/)?.[0] ?? "";
    const main = html.match(/<main\b[\s\S]*?<\/main>/)?.[0] ?? "";
    assert.match(header, /href="\/apply"[^>]*>(Join us|How to apply)<\/a>/, path);
    assert.ok(main, path);
    assert.doesNotMatch(main, /join-title|inline-cta|info-managed__cta|Start your application/, path);
    assert.equal(main.match(/href="\/apply"/g)?.length ?? 0, path === "/" ? 1 : 0, path);
  }
});

test("old industry links redirect to the library with the selected division", async () => {
  const old = await render("/reports/industry?type=legal");
  assert.equal(old.status, 308);
  const target = new URL(old.headers.get("location"), "http://localhost");
  assert.equal(target.pathname + target.search, "/reports?type=legal");
});

test("industry filters combine with both advisor roles", async () => {
  const html = await (await render("/reports?industry=technology&financialAdvisor=Example%20Capital%20Partners&legalAdvisor=Example%20%26%20Co%20LLP")).text();
  assert.doesNotMatch(html, /By industry|href="\/reports\/industry"/);
  assert.match(html, /name="financialAdvisor"/);
  assert.match(html, /name="legalAdvisor"/);
  assert.match(html, /value="technology" selected="">Technology \(1\)/);
  assert.match(html, /AMD’s acquisition of ZT Systems/);
  assert.doesNotMatch(html, /Celsius Holdings’ acquisition of Alani Nu/);
  const finance = await (await render("/reports/strategic?industry=technology")).text();
  assert.match(finance, /Technology \(1\)/);
  assert.doesNotMatch(finance, /Merger control in digital markets/);
});

test("server-renders Training and preserves existing advisor links", async () => {
  const training = await fetchSecurityRoute("/training", {
    d1: securityD1({ contentEntries: [{ key: "training.visible", published_value: "true", published_at: 1 }] }),
    headers: { accept: "text/html" },
  });
  assert.equal(training.status, 200);
  const trainingHtml = await training.text();
  assert.doesNotMatch(trainingHtml, /inline-cta|How to join M&amp;A Watch/);
  assert.match(trainingHtml, /<h1>Investment banking training<\/h1>/);
  assert.match(trainingHtml, /separate from joining M&amp;A Watch/);
  // Until a checkout link is set, the remaining buy button stays disabled.
  const buyButtons = [...trainingHtml.matchAll(/<(a|button)[^>]*class="[^"]*training-buy[^"]*"[^>]*>/g)];
  assert.equal(buyButtons.length, 1);
  for (const [tag, element] of buyButtons) {
    assert.equal(element, "button");
    assert.match(tag, /\sdisabled=""/);
  }
  assert.match(trainingHtml, /Price: (?:<!-- -->)?To be confirmed/);
  assert.match(trainingHtml, /The participants who impress him most may be offered an exclusive insight day at his\s+firm/);
  assert.match(trainingHtml, /does not guarantee an insight day, a referral or a role/);
  assert.doesNotMatch(trainingHtml, /join (?:his|the banker(?:&#x27;|&apos;|')s) firm/);
  assert.match(trainingHtml, /<h3>Accounting<\/h3>/);
  assert.doesNotMatch(trainingHtml, /Live case study|The deal process|Apply to join M&amp;A Watch/i);
  assert.match(trainingHtml, /<a[^>]*href="\/training"[^>]*aria-current="page"[^>]*>Training<\/a>/);

  const advised = await (await render("/reports?advisor=Sample%20Advisory%20Group")).text();
  assert.match(advised, /<option value="Sample Advisory Group" selected="">/);
  assert.match(advised, /Celsius Holdings’ acquisition of Alani Nu/);
  assert.match(advised, /The PIF-led consortium and Electronic Arts/);
  assert.doesNotMatch(advised, /AMD’s acquisition of ZT Systems/);

  const report = await (await render("/reports/strategic/amd-acquisition-zt-systems")).text();
  assert.match(report, /<dt>Financial advisors<\/dt>/);
  assert.match(report, /Deal at a glance/);
  assert.match(report.replaceAll("<!-- -->", ""), /\d+ min read/);
  for (const label of ["Reading settings", "Search this report", "Copy report link", "Print or save PDF"]) {
    assert.ok(report.includes(`aria-label="${label}"`), label);
  }
  const outline = report.match(/<nav[^>]+aria-label="On this page"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
  const links = Array.from(outline.matchAll(/href="#([^"]+)"/g), match => match[1]);
  assert.ok(links.length >= 4);
  for (const id of links) assert.ok(report.includes(`id="${id}"`), `Missing section for ${id}`);
  assert.match(report, /href="\/reports\?financialAdvisor=Example%20Capital%20Partners"/);
});

test("server-renders public publication collections without private statuses", async () => {
  const response = await render("/reports/strategic");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>Strategic Deal Reports \| M&amp;A Watch<\/title>/i);
  assert.doesNotMatch(html, /Strategic Deal Reports \| M&amp;A Watch \| M&amp;A Watch/i);
  assert.match(html, /Strategic Deal Reports/i);
  assert.match(html, /AMD/i);
  assert.match(html, /data-analytics-publication-filters="strategic"/i);
  assert.doesNotMatch(html, /European infrastructure transactions: autumn outlook/i);
});

test("report metadata has one brand suffix and a report-specific social card", async () => {
  const response = await render("/reports/strategic/amd-acquisition-zt-systems");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>AMD.s acquisition of ZT Systems \| M&amp;A Watch<\/title>/i);
  assert.doesNotMatch(html, /M&amp;A Watch \| M&amp;A Watch/i);
  assert.match(html, /property="og:image" content="https:\/\/mawatch\.org\/social\/publications\/strategic\/amd-acquisition-zt-systems"/i);
  assert.match(html, /name="twitter:card" content="summary_large_image"/i);
  assert.match(html, /"@id":"https:\/\/mawatch\.org\/reports\/strategic\/amd-acquisition-zt-systems"/i);
  assert.doesNotMatch(html, /data-analytics-pdf-viewer="strategic"/i);
  assert.match(html, /data-analytics-event="report_pdf_view"/i);
  assert.match(html, /data-analytics-event="report_pdf_download"/i);
  assert.match(html, /data-analytics-value="strategic"/i);
  assertArticleSourceOpenTracked(html, "strategic");
});

test("Legal report secondary PDF Open action is analytics tracked", async () => {
  const response = await render("/reports/legal/merger-control-digital-markets");
  assert.equal(response.status, 200);
  assertArticleSourceOpenTracked(await response.text(), "legal");
});

test("Markets tracks its embedded PDF load and explicit PDF actions", async () => {
  const response = await render("/markets/markets-briefing-july-2026");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.equal(
    (html.match(/data-analytics-pdf-viewer="markets"/gi) ?? []).length,
    1,
  );
  assert.match(html, /data-analytics-event="report_pdf_view"/i);
  assert.match(html, /data-analytics-event="report_pdf_download"/i);
});

test("published report social cards render as cacheable PNG images", async () => {
  const response = await render("/social/publications/strategic/amd-acquisition-zt-systems");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^image\/png\b/i);
  assert.match(response.headers.get("cache-control") ?? "", /s-maxage=300/i);
  assert.match(response.headers.get("cache-control") ?? "", /must-revalidate/i);
  assert.ok((await response.arrayBuffer()).byteLength > 1_000);
});

test("unpublished reports cannot expose a social card", async () => {
  const response = await render("/social/publications/strategic/european-infrastructure-autumn-outlook");
  assert.equal(response.status, 404);
});

test("managed publication mode never substitutes demo reports when D1 is unavailable", async () => {
  await assert.rejects(() => render("/reports/strategic", "managed"));
});

test("managed publication mode does not expose static demonstration PDFs", async () => {
  const managed = await render("/sample-reports/amd-zt-systems.pdf", "managed");
  assert.equal(managed.status, 404);
  assert.match(managed.headers.get("cache-control") ?? "", /no-store/i);

  const demo = await render("/sample-reports/amd-zt-systems.pdf", "demo");
  assert.equal(demo.status, 200);
  assert.match(demo.headers.get("content-type") ?? "", /application\/pdf/i);
});

function mockD1(store) {
  const schema = [
    "admin_users",
    "publications",
    "applicant_notes",
    "applicant_status_history",
    "team_members",
    "content_entries",
    "rate_limits",
    "audit_log",
    "background_jobs",
  ].map((name) => ({
    name,
    sql: name === "background_jobs"
      ? "CREATE TABLE background_jobs (id TEXT, claim_token TEXT)"
      : name === "publications"
        ? "CREATE TABLE publications (id TEXT, industry TEXT, advisors TEXT, contributors TEXT, edit_version INTEGER)"
        : name === "team_members"
          ? "CREATE TABLE team_members (id TEXT, university TEXT, university_latitude REAL, university_longitude REAL, stage TEXT, consent_at INTEGER, account_id TEXT, show_on_map INTEGER)"
          : `CREATE TABLE ${name} (id TEXT)`,
  }));
  schema.push(
    { name: "publication_revisions", sql: "CREATE TABLE publication_revisions (id TEXT, report_details TEXT)" },
    { name: "publications_edit_version", sql: "CREATE TRIGGER publications_edit_version AFTER UPDATE ON publications" },
    { name: "publication_drafts", sql: "CREATE TABLE publication_drafts (publication_id TEXT, base_updated_at INTEGER)" },
  );
  schema.push({
    name: "analytics_daily",
    sql: "CREATE TABLE analytics_daily (day TEXT, event TEXT, dimension_name TEXT, dimension_value TEXT, count INTEGER, PRIMARY KEY (day, event, dimension_name, dimension_value))",
  });
  schema.push({
    name: "maintenance_state",
    sql: "CREATE TABLE maintenance_state (id INTEGER PRIMARY KEY, last_completed_at INTEGER, updated_at INTEGER)",
  });
  schema.push({
    name: "applicants",
    sql: "CREATE TABLE applicants (id TEXT, submission_key TEXT, divisions TEXT, industry_preferences TEXT, retention_expires_at INTEGER, deletion_requested_at INTEGER)",
  });
  schema.push({
    name: "application_settings",
    sql: "CREATE TABLE application_settings (id INTEGER, open INTEGER DEFAULT 0, retention_days INTEGER)",
  });
  const statement = (sql, bindings = []) => ({
    bind: (...values) => statement(sql, values),
    first: async () => {
      if (sql.includes("FROM content_entries")) {
        const value = store.content[bindings[0]];
        return value ? { published_value: JSON.stringify(value) } : null;
      }
      if (sql.includes("FROM application_settings")) return store.applicationSettings;
      if (sql.includes("COUNT(*) AS count FROM team_members")) return { count: store.teamMembers?.length ?? 0 };
      return null;
    },
    all: async () => {
      if (sql.includes("SELECT key, published_value FROM content_entries")) {
        return { results: Object.entries(store.content ?? {}).map(([key, value]) =>
          ({ key, published_value: JSON.stringify(value) })) };
      }
      if (sql.includes("FROM sqlite_schema")) return { results: schema };
      if (sql.includes("FROM publications WHERE status = 'published'")) {
        return { results: store.published ?? [] };
      }
      if (sql.includes("FROM team_members WHERE active = 1")) {
        return { results: store.teamMembers ?? [] };
      }
      return { results: [] };
    },
    run: async () => ({ meta: { changes: 0 } }),
  });
  return {
    prepare: (sql) => statement(sql),
    batch: async (statements) => Promise.all(statements.map((item) => item.run())),
  };
}

test("D1-backed public pages render fresh published content on the next request", async () => {
  const store = {
    content: {
      "homepage.hero": {
        title: "First live editorial headline",
        body: "First edition",
      },
      "homepage.editorial": {
        seo: {
          title: "Managed homepage metadata",
          description: "A managed homepage description for search results.",
        },
        hero: {
          eyebrow: "Managed hero eyebrow",
          secondaryCtaLabel: "Managed secondary action",
          secondaryCtaHref: "/apply",
          disciplines: ["Deals", "Regulation", "Capital"],
          deskLabel: "Managed empty desk",
          awaitingLabel: "Managed awaiting label",
          emptyMessage: "Managed empty research message.",
          ruleLabels: ["Managed rule one", "Managed rule two"],
        },
        purpose: { eyebrow: "01 / Managed purpose" },
        latest: {
          eyebrow: "03 / Managed latest",
          title: "Managed current thinking",
          ctaLabel: "Managed view all",
          ctaHref: "/reports/strategic",
        },
        research: {
          eyebrow: "02 / Editable research",
          title: "Research managed in the CMS",
          introduction: "A controlled introduction from the saved published value.",
          areas: [{ number: "01", label: "Managed lens", title: "CMS research area", body: "A safe published research description.", href: "/markets", linkLabel: "Read managed research" }],
        },
        impact: {
          eyebrow: "04 / Managed impact",
          title: "Impact managed in the CMS",
          body: "A controlled impact statement.",
          ctaLabel: "Meet the managed network",
          ctaHref: "/team",
          stats: [{ value: "99", label: "Managed chapters" }],
        },
        application: {
          openEyebrow: "Managed applications open",
          closedEyebrow: "Managed applications closed",
          openTitle: "Managed open title",
          closedTitle: "Managed closed title",
          body: "A managed application call to action.",
          openCtaLabel: "Apply through the CMS",
          closedCtaLabel: "Read managed application details",
          ctaHref: "/apply",
        },
      },
      "site.contact": {
        body: "Managed footer description",
        email: "editorial@mawatch.org",
        emailLabel: "Contact the editorial team",
        socialLinks: [{ label: "LinkedIn", href: "https://www.linkedin.com/company/ma-watch" }],
      },
      "info.page": {
        seo: {
          title: "Managed Info metadata",
          description: "A managed Info page description for search results.",
        },
        eyebrow: "Managed about page",
        title: "A structured Info page",
        introduction: "Only constrained content blocks are rendered.",
        blocks: [
          { type: "heading", level: 2, text: "Managed heading block" },
          { type: "paragraph", text: "Markup stays text: <script>not executable</script>" },
          { type: "image", src: "/og.png", alt: "M&A Watch branded preview", caption: "Managed image caption" },
          { type: "link", label: "Read the team page", href: "/team" },
          { type: "cta", eyebrow: "Our reports", heading: "See what our members have written", body: "Legacy panel", primaryLabel: "Read reports", primaryHref: "/reports/strategic", secondaryLabel: "Apply to join", secondaryHref: "/apply" },
          { type: "cta", eyebrow: "Next", heading: "Managed call to action", body: "Continue through a safe site path.", primaryLabel: "Read reports", primaryHref: "/reports/strategic", secondaryLabel: "", secondaryHref: "" },
        ],
      },
    },
    applicationSettings: {
      open: 0,
      introduction: "Applications are closed in this test.",
      closed_message: "Please check again later.",
      notification_recipients: "[]",
      privacy_policy_version: "2026-08-04",
      retention_days: null,
    },
  };
  const DB = mockD1(store);
  globalThis.__testCloudflareEnv = { DB };
  try {
    const workerUrl = new URL("../dist/server/index.js", import.meta.url);
    workerUrl.searchParams.set("dynamic-content-test", `${process.pid}-${Date.now()}`);
    const { default: worker } = await import(workerUrl.href);
    const runtimeEnv = {
      DB,
      ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) },
    };
    const context = { waitUntil() {}, passThroughOnException() {} };

    const first = await worker.fetch(new Request("http://localhost/"), runtimeEnv, context);
    const firstHtml = await first.text();
    assert.match(firstHtml, /First live editorial headline/);
    assert.match(firstHtml, /<title>Managed homepage metadata<\/title>/);
    assert.match(firstHtml, /name="description" content="A managed homepage description for search results\."/);
    assert.match(firstHtml, /Managed hero eyebrow/);
    assert.match(firstHtml, /Managed secondary action/);
    assert.match(firstHtml, /Managed empty desk/);
    assert.match(firstHtml, /Managed awaiting label/);
    assert.match(firstHtml, /Managed empty research message/);
    assert.match(firstHtml, /01 \/ Managed purpose/);
    assert.match(firstHtml, /Managed current thinking/);
    assert.doesNotMatch(firstHtml, /Managed rule one/);
    assert.match(firstHtml, /Research managed in the CMS/);
    assert.match(firstHtml, /Managed chapters/);
    assert.doesNotMatch(firstHtml, /Managed applications closed/);

    // Illustrated reports must never displace the saved society introduction or main join link.
    store.published = ["first", "second", "law", "markets", "deferred"].map(slug => ({
      id: slug, slug, title: "Illustrated report " + slug,
      type: slug === "law" ? "legal" : slug === "markets" ? "markets" : "strategic",
      featured: Number(slug === "second"), summary: "",
      created_at: 1, updated_at: 1, publication_date: 1, authors: "[]", search_text: "",
      structured_metadata: "{}", parse_warnings: "[]", web_body: "[]",
      cover_image_key: JSON.stringify({
        schema: "publication-cover-v1", assetId: "55555555-5555-4555-8555-555555555555.png",
        alt: "Report artwork", width: 1200, height: 1600, contentType: "image/png",
      }),
    }));
    store.content["homepage.hero"].title = "Second live editorial headline";
    const second = await worker.fetch(new Request("http://localhost/"), runtimeEnv, context);
    const html = await second.text();
    assert.match(html, /Second live editorial headline/);
    assert.doesNotMatch(html, /First live editorial headline/);
    assert.equal(html.match(/<h1[ >]/g)?.length, 1);
    assert.match(html, /<h1[^>]*>Second live editorial headline<\/h1>/);
    assert.match(html, /Managed secondary action[\s\S]*?aria-haspopup="dialog"[\s\S]*?Report artwork/);
    assert.match(html, /Every report is a team project[\s\S]*?Research managed in the CMS[\s\S]*?id="research"/);
    const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? "";
    const welcome = main.split("</section>")[0];
    assert.doesNotMatch(html, /Illustrated report deferred|deal-ticker|Pause slideshow|Play slideshow/);
    assert.equal((welcome.match(/data-front="true"/g) ?? []).length, 1);
    assert.equal((welcome.match(/data-front="false"/g) ?? []).length, 2);
    assert.match(html, /Show more/);
    const catalogue = await worker.fetch(new Request("http://localhost/api/research"), runtimeEnv, context);
    assert.ok((await catalogue.json()).some(({ story }) => story.title === "Illustrated report deferred"));
    assert.doesNotMatch(main, /aria-roledescription="carousel"|Read analysis|Previous feature|Next feature/);
    assert.match(main, /aria-label="Filter by sector"/);
    const links = [...welcome.matchAll(/<a href="([^"]+)"[^>]+aria-haspopup="dialog"/g)];
    assert.deepEqual(links.map(match => match[1]), [
      "/reports/strategic/second", "/reports/legal/law", "/markets/markets",
    ]);
    assert.match(html, /Managed current thinking/);
    assert.match(html, /Managed chapters/);
    assert.doesNotMatch(html, /Read managed application details/);

    const contact = await worker.fetch(new Request("http://localhost/api/content/site.contact"), runtimeEnv, context);
    assert.equal(contact.status, 200);
    assert.equal(contact.headers.get("cache-control"), "no-store");
    assert.deepEqual(await contact.json(), store.content["site.contact"]);

    const info = await worker.fetch(new Request("http://localhost/info"), runtimeEnv, context);
    assert.equal(info.status, 200);
    const infoHtml = await info.text();
    assert.match(infoHtml, /A structured Info page/);
    assert.match(infoHtml, /<title>Managed Info metadata \| M&amp;A Watch<\/title>/);
    assert.match(infoHtml, /name="description" content="A managed Info page description for search results\."/);
    assert.match(infoHtml, /Managed heading block/);
    assert.match(infoHtml, /&lt;script&gt;not executable&lt;\/script&gt;/);
    assert.doesNotMatch(infoHtml, /<script>not executable<\/script>/);
    assert.match(infoHtml, /alt="M&amp;A Watch branded preview"/);
    assert.match(infoHtml, /Managed call to action/);
    assert.doesNotMatch(infoHtml, /Legacy panel/);

    const privacy = await worker.fetch(new Request("http://localhost/privacy"), runtimeEnv, context);
    assert.equal(privacy.status, 200);
    const privacyHtml = await privacy.text();
    assert.match(privacyHtml, /180(?:<!-- -->)? days from submission/i);
    assert.match(privacyHtml, /version 2026-12-17/i);
    assert.match(privacyHtml, /editorial@mawatch\.org/i);
    assert.doesNotMatch(privacyHtml, /will be confirmed before public launch/i);

    const retention = await worker.fetch(new Request("http://localhost/retention"), runtimeEnv, context);
    assert.equal(retention.status, 200);
    const retentionHtml = await retention.text();
    assert.match(retentionHtml, /Data retention policy/i);
    assert.match(retentionHtml, /scheduled maintenance process/i);
    assert.match(retentionHtml, /private CV first/i);
  } finally {
    delete globalThis.__testCloudflareEnv;
  }
});

// The public team as the lifecycle migration loads it, plus one alumnus.
const TEAM_FIXTURE = [
  ["Aneirin Horvath", "Co-Founder", "Founders"],
  ["Jack Hulford-Funnell", "Co-Founder", "Founders"],
  ["Arwel Horvath", "Managing Director", "Managing Director"],
  ["Jack Wilson", "Senior Vice President Markets", "Senior Vice Presidents", "https://www.linkedin.com/in/jack-wilson-6aber326/"],
  ["Drasti Vala", "Vice President Finance", "Vice Presidents", "https://www.linkedin.com/in/drasti-v/"],
  ["Jordan Bell", "Team Lead, Law", "Team Leads"],
  ["Lina Shah", "Analyst, Finance", "Analysts"],
  ["Morgan Reyes", "Analyst, Law", "Analysts", null, "alumni"],
].map(([name, role, group_name, linkedin_url = null, stage = "current"], index) => ({
  id: `team-fixture-${index}`,
  name,
  role,
  group_name,
  biography: name === "Lina Shah" ? "Studies economics." : "",
  photo_key: null,
  photo_alt: null,
  linkedin_url,
  display_order: index,
  university: name === "Lina Shah" ? "University of Warwick" : null,
  university_latitude: null,
  university_longitude: null,
  stage,
  joined_at: Date.UTC(2024, 8, 1),
  left_at: stage === "alumni" ? Date.UTC(2026, 5, 1) : null,
}));

async function renderWithTeam(path, teamMembers, published = []) {
  const DB = mockD1({ content: {}, teamMembers, published });
  globalThis.__testCloudflareEnv = { DB };
  try {
    const workerUrl = new URL("../dist/server/index.js", import.meta.url);
    workerUrl.searchParams.set("team-test", `${process.pid}-${Date.now()}-${path}`);
    const { default: worker } = await import(workerUrl.href);
    return await worker.fetch(
      new Request(new URL(path, "http://localhost"), { headers: { accept: "text/html" } }),
      { DB, ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
      { waitUntil() {}, passThroughOnException() {} },
    );
  } finally {
    delete globalThis.__testCloudflareEnv;
  }
}

test("server-renders the team by seniority with alumni last, and the home page without chapters", async () => {
  const team = await renderWithTeam("/team", TEAM_FIXTURE);
  assert.equal(team.status, 200);
  const teamHtml = await team.text();
  const sections = [...teamHtml.matchAll(/<h2 id="team-group-\d+">([^<]+)<\/h2>/g)].map((match) => match[1]);
  assert.deepEqual(sections, ["Founders", "Managing Director", "Senior Vice Presidents", "Vice Presidents", "Team Leads"]);
  assert.match(teamHtml, /Aneirin Horvath/);
  assert.match(teamHtml, /Senior Vice President Markets/);
  assert.match(teamHtml, /href="https:\/\/www\.linkedin\.com\/in\/drasti-v\/"/);
  assert.doesNotMatch(teamHtml, /Portrait placeholder|team-card__portrait|placeholder content/i);
  assert.match(teamHtml, /class="team-card__profile" href="#profile-jordan-bell">Jordan Bell</);
  const analysts = teamHtml.split('id="team-analysts"')[1].split("</section>")[0];
  assert.match(analysts, /class="team-roster__name" href="#profile-lina-shah">Lina Shah</);
  assert.match(analysts, /University of Warwick/);
  assert.doesNotMatch(analysts, /team-card|Studies economics/);
  assert.match(await (await renderWithTeam("/api/team/profile?slug=lina-shah", TEAM_FIXTURE)).text(), /Studies economics/);
  // Alumni are a quiet list after the current team, never a current-team card.
  assert.match(teamHtml, /<h2 id="team-alumni-title">Alumni<\/h2>/);
  assert.match(teamHtml, /class="team-roster__name" href="#profile-morgan-reyes">Morgan Reyes</);
  assert.match(teamHtml, /Analyst, Law · 2024 to 2026/);
  assert.ok(teamHtml.indexOf("team-alumni-title") > teamHtml.indexOf("Vice President Finance"));

  // Nothing is written into the page: with no public records the team is empty.
  const emptyHtml = await (await renderWithTeam("/team", [])).text();
  assert.match(emptyHtml, /Team profiles are being updated/);
  assert.doesNotMatch(emptyHtml, /Aneirin Horvath/);

  const homeHtml = await (await render()).text();
  assert.match(homeHtml, /Every report is a team project/);
  assert.doesNotMatch(homeHtml, /University chapters|chapters at/i);
  assert.doesNotMatch(homeHtml, /Where we study/);
  assert.doesNotMatch(homeHtml, /brand-values__icon/);
});

test("team popouts use public data, preserve shared links and reject unknown profiles", async () => {
  const teamHtml = await (await renderWithTeam("/team", TEAM_FIXTURE)).text();
  assert.match(teamHtml, /href="#profile-jack-hulford-funnell"[^>]*>Jack Hulford-Funnell</);
  const legacy = await renderWithTeam("/team/jack-wilson", TEAM_FIXTURE);
  assert.equal(legacy.status, 307);
  assert.match(legacy.headers.get("location"), /\/team#profile-jack-wilson$/);
  const profile = await renderWithTeam("/api/team/profile?slug=jack-wilson", TEAM_FIXTURE);
  assert.equal(profile.status, 200);
  assert.equal(profile.headers.get("cache-control"), "no-store");
  const { member, work } = await profile.json();
  assert.equal(member.name, "Jack Wilson");
  assert.equal(member.role, "Senior Vice President Markets");
  assert.equal(member.linkedInUrl, "https://www.linkedin.com/in/jack-wilson-6aber326/");
  assert.deepEqual(work, []);
  const published = ["Jack Wilson", "Other Person"].map((author, index) => ({
    id: String(index), slug: "deal-" + index, title: "Deal " + index, type: "legal",
    featured: 0, summary: "", created_at: 1, updated_at: 1, publication_date: 1,
    authors: JSON.stringify([author]), search_text: "", structured_metadata: "{}", parse_warnings: "[]", web_body: "[]",
  }));
  const withWork = await (await renderWithTeam("/api/team/profile?slug=jack-wilson", TEAM_FIXTURE, published)).json();
  assert.deepEqual(withWork.work.map(story => story.href), ["/reports/legal/deal-0"]);
  assert.equal(withWork.details.find(item => item.label === "Published").value, "1 deal report");
  assert.ok(!("account_id" in member || "id" in member || "email" in member));
  const alumnus = await (await renderWithTeam("/api/team/profile?slug=morgan-reyes", TEAM_FIXTURE)).json();
  assert.equal(alumnus.member.stage, "alumni");
  assert.equal(alumnus.member.years, "2024 to 2026");
  assert.equal((await renderWithTeam("/api/team/profile?slug=not-a-member", TEAM_FIXTURE)).status, 404);
  assert.equal((await renderWithTeam("/team/not-a-member", TEAM_FIXTURE)).status, 404);
});

test("the member profile page asks visitors to sign in and exposes no profile data", async () => {
  const response = await renderWithTeam("/account", TEAM_FIXTURE);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<h1>Your profile<\/h1>/);
  assert.match(html, /href="\/signin-with-chatgpt\?return_to=%2Faccount"/);
  assert.doesNotMatch(html, /name="publicConsent"/);
});

test("D1-backed team photographs reach the public page with their approved alternative text", async () => {
  const store = {
    content: {},
    teamMembers: [
      {
        id: "team-priya",
        name: "Priya Shah",
        role: "National President",
        group_name: "National leadership",
        biography: "Coordinates the national chapter network.",
        photo_key: "/team/priya-shah.webp",
        photo_alt: "Priya Shah speaking at an M&A Watch event",
        linkedin_url: "https://www.linkedin.com/in/priya-shah",
        display_order: 1,
        university: "London School of Economics",
        university_latitude: null,
        university_longitude: null,
      },
      {
        id: "team-sam",
        name: "Sam Okoro",
        role: "Analyst",
        group_name: "Analysts",
        biography: "",
        photo_key: null,
        photo_alt: null,
        linkedin_url: null,
        display_order: 2,
        university: "An unlisted university",
        university_latitude: null,
        university_longitude: null,
      },
      {
        // Leadership appears on the Team page but is kept off the map.
        id: "team-lead",
        name: "Ada Founder",
        role: "Co-Founder",
        group_name: "Founders",
        biography: "",
        photo_key: null,
        photo_alt: null,
        linkedin_url: null,
        display_order: 0,
        university: "University of Oxford",
        university_latitude: null,
        university_longitude: null,
        show_on_map: 0,
      },
    ],
  };
  const DB = mockD1(store);
  globalThis.__testCloudflareEnv = { DB };
  try {
    const workerUrl = new URL("../dist/server/index.js", import.meta.url);
    workerUrl.searchParams.set("team-photo-test", `${process.pid}-${Date.now()}`);
    const { default: worker } = await import(workerUrl.href);
    const response = await worker.fetch(
      new Request("http://localhost/team"),
      { DB, ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
      { waitUntil() {}, passThroughOnException() {} },
    );
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /alt="Priya Shah speaking at an M&amp;A Watch event"/i);
    assert.match(html, /priya-shah\.webp/i);
    assert.doesNotMatch(html, /Portrait placeholder for Priya Shah/i);

    const home = await worker.fetch(
      new Request("http://localhost/"),
      { DB, ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
      { waitUntil() {}, passThroughOnException() {} },
    );
    const homeHtml = await home.text();
    // The map follows Our purpose and has a dot only for a university it can place.
    assert.match(
      homeHtml,
      /id="purpose-title"[\s\S]*?Where we study[\s\S]*?aria-label="London School of Economics: 1 member"[\s\S]*?id="research-areas-title"/,
    );
    assert.doesNotMatch(homeHtml, /An unlisted university/);
    assert.doesNotMatch(homeHtml, /University of Oxford/);
    assert.match(html, /Ada Founder/);

    // A profile names the member's university, with its location when known.
    const profileUniversity = async (slug) => {
      const response = await worker.fetch(
        new Request(`http://localhost/api/team/profile?slug=${slug}`),
        { DB, ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
        { waitUntil() {}, passThroughOnException() {} },
      );
      return (await response.json()).details.find(field => field.label === "University").value;
    };
    assert.equal(await profileUniversity("priya-shah"), "London School of Economics, United Kingdom");
    assert.equal(await profileUniversity("sam-okoro"), "An unlisted university");
  } finally {
    delete globalThis.__testCloudflareEnv;
  }
});

const TEST_ADMIN_ID = "user_admin";
const TEST_SUPER_USER_ID = "user_super";
const TEST_APPLICANT_ID = "application_11111111-1111-4111-8111-111111111111";
const TEST_ASSET_ID = "22222222-2222-4222-8222-222222222222.png";

function adminRow({
  id = TEST_ADMIN_ID,
  email = "admin@mawatch.test",
  role = "admin",
} = {}) {
  return {
    id,
    external_user_id: `chatgpt-${id}`,
    name: email,
    email,
    role,
    status: "active",
    invitation_expires_at: null,
    last_login_at: Date.now(),
  };
}

function securityD1({
  admins = [],
  applicationSettings = null,
  applicants = [],
  jobs = [],
  publications = [],
  teamMembers = [],
  contentEntries = [],
  queuedJobs = [],
  analyticsAttempts = 1,
  publicationMutationChanges = 1,
  modelPublicationParserFailure = false,
  maintenanceLastCompletedAt = Date.now(),
} = {}) {
  const applicantVisibleAt = (applicant, cutoff) => {
    const submittedAt = applicant.submitted_at ?? Date.now();
    const deadline = applicant.retention_expires_at ?? submittedAt + 180 * 24 * 60 * 60 * 1000;
    return deadline > cutoff;
  };
  const applicantForRetentionQuery = (sql, bindings) => {
    const applicant = applicants.find((candidate) => bindings.includes(candidate.id));
    if (!applicant) return null;
    if (!sql.includes("COALESCE(")) return applicant;
    const cutoff = Number(bindings.at(-1));
    return applicantVisibleAt(applicant, cutoff) ? applicant : null;
  };
  const calls = [];
  const auditActions = [];
  const schema = [
    "admin_users",
    "publications",
    "applicant_notes",
    "applicant_status_history",
    "team_members",
    "content_entries",
    "rate_limits",
    "audit_log",
    "background_jobs",
  ].map((name) => ({
    name,
    sql: name === "background_jobs"
      ? "CREATE TABLE background_jobs (id TEXT, claim_token TEXT)"
      : name === "publications"
        ? "CREATE TABLE publications (id TEXT, industry TEXT, advisors TEXT, contributors TEXT, edit_version INTEGER)"
        : name === "team_members"
          ? "CREATE TABLE team_members (id TEXT, university TEXT, university_latitude REAL, university_longitude REAL, stage TEXT, consent_at INTEGER, account_id TEXT, show_on_map INTEGER)"
          : `CREATE TABLE ${name} (id TEXT)`,
  }));
  schema.push(
    { name: "publication_revisions", sql: "CREATE TABLE publication_revisions (id TEXT, report_details TEXT)" },
    { name: "publications_edit_version", sql: "CREATE TRIGGER publications_edit_version AFTER UPDATE ON publications" },
    { name: "publication_drafts", sql: "CREATE TABLE publication_drafts (publication_id TEXT, base_updated_at INTEGER)" },
  );
  schema.push({
    name: "analytics_daily",
    sql: "CREATE TABLE analytics_daily (day TEXT, event TEXT, dimension_name TEXT, dimension_value TEXT, count INTEGER, PRIMARY KEY (day, event, dimension_name, dimension_value))",
  });
  schema.push({
    name: "maintenance_state",
    sql: "CREATE TABLE maintenance_state (id INTEGER PRIMARY KEY, last_completed_at INTEGER, updated_at INTEGER)",
  });
  schema.push({
    name: "applicants",
    sql: "CREATE TABLE applicants (id TEXT, submission_key TEXT, divisions TEXT, industry_preferences TEXT, retention_expires_at INTEGER, deletion_requested_at INTEGER)",
  });
  schema.push({
    name: "application_settings",
    sql: "CREATE TABLE application_settings (id INTEGER, open INTEGER DEFAULT 0, retention_days INTEGER)",
  });

  const statement = (sql, bindings = []) => ({
    bind: (...values) => statement(sql, values),
    first: async () => {
      calls.push({ operation: "first", sql, bindings });
      if (sql.includes("FROM admin_users WHERE id = ? LIMIT 1")) {
        return admins.find(account => account.id === bindings[0]) ?? null;
      }
      if (sql.includes("FROM admin_users WHERE external_user_id = ? OR email = ?")) {
        return admins.find(
          (admin) => admin.external_user_id === bindings[0] || admin.email === bindings[1],
        ) ?? null;
      }
      if (
        sql.includes("FROM applicants WHERE id = ?") ||
        sql.includes("FROM applicants a") && sql.includes("a.id = ?")
      ) {
        return applicantForRetentionQuery(sql, bindings);
      }
      if (sql.includes("FROM application_settings WHERE id = 1")) {
        return typeof applicationSettings === "function"
          ? applicationSettings()
          : applicationSettings;
      }
      if (sql.includes("FROM maintenance_state WHERE id = 1")) {
        return { last_completed_at: maintenanceLastCompletedAt };
      }
      if (sql.includes("SELECT 1 AS present FROM background_jobs") && sql.includes("claim_token = ?")) {
        return { present: 1 };
      }
      if (sql.includes("FROM background_jobs") && sql.includes("'$.applicationId'")) {
        return jobs.find((job) => job.applicationId === bindings[0]) ?? null;
      }
      if (sql.includes("FROM background_jobs") && sql.includes("'$.publicationId'")) {
        return jobs.find((job) => job.publicationId === bindings[0]) ?? null;
      }
      if (sql.includes("FROM publications p") && sql.includes("WHERE p.id = ?")) {
        return publications.find((publication) => publication.id === bindings[0]) ?? null;
      }
      if (sql.includes("COALESCE(MAX(revision_number)")) return { value: 0 };
      if (sql.includes("SELECT id, slug, source_pdf_key FROM publications WHERE id = ?")) {
        return publications.find((publication) => publication.id === bindings[0]) ?? null;
      }
      if (sql.includes("FROM publications WHERE id = ? LIMIT 1")) {
        return publications.find((publication) => publication.id === bindings[0]) ?? null;
      }
      if (sql.includes("WHERE slug = ? AND status = 'published'")) {
        const publication = publications.find(
          (candidate) => candidate.slug === bindings[0] && candidate.status === "published",
        );
        return publication
          ? { title: publication.title, source_pdf_key: publication.source_pdf_key }
          : null;
      }
      if (sql.includes("WHERE slug = ? OR id = ?")) {
        const publication = publications.find(
          (candidate) => candidate.slug === bindings[0] || candidate.id === bindings[1],
        );
        return publication ?? null;
      }
      if (sql.includes("FROM content_entries") && sql.includes("key = 'info.page'")) {
        return contentEntries.find((entry) => entry.key === "info.page") ?? null;
      }
      if (sql.includes("FROM content_entries WHERE key = ?")) {
        return contentEntries.find((entry) => entry.key === bindings[0]) ?? null;
      }
      if (sql.includes("SELECT * FROM team_members WHERE id = ? LIMIT 1") || sql.includes("WHERE team.id = ? LIMIT 1")) {
        return teamMembers.find(member => member.id === bindings[0]) ?? null;
      }
      if (sql.includes("FROM team_members WHERE id = ? AND photo_key = ?")) {
        const member = teamMembers.find(
          (candidate) =>
            candidate.id === bindings[0] && candidate.photo_key === bindings[1],
        );
        return member
          ? { active: member.active, consent_at: member.consent_at ?? null, account_id: member.account_id ?? null }
          : null;
      }
      if (sql.includes("RETURNING attempts")) return { attempts: analyticsAttempts };
      return null;
    },
    all: async () => {
      calls.push({ operation: "all", sql, bindings });
      if (sql.includes("FROM sqlite_schema")) return { results: schema };
      if (sql.includes("FROM team_members team LEFT JOIN admin_users account")) return { results: teamMembers };
      if (sql.includes("FROM admin_users u LEFT JOIN team_members")) {
        return { results: admins.map(account => {
          const profile = teamMembers.find(item => item.account_id === account.id);
          return { ...account, team_id: profile?.id, team_role: profile?.role, team_stage: profile?.stage };
        }) };
      }
      if (sql.includes("SELECT id, type, payload, attempts FROM background_jobs")) {
        return { results: queuedJobs };
      }
      if (sql.includes("SELECT key, draft_value FROM content_entries")) {
        return { results: contentEntries };
      }
      if (sql.includes("SELECT key, draft_value, published_at, published_value, updated_at FROM content_entries")) {
        return { results: contentEntries };
      }
      if (sql.includes("SELECT id, cv_key, submitted_at, retention_expires_at") && sql.includes("FROM applicants")) {
        const cutoff = Number(bindings[0]);
        const limit = Number(bindings[1]);
        return {
          results: applicants
            .filter((applicant) =>
              applicant.deletion_requested_at == null &&
              !applicantVisibleAt(applicant, cutoff),
            )
            .slice(0, limit),
        };
      }
      if (sql.includes("FROM applicants a")) {
        const cutoff = Number(bindings[0]);
        return {
          results: applicants
            .filter((applicant) => !sql.includes("COALESCE(") || applicantVisibleAt(applicant, cutoff))
            .map((applicant) => ({ ...applicant, duplicate_count: 1 })),
        };
      }
      return { results: [] };
    },
    run: async () => {
      calls.push({ operation: "run", sql, bindings });
      if (sql.includes("INSERT INTO content_entries") && bindings[0] === "training.visible") {
        const [key, draft_value, published_value, updated_by, updated_at, published_at] = bindings;
        const existing = contentEntries.find((row) => row.key === key);
        const row = { key, draft_value, published_value, updated_by, updated_at, published_at };
        if (existing) Object.assign(existing, row);
        else contentEntries.push(row);
        return { meta: { changes: 1 } };
      }
      if (modelPublicationParserFailure && bindings[1] === "publication.parse_failed" && sql.includes("INSERT INTO audit_log")) {
        const publication = publications.find(
          (candidate) => candidate.id === bindings[4] && candidate.source_pdf_key === bindings[5],
        );
        const changes = publication?.status === "parsing" ? 1 : 0;
        if (changes) auditActions.push(bindings[1]);
        return { meta: { changes } };
      }
      if (modelPublicationParserFailure && sql.includes("SET status = 'parse_failed', parse_error = ?")) {
        const publication = publications.find(
          (candidate) => candidate.id === bindings[2] && candidate.source_pdf_key === bindings[3],
        );
        const changes = publication?.status === "parsing" ? 1 : 0;
        if (changes) publication.status = "parse_failed";
        return { meta: { changes } };
      }
      if (
        sql.includes("UPDATE publications SET title = ?") ||
        sql.includes("UPDATE publications SET source_pdf_key = ?") ||
        (publicationMutationChanges === 0 &&
          sql.includes("INSERT INTO background_jobs") &&
          sql.includes("FROM publications"))
      ) {
        return { meta: { changes: publicationMutationChanges } };
      }
      if (
        sql.includes("COALESCE(") &&
        (sql.includes("INSERT INTO applicant_notes") ||
          sql.includes("UPDATE applicants SET status = ?"))
      ) {
        return {
          meta: {
            changes: applicantForRetentionQuery(sql, bindings) ? 1 : 0,
          },
        };
      }
      if (sql.includes("UPDATE applicants") && sql.includes("SET deletion_requested_at = ?")) {
        const applicant = applicants.find((candidate) => candidate.id === bindings[2]);
        if (!applicant || applicant.deletion_requested_at != null) {
          return { meta: { changes: 0 } };
        }
        applicant.deletion_requested_at = bindings[0];
        return { meta: { changes: 1 } };
      }
      return { meta: { changes: 1 } };
    },
  });

  return {
    binding: {
      prepare: (sql) => statement(sql),
      batch: async (statements) => Promise.all(statements.map((item) => item.run())),
    },
    calls,
    auditActions,
  };
}

function storedObject(body, {
  contentType = "application/pdf",
  scanStatus = "clean",
} = {}) {
  const bytes = new TextEncoder().encode(body);
  return {
    body: bytes,
    size: bytes.byteLength,
    customMetadata: { scanStatus },
    httpMetadata: { contentType },
    writeHttpMetadata(headers) {
      headers.set("content-type", contentType);
    },
  };
}

function securityR2(entries = {}) {
  const objects = new Map(Object.entries(entries));
  const gets = [];
  const heads = [];
  const puts = [];
  const deletes = [];
  return {
    binding: {
      async get(key) {
        gets.push(key);
        return objects.get(key) ?? null;
      },
      async head(key) {
        heads.push(key);
        return objects.get(key) ?? null;
      },
      async put(key, value, options) {
        puts.push({ key, value, options });
        objects.set(key, {
          body: value,
          size: value.byteLength,
          customMetadata: options?.customMetadata ?? {},
          httpMetadata: options?.httpMetadata ?? {},
        });
      },
      async delete(key) {
        deletes.push(key);
        objects.delete(key);
      },
    },
    gets,
    heads,
    puts,
    deletes,
  };
}

// The root layout loads the public header/footer content (published
// site.contact, Training visibility and the recruitment state) for every page, including ones that
// then deny access. Those reads (and the schema readiness seed) are public, so
// denial assertions only require that no other D1 access happened.
function nonChromeD1Calls(calls) {
  return calls.filter((call) => !(
    call.sql.includes("FROM sqlite_schema") ||
    /^\s*INSERT OR IGNORE INTO (?:application_settings|maintenance_state)\b/.test(call.sql) ||
    (call.sql.includes("FROM content_entries WHERE key = ? AND published_at IS NOT NULL") &&
      ["site.contact", "training.visible"].includes(call.bindings[0])) ||
    /^\s*SELECT open, introduction, closed_message, notification_recipients,\s+privacy_policy_version, retention_days\s+FROM application_settings WHERE id = 1\s*$/.test(call.sql)
  ));
}

async function fetchSecurityRoute(path, {
  d1 = securityD1(),
  r2 = securityR2(),
  identity,
  method = "GET",
  headers = {},
  body,
  runtime = {},
} = {}) {
  const runtimeEnv = {
    DB: d1.binding,
    FILES: r2.binding,
    ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) },
    ...runtime,
  };
  globalThis.__testCloudflareEnv = runtimeEnv;
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("security-test", `${process.pid}-${Date.now()}-${Math.random()}`);
  try {
    const { default: worker } = await import(workerUrl.href);
    const requestHeaders = new Headers(headers);
    if (!requestHeaders.has("accept")) requestHeaders.set("accept", "application/json");
    if (identity) {
      requestHeaders.set("oai-authenticated-user-id", identity.external_user_id);
      requestHeaders.set("oai-authenticated-user-email", identity.email);
    }
    const requestInit = {
        method,
        headers: requestHeaders,
        body,
      };
    if (body instanceof ReadableStream) requestInit.duplex = "half";
    return await worker.fetch(
      new Request(new URL(path, "https://mawatch.test"), requestInit),
      runtimeEnv,
      { waitUntil() {}, passThroughOnException() {} },
    );
  } finally {
    delete globalThis.__testCloudflareEnv;
  }
}

function openOversizedAnalyticsBody() {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(513).fill(97));
    },
    cancel() {},
  });
  return stream;
}

function openOversizedApplicationBody() {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(11 * 1024 * 1024));
      controller.close();
    },
  });
}

test("aggregate analytics is disabled by default and rejects cross-origin or sensitive payloads before D1", async () => {
  const disabledD1 = securityD1();
  const disabled = await fetchSecurityRoute("/api/analytics", {
    d1: disabledD1,
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ event: "page_view", value: "home" }),
  });
  assert.equal(disabled.status, 204);
  assert.equal(disabledD1.calls.length, 0);

  const crossOriginD1 = securityD1();
  const crossOrigin = await fetchSecurityRoute("/api/analytics", {
    d1: crossOriginD1,
    method: "POST",
    runtime: { ANALYTICS_ENABLED: "true" },
    headers: {
      "content-type": "application/json",
      origin: "https://attacker.example",
      "sec-fetch-site": "cross-site",
    },
    body: JSON.stringify({ event: "page_view", value: "home" }),
  });
  assert.equal(crossOrigin.status, 403);
  assert.equal(crossOriginD1.calls.length, 0);

  const sensitiveD1 = securityD1();
  const sensitive = await fetchSecurityRoute("/api/analytics", {
    d1: sensitiveD1,
    method: "POST",
    runtime: { ANALYTICS_ENABLED: "true" },
    headers: {
      "content-type": "application/json",
      origin: "https://mawatch.test",
      "sec-fetch-site": "same-origin",
    },
    body: JSON.stringify({
      event: "application_validation_failure",
      value: "client_validation",
      email: "student@example.test",
    }),
  });
  assert.equal(sensitive.status, 400);
  assert.equal(sensitiveD1.calls.length, 0);
});

test("analytics stream reading cancels at byte 513 despite missing or false Content-Length", async () => {
  for (const contentLength of [undefined, "0"]) {
    const body = openOversizedAnalyticsBody();
    const headers = {
      "content-type": "application/json",
      origin: "https://mawatch.test",
      "sec-fetch-site": "same-origin",
      ...(contentLength === undefined ? {} : { "content-length": contentLength }),
    };
    const d1 = securityD1();
    const response = await fetchSecurityRoute("/api/analytics", {
      d1,
      method: "POST",
      runtime: { ANALYTICS_ENABLED: "true" },
      headers,
      body,
    });
    assert.equal(response.status, 413);
    assert.equal(d1.calls.length, 0, "oversized analytics bodies must not reach D1");
  }
});

test("application CV uploads reject oversized streams with missing or false Content-Length", async () => {
  const settings = {
    open: 1,
    notification_recipients: JSON.stringify(["applications@mawatch.test"]),
    privacy_policy_version: "2026-12-17",
    retention_days: 180,
  };
  const runtime = {
    NEXT_PUBLIC_SITE_URL: "https://mawatch.test",
    APPLICATION_INTAKE_ENABLED: "true",
    MAINTENANCE_SCHEDULER_ENABLED: "true",
    APPROVED_APPLICANT_RETENTION_DAYS: "180",
    APPROVED_APPLICATION_PRIVACY_VERSION: "2026-12-17",
    EMAIL_WEBHOOK_URL: "https://email.mawatch.test/send",
    EMAIL_WEBHOOK_TOKEN: "email-secret",
    MALWARE_SCAN_WEBHOOK_URL: "https://scanner.mawatch.test/scan",
    MALWARE_SCAN_WEBHOOK_TOKEN: "scanner-secret",
  };

  for (const contentLength of [undefined, "1"]) {
    const d1 = securityD1({ applicationSettings: settings });
    const response = await fetchSecurityRoute("/api/applications", {
      d1,
      method: "POST",
      runtime,
      headers: {
        "content-type": "multipart/form-data; boundary=application-upload",
        origin: "https://mawatch.test",
        "sec-fetch-site": "same-origin",
        ...(contentLength === undefined ? {} : { "content-length": contentLength }),
      },
      body: openOversizedApplicationBody(),
    });
    assert.equal(response.status, 413);
    assert.match(await response.text(), /Payload Too Large|CVs may be up to 10 MB/i);
    assert.equal(
      d1.calls.some((call) => call.sql.includes("INSERT INTO applicants")),
      false,
      "oversized application bodies must not reach applicant persistence",
    );
  }
});

test("closing applications after a CV is staged wins and removes the private object", async () => {
  const openSettings = {
    open: 1,
    notification_recipients: JSON.stringify(["applications@mawatch.test"]),
    privacy_policy_version: "2026-12-17",
    retention_days: 180,
  };
  let settingsReads = 0;
  const d1 = securityD1({
    applicationSettings() {
      settingsReads += 1;
      return settingsReads >= 3 ? { ...openSettings, open: 0 } : openSettings;
    },
  });
  const r2 = securityR2();
  const form = new FormData();
  form.set("name", "Applicant Example");
  form.set("university", "Example University");
  form.set("email", "applicant@example.test");
  // The single-choice field from the previous form is still accepted.
  form.set("division", "law");
  form.set("yearsToGraduation", "1");
  form.set("privacyConsent", "true");
  form.set("formStartedAt", String(Date.now() - 5_000));
  form.set("submissionKey", "closure-race-test");
  form.set(
    "cv",
    new File(["%PDF-1.7\nplain fixture"], "candidate.pdf", {
      type: "application/pdf",
    }),
  );

  const response = await fetchSecurityRoute("/api/applications", {
    d1,
    r2,
    method: "POST",
    runtime: {
      NEXT_PUBLIC_SITE_URL: "https://mawatch.test",
      APPLICATION_INTAKE_ENABLED: "true",
      MAINTENANCE_SCHEDULER_ENABLED: "true",
      APPROVED_APPLICANT_RETENTION_DAYS: "180",
      APPROVED_APPLICATION_PRIVACY_VERSION: "2026-12-17",
      EMAIL_WEBHOOK_URL: "https://email.mawatch.test/send",
      EMAIL_WEBHOOK_TOKEN: "email-secret",
      MALWARE_SCAN_WEBHOOK_URL: "https://scanner.mawatch.test/scan",
      MALWARE_SCAN_WEBHOOK_TOKEN: "scanner-secret",
    },
    headers: {
      origin: "https://mawatch.test",
      "sec-fetch-site": "same-origin",
    },
    body: form,
  });
  assert.equal(response.status, 409);
  assert.equal(r2.puts.length, 1);
  assert.deepEqual(r2.deletes, [r2.puts[0].key]);
  assert.equal(
    d1.calls.some((call) => call.sql.includes("INSERT INTO applicants")),
    false,
  );
});

test("applications store every division, graduation year and Finance preferences", async () => {
  const settings = {
    open: 1,
    notification_recipients: JSON.stringify(["applications@mawatch.test"]),
    privacy_policy_version: "2026-12-17",
    retention_days: 180,
  };
  const runtime = {
    NEXT_PUBLIC_SITE_URL: "https://mawatch.test",
    APPLICATION_INTAKE_ENABLED: "true",
    MAINTENANCE_SCHEDULER_ENABLED: "true",
    APPROVED_APPLICANT_RETENTION_DAYS: "180",
    APPROVED_APPLICATION_PRIVACY_VERSION: "2026-12-17",
    EMAIL_WEBHOOK_URL: "https://email.mawatch.test/send",
    EMAIL_WEBHOOK_TOKEN: "email-secret",
    MALWARE_SCAN_WEBHOOK_URL: "https://scanner.mawatch.test/scan",
    MALWARE_SCAN_WEBHOOK_TOKEN: "scanner-secret",
  };
  const industries = [
    "technology", "media-telecoms", "energy-resources", "industrials",
    "consumer-retail", "healthcare", "financial-institutions", "real-estate",
  ];
  const submit = async (fields, key) => {
    const form = new FormData();
    form.set("name", "Applicant Example");
    form.set("university", "Example University");
    form.set("email", `${key}@example.test`);
    form.set("privacyConsent", "true");
    form.set("formStartedAt", String(Date.now() - 5_000));
    form.set("submissionKey", key);
    form.set("cv", new File(["%PDF-1.7\nplain fixture"], "candidate.pdf", { type: "application/pdf" }));
    for (const [name, value] of fields) form.append(name, value);
    const d1 = securityD1({ applicationSettings: settings });
    const response = await fetchSecurityRoute("/api/applications", {
      d1,
      r2: securityR2(),
      method: "POST",
      runtime,
      headers: { origin: "https://mawatch.test", "sec-fetch-site": "same-origin" },
      body: form,
    });
    const insert = d1.calls.find((call) => call.sql.includes("INSERT INTO applicants"));
    const emails = d1.calls
      .filter((call) => call.sql.includes("'email'"))
      .map((call) => JSON.parse(call.bindings[1]));
    return { response, insert, emails };
  };
  // Industry ranks: real-estate first, technology last.
  const ranks = industries.map((slug, index) => [`industryRank-${slug}`, String(industries.length - index)]);

  const finance = await submit([
    ["divisions", "markets"],
    ["divisions", "finance"],
    ["yearsToGraduation", "0"],
    ...ranks,
    ["teamLeadPreference", "Alex Example"],
  ], "finance-markets");
  assert.equal(finance.response.status, 201);
  assert.equal(finance.insert?.bindings[5], "finance");
  assert.equal(finance.insert?.bindings[16], JSON.stringify(["finance", "markets"]));
  assert.equal(finance.insert?.bindings[17], 0);
  assert.equal(finance.insert?.bindings[18], JSON.stringify([...industries].reverse()));
  assert.equal(finance.insert?.bindings[19], "Alex Example");
  const confirmation = finance.emails.find((job) => job.template === "applicant-confirmation");
  assert.equal(confirmation?.data.division, "Finance and Markets");
  assert.equal(confirmation?.data.divisionNoun, "divisions");

  const legal = await submit([
    ["divisions", "law"],
    ["yearsToGraduation", "3"],
    ["industryRank-technology", "1"],
    ["teamLeadPreference", "Ignored for non-Finance applicants"],
  ], "legal-only");
  assert.equal(legal.response.status, 201);
  assert.equal(legal.insert?.bindings[16], JSON.stringify(["law"]));
  assert.equal(legal.insert?.bindings[18], "[]");
  assert.equal(legal.insert?.bindings[19], null);

  const unranked = await submit([["divisions", "finance"], ["yearsToGraduation", "1"]], "unranked");
  assert.equal(unranked.response.status, 422);
  assert.match((await unranked.response.json()).fields.industryRanking, /Rank every industry/);

  const duplicateRanks = await submit([
    ["divisions", "finance"],
    ["yearsToGraduation", "1"],
    ...industries.map((slug) => [`industryRank-${slug}`, "1"]),
  ], "duplicate-ranks");
  assert.equal(duplicateRanks.response.status, 422);

  const incomplete = await submit([["yearsToGraduation", "4"]], "incomplete");
  assert.equal(incomplete.response.status, 422);
  const { fields } = await incomplete.response.json();
  assert.match(fields.divisions, /at least one division/);
  assert.match(fields.yearsToGraduation, /years you have until graduation/);
  assert.equal(incomplete.insert, undefined);
});

test("a configured Turnstile challenge gates applications before any storage or queueing", async () => {
  const settings = {
    open: 1,
    notification_recipients: JSON.stringify(["applications@mawatch.test"]),
    privacy_policy_version: "2026-12-17",
    retention_days: 180,
  };
  const runtime = {
    NEXT_PUBLIC_SITE_URL: "https://mawatch.test",
    APPLICATION_INTAKE_ENABLED: "true",
    MAINTENANCE_SCHEDULER_ENABLED: "true",
    APPROVED_APPLICANT_RETENTION_DAYS: "180",
    APPROVED_APPLICATION_PRIVACY_VERSION: "2026-12-17",
    EMAIL_WEBHOOK_URL: "https://email.mawatch.test/send",
    EMAIL_WEBHOOK_TOKEN: "email-secret",
    MALWARE_SCAN_WEBHOOK_URL: "https://scanner.mawatch.test/scan",
    MALWARE_SCAN_WEBHOOK_TOKEN: "scanner-secret",
    TURNSTILE_SITE_KEY: "0x4AAAAAAAsite",
    TURNSTILE_SECRET_KEY: "turnstile-secret",
  };
  const siteverify = [];
  let answer = () => Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), "https://challenges.cloudflare.com/turnstile/v0/siteverify");
    siteverify.push(Object.fromEntries(new URLSearchParams(init.body)));
    return answer();
  };
  const submit = async ({ token, key = "turnstile-test", d1 = securityD1({ applicationSettings: settings }), env = runtime } = {}) => {
    const form = new FormData();
    form.set("name", "Applicant Example");
    form.set("university", "Example University");
    form.set("email", "applicant@example.test");
    form.set("divisions", "law");
    form.set("yearsToGraduation", "1");
    form.set("privacyConsent", "true");
    form.set("formStartedAt", String(Date.now() - 5_000));
    form.set("submissionKey", key);
    form.set("cv", new File(["%PDF-1.7\nplain fixture"], "candidate.pdf", { type: "application/pdf" }));
    if (token !== undefined) form.set("cf-turnstile-response", token);
    const r2 = securityR2();
    const response = await fetchSecurityRoute("/api/applications", {
      d1, r2, method: "POST", runtime: env,
      headers: { origin: "https://mawatch.test", "sec-fetch-site": "same-origin", "cf-connecting-ip": "203.0.113.9" },
      body: form,
    });
    const writes = d1.calls.filter((call) => /INSERT INTO (?:applicants|background_jobs|applicant_status_history)/.test(call.sql));
    return { response, body: await response.json(), puts: r2.puts.length, writes: writes.length };
  };
  try {
    for (const token of [undefined, "expired-token"]) {
      const rejected = await submit({ token });
      assert.equal(rejected.response.status, 400);
      assert.match(rejected.body.error, /security check/);
      assert.ok(rejected.body.fields.challenge);
      assert.equal(rejected.puts, 0, "no CV is staged");
      assert.equal(rejected.writes, 0, "no applicant, job or email is queued");
    }
    assert.equal(siteverify.length, 1, "an empty token never reaches Siteverify");
    assert.deepEqual(siteverify[0], { secret: "turnstile-secret", response: "expired-token", remoteip: "203.0.113.9" });

    answer = () => new Response("Service Unavailable", { status: 503 });
    const outage = await submit({ token: "valid-looking" });
    assert.equal(outage.response.status, 503);
    assert.match(outage.body.error, /try again/);
    assert.equal(outage.puts + outage.writes, 0);

    answer = () => Response.json({ success: true, hostname: "mawatch.test", action: "application" });
    const accepted = await submit({ token: "fresh-token" });
    assert.equal(accepted.response.status, 201);
    assert.equal(accepted.puts, 1);
    assert.ok(accepted.writes >= 3);

    // Re-sending an already stored submission stores nothing and needs no new token.
    const before = siteverify.length;
    const stored = securityD1({ applicationSettings: settings });
    const storedFirst = stored.binding.prepare;
    stored.binding.prepare = (sql) => sql.includes("FROM applicants WHERE submission_key = ?")
      ? { bind: () => ({ first: async () => ({ present: 1 }) }) }
      : storedFirst(sql);
    const duplicate = await submit({ token: "already-used", d1: stored });
    assert.equal(duplicate.response.status, 200);
    assert.equal(duplicate.puts + duplicate.writes, 0);
    assert.equal(siteverify.length, before);

    // Without both keys the form behaves as before: no token is required.
    const legacy = await submit({ env: { ...runtime, TURNSTILE_SECRET_KEY: "" } });
    assert.equal(legacy.response.status, 201);
    assert.equal(siteverify.length, before);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("the application page alone loads Turnstile, and only when both keys are set", async () => {
  const settings = {
    open: 1,
    introduction: "Apply now",
    closed_message: "Closed",
    notification_recipients: JSON.stringify(["applications@mawatch.test"]),
    privacy_policy_version: "2026-12-17",
    retention_days: 180,
  };
  const intake = {
    NEXT_PUBLIC_SITE_URL: "https://mawatch.test",
    APPLICATION_INTAKE_ENABLED: "true",
    MAINTENANCE_SCHEDULER_ENABLED: "true",
    APPROVED_APPLICANT_RETENTION_DAYS: "180",
    APPROVED_APPLICATION_PRIVACY_VERSION: "2026-12-17",
    EMAIL_WEBHOOK_URL: "https://email.mawatch.test/send",
    EMAIL_WEBHOOK_TOKEN: "email-secret",
    MALWARE_SCAN_WEBHOOK_URL: "https://scanner.mawatch.test/scan",
    MALWARE_SCAN_WEBHOOK_TOKEN: "scanner-secret",
  };
  const page = async (path, runtime) => (await fetchSecurityRoute(path, {
    d1: securityD1({ applicationSettings: settings }),
    headers: { accept: "text/html" },
    runtime: { ...intake, ...runtime },
  })).text();
  const keys = { TURNSTILE_SITE_KEY: "0x4AAAAAAAsite", TURNSTILE_SECRET_KEY: "turnstile-secret" };
  assert.match(await page("/apply", {}), /Submit application/);
  const apply = await page("/apply", keys);
  assert.match(apply, /data-turnstile-container/);
  assert.match(apply, /0x4AAAAAAAsite/);
  assert.doesNotMatch(apply, /turnstile-secret/);
  assert.doesNotMatch(await page("/apply", { TURNSTILE_SITE_KEY: "0x4AAAAAAAsite" }), /data-turnstile-container/);
  for (const path of ["/", "/info", "/privacy"]) {
    assert.doesNotMatch(await page(path, keys), /challenges\.cloudflare\.com/, path);
  }
  assert.match(await page("/privacy", keys), /uses Cloudflare Turnstile to prevent automated submissions/);
  assert.doesNotMatch(await page("/privacy", {}), /Turnstile/);
});

test("publication creation stores an extensionless valid source under a safe .pdf key", async () => {
  const admin = adminRow();
  const d1 = securityD1({ admins: [admin] });
  const r2 = securityR2();
  const form = new FormData();
  form.set("type", "strategic");
  form.set("title", "Extensionless source report");
  form.set("slug", "extensionless-source-report");
  form.set("summary", "A report used to verify parser-compatible source naming.");
  form.set("publicationDate", "2026-08-04");
  form.set(
    "sourcePdf",
    new File(["%PDF-1.7\nplain fixture"], "uploaded-source", {
      type: "application/pdf",
    }),
  );

  const response = await fetchSecurityRoute("/api/admin/publications", {
    d1,
    r2,
    identity: admin,
    method: "POST",
    headers: {
      origin: "https://mawatch.test",
      "sec-fetch-site": "same-origin",
    },
    body: form,
  });
  assert.equal(response.status, 201);
  assert.equal(r2.puts.length, 1);
  assert.match(r2.puts[0].key, /-uploaded-source\.pdf$/);
  assert.equal(
    r2.puts[0].options.customMetadata.originalFilename,
    "uploaded-source.pdf",
  );
  assert.doesNotMatch(
    JSON.stringify(d1.calls),
    /Extraction will begin after the source file passes the configured malware scan/,
  );
});

test("an admin can recover a parser failure and acknowledge retained warnings", async () => {
  const admin = adminRow();
  const publicationId = "publication_44444444-4444-4444-8444-444444444444";
  const basePublication = {
    id: publicationId,
    type: "strategic",
    title: "Manual recovery report",
    slug: "manual-recovery-report",
    summary: "A publication used to verify parser recovery controls.",
    publication_date: Date.parse("2026-08-04T12:00:00.000Z"),
    status: "parse_failed",
    scheduled_at: null,
    authors: JSON.stringify(["M&A Watch"]),
    chapter: null,
    cover_image_key: null,
    source_pdf_key: `private/publications/${publicationId}/source.pdf`,
    web_body: JSON.stringify([
      { id: "intro", type: "paragraph", content: [{ text: "Manually checked body." }] },
    ]),
    parser_version: "fixture",
    parse_warnings: JSON.stringify(["Check a low-confidence table."]),
    parse_error: "The parser could not read the source layout.",
    structured_metadata: "{}",
    featured: 0,
    created_at: 1_000,
    updated_at: 2_000,
    edit_version: 0,
    published_at: null,
  };
  const mutationHeaders = {
    origin: "https://mawatch.test",
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
  };

  const recoveryD1 = securityD1({
    admins: [admin],
    publications: [basePublication],
  });
  const recovery = await fetchSecurityRoute(`/api/admin/publications/${publicationId}`, {
    d1: recoveryD1,
    identity: admin,
    method: "PATCH",
    headers: mutationHeaders,
    body: JSON.stringify({ intent: "manual_draft", expectedVersion: 0 }),
  });
  assert.equal(recovery.status, 200);
  const recoveryUpdate = recoveryD1.calls.find(
    (call) => call.operation === "run" && call.sql.includes("UPDATE publications SET title = ?"),
  );
  assert.equal(recoveryUpdate?.bindings[8], "draft");
  assert.equal(recoveryUpdate?.bindings[16], null);
  assert.match(recoveryUpdate?.bindings[15] ?? "", /MANUAL_PARSER_RECOVERY/);
  assert.match(recoveryUpdate?.bindings[15] ?? "", /low-confidence table/);

  const bypassD1 = securityD1({
    admins: [admin],
    publications: [{
      ...basePublication,
      status: "uploaded",
      parse_error: null,
      parse_warnings: "[]",
      updated_at: 2_500,
    }],
  });
  const bypass = await fetchSecurityRoute(`/api/admin/publications/${publicationId}`, {
    d1: bypassD1,
    identity: admin,
    method: "PATCH",
    headers: mutationHeaders,
    body: JSON.stringify({ intent: "manual_draft", expectedVersion: 0 }),
  });
  assert.equal(bypass.status, 200);
  const bypassUpdate = bypassD1.calls.find(
    (call) => call.operation === "run" && call.sql.includes("UPDATE publications SET title = ?"),
  );
  assert.match(bypassUpdate?.bindings[15] ?? "", /MANUAL_PARSER_RECOVERY/);

  const acknowledgeD1 = securityD1({
    admins: [admin],
    publications: [{
      ...basePublication,
      status: "draft",
      parse_error: null,
      parse_warnings: recoveryUpdate.bindings[15],
      updated_at: 3_000,
    }],
  });
  const acknowledged = await fetchSecurityRoute(`/api/admin/publications/${publicationId}`, {
    d1: acknowledgeD1,
    identity: admin,
    method: "PATCH",
    headers: mutationHeaders,
    body: JSON.stringify({ intent: "acknowledge_warnings", expectedVersion: 0 }),
  });
  assert.equal(acknowledged.status, 200);
  const acknowledgeUpdate = acknowledgeD1.calls.find(
    (call) => call.operation === "run" && call.sql.includes("UPDATE publications SET title = ?"),
  );
  assert.equal(acknowledgeUpdate?.bindings[15], "[]");
  assert.equal(acknowledgeUpdate?.bindings[16], null);
});

test("an admin can classify a publication for Industry Watch and record its advisors", async () => {
  const admin = adminRow();
  const publicationId = "publication_46464646-4646-4646-8646-464646464646";
  const publication = {
    id: publicationId,
    type: "strategic",
    title: "Industry classification report",
    slug: "industry-classification-report",
    summary: "A publication used to verify Industry Watch classification.",
    publication_date: Date.parse("2026-08-04T12:00:00.000Z"),
    status: "draft",
    scheduled_at: null,
    authors: JSON.stringify(["M&A Watch"]),
    chapter: null,
    industry: "healthcare",
    advisors: JSON.stringify(["Example Bank"]),
    cover_image_key: null,
    source_pdf_key: `private/publications/${publicationId}/source.pdf`,
    web_body: JSON.stringify([
      { id: "intro", type: "paragraph", content: [{ text: "Classified body." }] },
    ]),
    parser_version: "fixture",
    parse_warnings: "[]",
    parse_error: null,
    structured_metadata: "{}",
    featured: 0,
    created_at: 1_000,
    updated_at: 2_000,
    edit_version: 0,
    published_at: null,
  };
  const headers = {
    origin: "https://mawatch.test",
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
  };
  const save = async (body) => {
    const d1 = securityD1({ admins: [admin], publications: [publication] });
    const response = await fetchSecurityRoute(`/api/admin/publications/${publicationId}`, {
      d1,
      identity: admin,
      method: "PATCH",
      headers,
      body: JSON.stringify({ intent: "save", expectedVersion: 0, ...body }),
    });
    const update = d1.calls.find(
      (call) => call.operation === "run" && call.sql.includes("UPDATE publications SET title = ?"),
    );
    return { response, update };
  };

  const webBody = JSON.stringify([
    { id: "summary", type: "heading", level: 3, content: [{ text: "Overview" }] },
    { id: "figure", type: "image", src: "/figures/example.png", width: 100, height: 100, alt: "" },
  ]);
  const legacy = await save({ webBody, expectedVersion: undefined });
  assert.equal(legacy.response.status, 409);
  assert.equal(legacy.update, undefined);
  const saved = await save({ webBody, expectedVersion: 0 });
  assert.equal(saved.response.status, 200);
  assert.ok((await saved.response.json()).updatedAt > publication.updated_at);
  const review = await save({ webBody, expectedVersion: 0, intent: "review" });
  assert.equal(review.response.status, 409);
  assert.match(await review.response.text(), /Save the editorial changes/);
  assert.equal(review.update, undefined);

  const classified = await save({ industry: "technology" });
  const stale = await save({ webBody, expectedVersion: 1 });
  assert.equal(stale.response.status, 409);
  assert.equal(stale.update, undefined);
  assert.equal(classified.response.status, 200);
  assert.equal(classified.update?.bindings[17], "technology");

  const untouched = await save({ title: "Industry classification report, revised" });
  assert.equal(untouched.response.status, 200);
  assert.equal(untouched.update?.bindings[17], "healthcare");
  assert.equal(untouched.update?.bindings[18], JSON.stringify(["Example Bank"]));

  const advised = await save({ advisors: "Bank A, Law Firm B LLP; bank a" });
  assert.equal(advised.response.status, 200);
  assert.equal(advised.update?.bindings[18], JSON.stringify(["Bank A", "Law Firm B LLP"]));
  assert.match(advised.update?.bindings[14] ?? "", /Law Firm B LLP/);

  const split = await save({ financialAdvisors: "Alpha", legalAdvisors: "Bravo" });
  assert.equal(split.response.status, 200);
  assert.deepEqual(JSON.parse(split.update.bindings[18]), {
    financialAdvisors: ["Alpha"], legalAdvisors: ["Bravo"], otherAdvisors: ["Example Bank"],
  });

  const cleared = await save({ industry: "" });
  assert.equal(cleared.response.status, 200);
  assert.equal(cleared.update?.bindings[17], null);

  const invalid = await save({ industry: "not-an-industry" });
  assert.equal(invalid.response.status, 422);
  assert.equal(invalid.update, undefined);
});

test("a late terminal parser failure preserves manual recovery but audits a genuine parsing failure", async () => {
  const publicationId = "publication_55555555-5555-4555-8555-555555555555";
  const sourceKey = `private/publications/${publicationId}/source.pdf`;
  const job = {
    id: "job_55555555-5555-4555-8555-555555555555",
    type: "publication_parse",
    payload: JSON.stringify({ publicationId, key: sourceKey }),
    attempts: 0,
  };
  const runtime = {
    MAINTENANCE_TOKEN: "maintenance-secret",
    PARSER_WEBHOOK_URL: "https://parser.mawatch.test/extract",
    PARSER_WEBHOOK_TOKEN: "parser-secret",
  };

  async function runTerminalFailure(status) {
    const publication = {
      id: publicationId,
      type: "strategic",
      status,
      source_pdf_key: sourceKey,
    };
    const d1 = securityD1({
      publications: [publication],
      queuedJobs: [job],
      modelPublicationParserFailure: true,
    });
    const response = await fetchSecurityRoute("/api/maintenance", {
      d1,
      runtime,
      method: "POST",
      headers: { authorization: "Bearer maintenance-secret" },
    });
    assert.equal(response.status, 200);
    return { d1, publication };
  }

  const recovered = await runTerminalFailure("draft");
  assert.equal(recovered.publication.status, "draft");
  assert.deepEqual(recovered.d1.auditActions, []);

  const processing = await runTerminalFailure("parsing");
  assert.equal(processing.publication.status, "parse_failed");
  assert.deepEqual(processing.d1.auditActions, ["publication.parse_failed"]);
});

test("publication publish and source replacement reject a stale editorial snapshot", async () => {
  const admin = adminRow();
  const publicationId = "publication_33333333-3333-4333-8333-333333333333";
  const sourceKey = `private/publications/${publicationId}/source.pdf`;
  const publication = {
    id: publicationId,
    type: "strategic",
    title: "Concurrent publication",
    slug: "concurrent-publication",
    summary: "A publication used to exercise optimistic workflow guards.",
    publication_date: Date.parse("2026-08-04T12:00:00.000Z"),
    status: "review",
    scheduled_at: null,
    authors: JSON.stringify(["M&A Watch"]),
    chapter: null,
    cover_image_key: null,
    source_pdf_key: sourceKey,
    web_body: JSON.stringify([
      { id: "intro", type: "paragraph", content: [{ text: "Approved body." }] },
    ]),
    parser_version: "fixture",
    parse_warnings: "[]",
    parse_error: null,
    structured_metadata: "{}",
    featured: 0,
    created_at: 1_000,
    updated_at: 2_000,
    edit_version: 0,
    published_at: null,
  };
  const d1 = securityD1({
    admins: [admin],
    publications: [publication],
    jobs: [{ publicationId, status: "succeeded" }],
    publicationMutationChanges: 0,
  });
  const r2 = securityR2({
    [sourceKey]: storedObject("%PDF-1.7 clean", { scanStatus: "clean" }),
  });
  const mutationHeaders = {
    origin: "https://mawatch.test",
    "sec-fetch-site": "same-origin",
  };

  const publish = await fetchSecurityRoute(`/api/admin/publications/${publicationId}`, {
    d1,
    r2,
    identity: admin,
    method: "PATCH",
    headers: { ...mutationHeaders, "content-type": "application/json" },
    body: JSON.stringify({ intent: "publish", expectedVersion: 0 }),
  });
  assert.equal(publish.status, 409);
  const guardedPublish = d1.calls.find(
    (call) => call.operation === "run" && call.sql.includes("UPDATE publications SET title = ?"),
  );
  assert.match(
    guardedPublish?.sql ?? "",
    /source_pdf_key IS \? AND status = \? AND updated_at = \?/,
  );

  const replacementForm = new FormData();
  replacementForm.set("confirmReplace", "true");
  replacementForm.set("expectedVersion", "0");
  replacementForm.set(
    "sourcePdf",
    new File(["%PDF-1.7 replacement"], "replacement.pdf", {
      type: "application/pdf",
    }),
  );
  const replacement = await fetchSecurityRoute(`/api/admin/publications/${publicationId}`, {
    d1,
    r2,
    identity: admin,
    method: "PATCH",
    headers: mutationHeaders,
    body: replacementForm,
  });
  assert.equal(replacement.status, 409);
  assert.equal(r2.puts.length, 1);
  assert.deepEqual(r2.deletes, [r2.puts[0].key]);
  const guardedReplacement = d1.calls.find(
    (call) => call.operation === "run" && call.sql.includes("UPDATE publications SET source_pdf_key = ?"),
  );
  assert.match(
    guardedReplacement?.sql ?? "",
    /source_pdf_key IS \? AND status = \? AND updated_at = \?/,
  );
});

test("same-origin analytics writes only a daily aggregate and enforces a public global limit", async () => {
  const d1 = securityD1();
  const response = await fetchSecurityRoute("/api/analytics", {
    d1,
    method: "POST",
    runtime: { ANALYTICS_ENABLED: "true" },
    headers: {
      "content-type": "application/json",
      origin: "https://mawatch.test",
      "sec-fetch-site": "same-origin",
      "cf-connecting-ip": "203.0.113.44",
      "user-agent": "Private test browser",
      referer: "https://mawatch.test/reports?q=sensitive-target",
    },
    body: JSON.stringify({ event: "publication_search", value: "all" }),
  });
  assert.equal(response.status, 204);
  const aggregateWrite = d1.calls.find((call) => call.sql.includes("INSERT INTO analytics_daily"));
  assert.ok(aggregateWrite);
  assert.deepEqual(aggregateWrite.bindings.slice(1, 4), [
    "publication_search",
    "collection",
    "all",
  ]);
  assert.doesNotMatch(
    JSON.stringify(aggregateWrite),
    /203\.0\.113\.44|Private test browser|sensitive-target|student@example/i,
  );
  const limiter = d1.calls.find((call) => call.sql.includes("RETURNING attempts"));
  assert.equal(limiter?.bindings[0], "analytics:public:global");

  const limitedD1 = securityD1({ analyticsAttempts: 3_001 });
  const limited = await fetchSecurityRoute("/api/analytics", {
    d1: limitedD1,
    method: "POST",
    runtime: { ANALYTICS_ENABLED: "true" },
    headers: {
      "content-type": "application/json",
      origin: "https://mawatch.test",
      "sec-fetch-site": "same-origin",
    },
    body: JSON.stringify({ event: "page_view", value: "home" }),
  });
  assert.equal(limited.status, 429);
  assert.equal(
    limitedD1.calls.some((call) => call.sql.includes("INSERT INTO analytics_daily")),
    false,
  );
});

test("aggregate analytics reporting is Admin-only and appears in regular Admin navigation", async () => {
  const anonymousD1 = securityD1();
  const anonymous = await fetchSecurityRoute("/admin/analytics", {
    d1: anonymousD1,
    headers: { accept: "text/html" },
  });
  assert.match(String(anonymous.status), /^30[2378]$/);
  assert.equal(
    new URL(anonymous.headers.get("location"), "https://mawatch.test").pathname,
    "/admin/login",
  );

  const admin = adminRow();
  const adminD1 = securityD1({ admins: [admin] });
  const allowed = await fetchSecurityRoute("/admin/analytics", {
    d1: adminD1,
    identity: admin,
    headers: { accept: "text/html" },
  });
  assert.equal(allowed.status, 200);
  const html = await allowed.text();
  assert.match(html, /Aggregate analytics/i);
  assert.match(html, /href="\/admin\/analytics"/i);
  assert.match(html, /Cookie-free, first-party daily counters/i);
});

test("the user guide is in Admin navigation and is generated as a PDF for administrators only", async () => {
  const anonymous = await fetchSecurityRoute("/api/admin/guide");
  assert.equal(anonymous.status, 401);

  const member = adminRow({ id: "user_member", email: "member@mawatch.test", role: "member" });
  const denied = await fetchSecurityRoute("/api/admin/guide", {
    d1: securityD1({ admins: [member] }),
    identity: member,
  });
  assert.equal(denied.status, 401);

  const admin = adminRow();
  const d1 = securityD1({ admins: [admin] });
  const page = await fetchSecurityRoute("/admin/guide", { d1, identity: admin, headers: { accept: "text/html" } });
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Administration user guide/);
  assert.match(html, /href="\/admin\/guide"/);
  assert.match(html, /href="\/api\/admin\/guide\?download=1"/);
  assert.match(html, /Homepage university map/);

  const pdf = await fetchSecurityRoute("/api/admin/guide?download=1", { d1, identity: admin });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  assert.match(pdf.headers.get("content-disposition"), /^attachment; filename="ma-watch-admin-guide-\d{4}-\d{2}-\d{2}\.pdf"$/);
  assert.match(pdf.headers.get("cache-control"), /no-store/);
  const bytes = new Uint8Array(await pdf.arrayBuffer());
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
  assert.ok(bytes.byteLength > 10_000);
});

test("Training is private by default and admins can show and hide it without a deployment", async () => {
  const admin = adminRow();
  const member = adminRow({ id: "user_member", email: "member@mawatch.test", role: "member" });
  const d1 = securityD1({ admins: [admin, member] });
  const page = (path, identity) => fetchSecurityRoute(path, { d1, identity, headers: { accept: "text/html" } });
  const setVisibility = (visibility, identity, origin = "https://mawatch.test") =>
    fetchSecurityRoute("/api/admin/training", {
      d1, identity, method: "PATCH", headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ visibility }),
    });
  async function checkVisibility(visible) {
    const adminPage = await page("/admin/content", admin);
    assert.match(await adminPage.text(), visible ? /Hide training/ : /Show training/);
    const team = await page("/team");
    assert.equal((await team.text()).includes('href="/training"'), visible);
    const sitemap = await fetchSecurityRoute("/sitemap.xml", { d1 });
    assert.equal(sitemap.status, 200);
    assert.equal((await sitemap.text()).includes("/training</loc>"), visible);
    const training = await page("/training");
    assert.equal(training.status, visible ? 200 : 404);
    assert.equal((await training.text()).includes("Buy the training"), visible);
  }

  await checkVisibility(false);
  assert.equal((await setVisibility("show")).status, 401);
  assert.equal((await setVisibility("show", member)).status, 401);
  assert.equal((await setVisibility("show", admin, "https://elsewhere.test")).status, 403);
  assert.equal((await setVisibility("invalid", admin)).status, 422);
  assert.equal((await setVisibility("show", admin)).status, 200);
  await checkVisibility(true);
  assert.equal((await setVisibility("hide", admin)).status, 200);
  await checkVisibility(false);
  assert.deepEqual(d1.calls.filter(c => c.sql.includes("INSERT INTO audit_log") &&
    c.bindings[4] === "training.visible").map(c => c.bindings[2]), ["training.shown", "training.hidden"]);
});

test("page content administration opens as a focused area navigator", async () => {
  const admin = adminRow();
  const d1 = securityD1({
    admins: [admin],
    contentEntries: [
      { key: "homepage.hero", draft_value: "{}", published_at: Date.now() },
      { key: "homepage.overview", draft_value: "{}", published_at: Date.now() },
      { key: "homepage.editorial", draft_value: "{}", published_at: null },
      { key: "info.page", draft_value: "{}", published_at: null },
      { key: "site.contact", draft_value: "{}", published_at: Date.now() },
    ],
  });

  const landing = await fetchSecurityRoute("/admin/content", {
    d1,
    identity: admin,
    headers: { accept: "text/html" },
  });
  assert.equal(landing.status, 200);
  const landingHtml = await landing.text();
  assert.match(landingHtml, /Choose an area to edit/i);
  assert.match(landingHtml, /href="\/admin\/content\?section=homepage-hero"/i);
  assert.match(landingHtml, /Homepage areas/i);
  assert.match(landingHtml, /Other website content areas/i);
  assert.match(landingHtml, /Published version exists; saved draft may differ/i);
  assert.match(landingHtml, /No published version yet/i);
  assert.doesNotMatch(landingHtml, /Publish saved draft/i);

  const info = await fetchSecurityRoute("/admin/content?section=info", {
    d1,
    identity: admin,
    headers: { accept: "text/html" },
  });
  assert.equal(info.status, 200);
  const infoHtml = await info.text();
  assert.match(infoHtml, /Switch content area/i);
  assert.match(infoHtml, /All page content/i);
  assert.match(infoHtml, /Publish saved draft/i);
  assert.match(infoHtml, /No published version/i);
  assert.doesNotMatch(infoHtml, /Homepage hero/i);
});

test("direct admin APIs deny anonymous, non-member, under-privileged and cross-origin requests", async () => {
  const noMemberD1 = securityD1();
  const anonymous = await fetchSecurityRoute("/api/admin/users", { d1: noMemberD1 });
  assert.equal(anonymous.status, 401);
  assert.equal(noMemberD1.calls.length, 0, "anonymous denial must happen before D1 access");

  const unknownIdentity = adminRow({ email: "unknown@mawatch.test" });
  const nonMember = await fetchSecurityRoute("/api/admin/users", {
    d1: noMemberD1,
    identity: unknownIdentity,
  });
  assert.equal(nonMember.status, 401);

  const regularAdmin = adminRow();
  const adminD1 = securityD1({ admins: [regularAdmin] });
  const roleEscalation = await fetchSecurityRoute("/api/admin/users", {
    d1: adminD1,
    identity: regularAdmin,
  });
  assert.equal(roleEscalation.status, 403);
  assert.match(await roleEscalation.text(), /restricted to Super Users/i);

  const superUser = adminRow({
    id: TEST_SUPER_USER_ID,
    email: "super@mawatch.test",
    role: "super_user",
  });
  const crossOriginD1 = securityD1({ admins: [superUser] });
  const crossOrigin = await fetchSecurityRoute("/api/admin/users", {
    d1: crossOriginD1,
    identity: superUser,
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://attacker.example",
      "sec-fetch-site": "cross-site",
    },
    body: JSON.stringify({ name: "Injected User", email: "evil@example.test", role: "super_user" }),
  });
  assert.equal(crossOrigin.status, 403);
  assert.match(await crossOrigin.text(), /Invalid request origin/i);
  assert.equal(
    crossOriginD1.calls.length,
    0,
    "cross-origin mutation denial must happen before identity or database access",
  );
});

test("Team filters before paging and loads only the requested editor", async () => {
  const admin = adminRow({});
  const teamMembers = Array.from({ length: 56 }, (_, index) => ({
    id: "team_" + index, name: "Person " + index, group_name: "Analysts", role: "Analyst, Finance",
    stage: index === 55 ? "alumni" : "current", consent_at: 100, active: 1, university: "University of York",
    account_email: "mail" + index + "@example.test", biography: "Profile text " + index, updated_at: 100,
  }));
  const d1 = securityD1({ admins: [admin], teamMembers });
  async function team(query = "") {
    const result = await fetchSecurityRoute("/admin/team" + query, {
      d1, identity: admin, headers: { accept: "text/html" },
    });
    assert.equal(result.status, 200);
    return (await result.text()).replace(/<script[\s\S]*?<\/script>/g, "").replaceAll("<!-- -->", "").replaceAll("&amp;", "&");
  }
  const first = await team();
  assert.match(first, /Page 1 of 3/);
  assert.doesNotMatch(first, /Profile text|Person 25|<textarea/);
  const last = await team("?q=york&group=Analysts&stage=live&page=99");
  assert.match(last, /55 of 56 profiles/);
  assert.match(last, /Person 54/);
  assert.doesNotMatch(last, /Person 55/);
  const url = "?q=york&group=Analysts&stage=live&page=3";
  assert.ok(last.includes(url + "&profile=team_54"));
  const editor = await team(url + "&profile=team_54");
  assert.ok(editor.includes('/admin/team' + url + '"'));
  assert.match(editor, /Profile text 54/);
  assert.equal(editor.match(/<textarea/g)?.length, 1);
  assert.match(await team("?q=mail55&stage=alumni"), /Person 55/);
  assert.match(await team("?group=Founders"), /No matching profiles/);
  assert.match(await team("?profile=new"), /new-team-member-name/);
});

test("Super Users can filter member sign-ins without granting administrative controls", async () => {
  const owner = adminRow({ id: TEST_SUPER_USER_ID, role: "super_user", email: "owner@example.test" });
  const admin = adminRow({ id: "user_admin", email: "staff@example.test" });
  const member = adminRow({ id: "user_reader", email: "reader@example.test", role: "member" });
  const invited = { ...adminRow({ id: "user_pending", email: "pending@example.test", role: "member" }), status: "invited" };
  const disabled = { ...adminRow({ id: "user_former", email: "former@example.test", role: "member" }), status: "disabled" };
  const d1 = securityD1({
    admins: [owner, admin, member, invited, disabled],
    teamMembers: [{ id: "team_member", account_id: member.id, role: "Analyst, Law", stage: "alumni" }],
  });
  async function directory(query = "") {
    const response = await fetchSecurityRoute("/admin/users" + query, {
      d1, identity: owner, headers: { accept: "text/html" },
    });
    assert.equal(response.status, 200);
    return (await response.text()).replace(/<script[\s\S]*?<\/script>/g, "").replaceAll("<!-- -->", "");
  }
  const all = await directory();
  for (const user of [owner, admin, member, invited, disabled]) assert.ok(all.includes(user.email));
  assert.match(all, /Final active Super User/);
  const members = await directory("?role=member");
  assert.match(members, /Alumni · Analyst, Law/);
  assert.match(members, /admin\/team\?profile=team_member/);
  assert.match(members, /No linked profile/);
  assert.doesNotMatch(members, /staff@example.test|Change role|Reactivate|Resend|Revoke/);
  assert.match(await directory("?role=member&status=invited"), /pending@example.test/);
  assert.match(await directory("?role=member&status=invited&q=reader"), /No accounts match/);
  assert.doesNotMatch(await directory("?role=admin"), /reader@example.test|Final active Super User/);
  assert.match(await directory("?role=super_user"), /Final active Super User/);
  const response = await fetchSecurityRoute("/api/admin/users?role=member&status=active&q=LAW", { d1, identity: owner });
  assert.deepEqual((await response.json()).users.map(user => user.id), [member.id]);
  const many = securityD1({ admins: [owner, ...Array.from({ length: 31 }, (_, index) =>
    adminRow({ id: "member_" + index, role: "member", email: "member" + index + "@example.test" }))] });
  const secondPage = await fetchSecurityRoute("/admin/users?role=member&page=2", {
    d1: many, identity: owner, headers: { accept: "text/html" },
  });
  const secondHtml = await secondPage.text();
  assert.match(secondHtml, /member30@example.test/);
  assert.doesNotMatch(secondHtml, /member24@example.test/);
  const change = await fetchSecurityRoute("/api/admin/users/" + member.id, {
    d1, identity: owner, method: "PATCH",
    headers: { "content-type": "application/json", origin: "https://mawatch.test" },
    body: JSON.stringify({ action: "set_role", role: "admin", confirmed: "true" }),
  });
  assert.equal(change.status, 409);
});

test("the users page distinguishes email setup and maintenance freshness without exposing credentials", async () => {
  const actor = adminRow({ role: "super_user" });
  const resend = { RESEND_API_KEY: "dummy-private-api-key", EMAIL_FROM: "admin@example.org" };
  for (const [runtime, maintenanceLastCompletedAt, notice] of [
    [{}, null, /Connect an email provider/],
    [resend, null, /Resend credentials detected\. No maintenance run/],
    [resend, Date.now(), /Resend credentials detected\. Maintenance ran/],
  ]) {
    const response = await fetchSecurityRoute("/admin/users", {
      d1: securityD1({ admins: [actor], maintenanceLastCompletedAt }),
      identity: actor,
      headers: { accept: "text/html" },
      runtime,
    });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, notice);
    assert.doesNotMatch(html, /dummy-private-api-key/);
  }
});

test("direct Super User page navigation redirects anonymous and regular administrators", async () => {
  const anonymousD1 = securityD1();
  const anonymous = await fetchSecurityRoute("/admin/users", {
    d1: anonymousD1,
    headers: { accept: "text/html" },
  });
  assert.match(String(anonymous.status), /^30[2378]$/);
  assert.equal(
    new URL(anonymous.headers.get("location"), "https://mawatch.test").pathname,
    "/admin/login",
  );
  assert.match(anonymous.headers.get("location") ?? "", /return_to=%2Fadmin%2Fusers(?:&|$)/);
  assert.deepEqual(nonChromeD1Calls(anonymousD1.calls), []);

  const regularAdmin = adminRow();
  const adminD1 = securityD1({ admins: [regularAdmin] });
  const denied = await fetchSecurityRoute("/admin/users", {
    d1: adminD1,
    identity: regularAdmin,
    headers: { accept: "text/html" },
  });
  assert.match(String(denied.status), /^30[2378]$/);
  assert.equal(
    new URL(denied.headers.get("location"), "https://mawatch.test").pathname,
    "/admin",
  );
  assert.equal(
    new URL(denied.headers.get("location"), "https://mawatch.test").searchParams.get("notice"),
    "permission-denied",
  );
});

test("anonymous admin page navigation redirects to login and preserves the deep link", async () => {
  for (const path of [
    "/admin/applicants",
    "/admin/applicants/applicant_11111111-1111-4111-8111-111111111111",
    "/admin/team",
    "/admin/content",
    "/admin/publications",
    "/admin/publications/new",
    "/admin/publications/publication_11111111-1111-4111-8111-111111111111",
    "/admin/application-settings",
    "/admin/audit-log",
    "/admin/analytics",
  ]) {
    const anonymousD1 = securityD1();
    const anonymous = await fetchSecurityRoute(path, {
      d1: anonymousD1,
      headers: { accept: "text/html" },
    });
    assert.match(String(anonymous.status), /^30[2378]$/, path);
    const location = new URL(anonymous.headers.get("location"), "https://mawatch.test");
    assert.equal(location.pathname, "/admin/login", path);
    assert.equal(location.searchParams.get("return_to"), path);
    assert.deepEqual(
      nonChromeD1Calls(anonymousD1.calls),
      [],
      `${path} must deny anonymous visitors before loading administrative data`,
    );
  }
});

test("every protected admin page performs its own page-level authorization", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const root = new URL("../app/admin/(protected)/", import.meta.url);
  const pages = (await readdir(root, { recursive: true }))
    .filter((entry) => /(?:^|\/)page\.tsx$/.test(entry));
  assert.ok(pages.length >= 10);
  for (const page of pages) {
    const source = await readFile(new URL(page, root), "utf8");
    assert.match(source, /await require(?:Admin|SuperUser)\(/, `${page} must call requireAdmin or requireSuperUser`);
  }
});

test("the server-rendered footer reflects the published site contact content", async () => {
  const d1 = securityD1({
    contentEntries: [{
      key: "site.contact",
      draft_value: "{}",
      published_value: JSON.stringify({
        body: "Published footer copy rendered on the server.",
        email: "published-contact@mawatch.test",
        emailLabel: "Write to the published desk",
        socialLinks: [{ label: "Published LinkedIn", href: "https://www.linkedin.com/company/published" }],
      }),
      published_at: Date.now(),
    }],
  });
  const response = await fetchSecurityRoute("/privacy", {
    d1,
    headers: { accept: "text/html" },
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Published footer copy rendered on the server\./);
  assert.match(html, /href="mailto:published-contact@mawatch\.test"/);
  assert.match(html, /Write to the published desk/);
  assert.match(html, /Published LinkedIn/);
  assert.match(html, /class="site-footer__linkedin"[^>]+href="https:\/\/www\.linkedin\.com\/company\/published"/);
  for (const path of ["/terms", "/accessibility"]) {
    const page = await fetchSecurityRoute(path, { d1, headers: { accept: "text/html" } });
    assert.equal(page.status, 200);
    const main = (await page.text()).match(/<main\b[^>]*>(.*?)<\/main>/s)?.[1] ?? "";
    assert.match(main, /href="mailto:published-contact@mawatch\.test">published-contact@mawatch\.test<\/a>/, path);
  }
  assert.doesNotMatch(html, /<a[^>]*href="\/apply"[^>]*>(?:(?!<\/a>).)*role="status"/s);
});

test("saved content previews require an active administrator and render the draft through the public page component", async () => {
  const anonymousD1 = securityD1();
  const anonymous = await fetchSecurityRoute("/preview/content/homepage", {
    d1: anonymousD1,
    headers: { accept: "text/html" },
  });
  assert.match(String(anonymous.status), /^30[2378]$/);
  assert.equal(
    new URL(anonymous.headers.get("location"), "https://mawatch.test").pathname,
    "/admin/login",
  );
  assert.deepEqual(nonChromeD1Calls(anonymousD1.calls), []);

  const admin = adminRow();
  const d1 = securityD1({
    admins: [admin],
    contentEntries: [{
      key: "homepage.hero",
      draft_value: JSON.stringify({
        title: "Authenticated saved-draft headline",
        body: "This text exists only in the saved draft.",
        ctaLabel: "Preview research",
        ctaHref: "/reports/strategic",
      }),
    }],
  });
  const preview = await fetchSecurityRoute("/preview/content/homepage", {
    d1,
    identity: admin,
    headers: { accept: "text/html" },
  });
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get("cache-control") ?? "", /no-store/i);
  const html = await preview.text();
  assert.match(html, /Private saved-draft preview/i);
  assert.match(html, /Authenticated saved-draft headline/);
  assert.match(html, /This text exists only in the saved draft/);
  assert.match(html, /name="robots" content="noindex, nofollow, nocache"/i);
});

test("private applicant CV routes require membership and release only clean, correctly scoped objects", async () => {
  const cvKey = `private/applicants/${TEST_APPLICANT_ID}/candidate.pdf`;
  const cleanObject = storedObject("%PDF-1.7 clean applicant CV");
  const r2 = securityR2({ [cvKey]: cleanObject });
  const anonymousD1 = securityD1();
  const anonymous = await fetchSecurityRoute(`/api/files/applicants/${TEST_APPLICANT_ID}/cv`, {
    d1: anonymousD1,
    r2,
  });
  assert.equal(anonymous.status, 401);
  assert.deepEqual(r2.gets, []);
  assert.deepEqual(r2.heads, []);

  const admin = adminRow();
  const invalidReferenceD1 = securityD1({
    admins: [admin],
    applicants: [{
      id: TEST_APPLICANT_ID,
      cv_key: "private/applicants/someone-else/candidate.pdf",
      cv_filename: "candidate.pdf",
      deletion_requested_at: null,
    }],
  });
  const invalidReference = await fetchSecurityRoute(
    `/api/files/applicants/${TEST_APPLICANT_ID}/cv`,
    { d1: invalidReferenceD1, r2, identity: admin },
  );
  assert.equal(invalidReference.status, 404);
  assert.deepEqual(r2.gets, []);
  assert.deepEqual(r2.heads, []);

  const quarantinedD1 = securityD1({
    admins: [admin],
    applicants: [{
      id: TEST_APPLICANT_ID,
      cv_key: cvKey,
      cv_filename: "candidate.pdf",
      deletion_requested_at: null,
    }],
    jobs: [{ applicationId: TEST_APPLICANT_ID, status: "running", error: null }],
  });
  const quarantined = await fetchSecurityRoute(`/api/files/applicants/${TEST_APPLICANT_ID}/cv`, {
    d1: quarantinedD1,
    r2,
    identity: admin,
  });
  assert.equal(quarantined.status, 423);
  assert.deepEqual(r2.gets, [], "quarantined bytes must never be read from R2");

  const cleanD1 = securityD1({
    admins: [admin],
    applicants: [{
      id: TEST_APPLICANT_ID,
      cv_key: cvKey,
      cv_filename: "../../candidate<script>.pdf",
      deletion_requested_at: null,
    }],
    jobs: [{ applicationId: TEST_APPLICANT_ID, status: "succeeded", error: null }],
  });
  const clean = await fetchSecurityRoute(`/api/files/applicants/${TEST_APPLICANT_ID}/cv`, {
    d1: cleanD1,
    r2,
    identity: admin,
  });
  assert.equal(clean.status, 200);
  assert.equal(clean.headers.get("cache-control"), "private, no-store, max-age=0");
  assert.equal(clean.headers.get("content-type"), "application/pdf");
  assert.match(clean.headers.get("content-disposition") ?? "", /^attachment; filename="[^/<>]+"$/);
  assert.equal(clean.headers.get("content-security-policy"), "default-src 'none'; sandbox");
  assert.equal(clean.headers.get("cross-origin-resource-policy"), "same-origin");
  assert.equal(await clean.text(), "%PDF-1.7 clean applicant CV");
});

test("expired applicants are synchronously hidden from every administrative surface", async () => {
  const admin = adminRow();
  const cvKey = `private/applicants/${TEST_APPLICANT_ID}/expired.pdf`;
  const expiredApplicant = {
    id: TEST_APPLICANT_ID,
    name: "Expired Applicant",
    university: "Old University",
    email: "expired@example.test",
    division: "law",
    status: "new",
    cv_key: cvKey,
    cv_filename: "expired.pdf",
    cv_size: 100,
    privacy_acknowledged_at: Date.now() - 1_000_000,
    privacy_policy_version: "2026-12-17",
    submitted_at: Date.now() - 181 * 24 * 60 * 60 * 1000,
    retention_expires_at: null,
    deletion_requested_at: null,
    updated_at: Date.now() - 1_000_000,
  };
  const d1 = securityD1({ admins: [admin], applicants: [expiredApplicant] });
  const r2 = securityR2({ [cvKey]: storedObject("%PDF-1.7 expired private CV") });

  const list = await fetchSecurityRoute("/admin/applicants", {
    d1,
    identity: admin,
    headers: { accept: "text/html" },
  });
  assert.equal(list.status, 200);
  const listHtml = await list.text();
  assert.doesNotMatch(listHtml, /Expired Applicant|expired@example\.test/);

  const detail = await fetchSecurityRoute(`/admin/applicants/${TEST_APPLICANT_ID}`, {
    d1,
    identity: admin,
    headers: { accept: "text/html" },
  });
  assert.equal(detail.status, 404);

  const exported = await fetchSecurityRoute("/api/admin/applicants/export", {
    d1,
    identity: admin,
  });
  assert.equal(exported.status, 200);
  assert.doesNotMatch(await exported.text(), /Expired Applicant|expired@example\.test/);

  const cv = await fetchSecurityRoute(`/api/files/applicants/${TEST_APPLICANT_ID}/cv`, {
    d1,
    r2,
    identity: admin,
  });
  assert.equal(cv.status, 404);
  assert.deepEqual(r2.heads, []);
  assert.deepEqual(r2.gets, []);

  const mutationHeaders = {
    "content-type": "application/json",
    origin: "https://mawatch.test",
    "sec-fetch-site": "same-origin",
  };
  const note = await fetchSecurityRoute(`/api/admin/applicants/${TEST_APPLICANT_ID}/notes`, {
    d1,
    identity: admin,
    method: "POST",
    headers: mutationHeaders,
    body: JSON.stringify({ body: "Should not persist" }),
  });
  assert.equal(note.status, 404);

  const status = await fetchSecurityRoute(`/api/admin/applicants/${TEST_APPLICANT_ID}/status`, {
    d1,
    identity: admin,
    method: "PATCH",
    headers: mutationHeaders,
    body: JSON.stringify({ status: "reviewing" }),
  });
  assert.equal(status.status, 404);
  assert.equal(
    d1.calls.some((call) => call.sql.includes("INSERT INTO applicant_notes")),
    false,
  );
  assert.equal(
    d1.calls.some((call) => call.sql.includes("UPDATE applicants SET status = ?")),
    false,
  );
});

test("application intake closes when the persisted maintenance heartbeat is stale", async () => {
  const settings = {
    open: 1,
    introduction: "Apply now",
    closed_message: "Closed",
    notification_recipients: JSON.stringify(["applications@mawatch.test"]),
    privacy_policy_version: "2026-12-17",
    retention_days: 180,
  };
  const runtime = {
    NEXT_PUBLIC_SITE_URL: "https://mawatch.test",
    APPLICATION_INTAKE_ENABLED: "true",
    MAINTENANCE_SCHEDULER_ENABLED: "true",
    APPROVED_APPLICANT_RETENTION_DAYS: "180",
    APPROVED_APPLICATION_PRIVACY_VERSION: "2026-12-17",
    EMAIL_WEBHOOK_URL: "https://email.mawatch.test/send",
    EMAIL_WEBHOOK_TOKEN: "email-secret",
    MALWARE_SCAN_WEBHOOK_URL: "https://scanner.mawatch.test/scan",
    MALWARE_SCAN_WEBHOOK_TOKEN: "scanner-secret",
  };
  const d1 = securityD1({
    applicationSettings: settings,
    maintenanceLastCompletedAt: Date.now() - 21 * 60 * 1000,
  });
  const status = await fetchSecurityRoute("/api/applications/status", {
    d1,
    runtime,
  });
  assert.equal(status.status, 200);
  assert.equal((await status.json()).open, false);

  const submission = await fetchSecurityRoute("/api/applications", {
    d1,
    method: "POST",
    runtime,
    headers: {
      origin: "https://mawatch.test",
      "sec-fetch-site": "same-origin",
    },
    body: new FormData(),
  });
  assert.equal(submission.status, 503);
  assert.equal(
    d1.calls.some((call) => call.sql.includes("INSERT INTO applicants")),
    false,
  );
});

test("maintenance handles legacy expiry and an invalid oldest CV key without starving later deletion", async () => {
  const submittedAt = Date.now() - 181 * 24 * 60 * 60 * 1000;
  const invalidId = "application_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const validId = "application_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const applicants = [
    {
      id: invalidId,
      cv_key: "private/applicants/someone-else/unsafe.pdf",
      submitted_at: submittedAt,
      retention_expires_at: null,
      deletion_requested_at: null,
    },
    {
      id: validId,
      cv_key: `private/applicants/${validId}/cv.pdf`,
      submitted_at: submittedAt + 1,
      retention_expires_at: null,
      deletion_requested_at: null,
    },
  ];
  const d1 = securityD1({ applicants });
  const r2 = securityR2();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 204 });
  try {
    const response = await fetchSecurityRoute("/api/maintenance", {
      d1,
      r2,
      method: "POST",
      headers: { authorization: "Bearer maintenance-secret" },
      runtime: {
        MAINTENANCE_TOKEN: "maintenance-secret",
        MAINTENANCE_HEARTBEAT_URL: "https://heartbeat.example/check-in",
        MAINTENANCE_ALERT_WEBHOOK_URL: "https://alerts.example/maintenance",
        MAINTENANCE_ALERT_WEBHOOK_TOKEN: "alert-secret",
      },
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.summary.retentionQueued, 1);
    assert.equal(result.summary.failed, 1);
    assert.ok(applicants.every((applicant) => applicant.deletion_requested_at != null));
    assert.equal(
      d1.calls.some((call) =>
        call.sql.includes("'applicant_delete', 'failed'") &&
        call.bindings.some((binding) => String(binding).includes(invalidId)),
      ),
      true,
    );
    assert.equal(
      d1.calls.some((call) =>
        call.sql.includes("'applicant_delete', 'queued'") &&
        call.bindings.some((binding) => String(binding).includes(validId)),
      ),
      true,
    );
    assert.deepEqual(r2.deletes, [], "an unsafe object reference must never be deleted");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("successful applicant deletion removes audit and job linkage", async () => {
  const applicantId = "application_cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const key = `private/applicants/${applicantId}/cv.pdf`;
  const jobId = `job_delete_${applicantId}`;
  const applicant = {
    id: applicantId,
    cv_key: key,
    submitted_at: Date.now() - 181 * 24 * 60 * 60 * 1000,
    retention_expires_at: Date.now() - 60_000,
    deletion_requested_at: Date.now() - 30_000,
    deletion_requested_by: null,
  };
  const d1 = securityD1({
    applicants: [applicant],
    queuedJobs: [{
      id: jobId,
      type: "applicant_delete",
      payload: JSON.stringify({
        applicationId: applicantId,
        key,
        reason: "retention_expired",
      }),
      attempts: 0,
    }],
  });
  const r2 = securityR2({ [key]: storedObject("%PDF-1.7 expired") });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 204 });
  try {
    const response = await fetchSecurityRoute("/api/maintenance", {
      d1,
      r2,
      method: "POST",
      headers: { authorization: "Bearer maintenance-secret" },
      runtime: {
        MAINTENANCE_TOKEN: "maintenance-secret",
        MAINTENANCE_HEARTBEAT_URL: "https://heartbeat.example/check-in",
      },
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.summary.succeeded, 1);
    assert.deepEqual(r2.deletes, [key]);
    assert.equal(
      d1.calls.some((call) =>
        call.sql.includes("DELETE FROM audit_log") &&
        call.sql.includes("entity_type = 'applicant'") &&
        call.bindings.includes(applicantId),
      ),
      true,
    );
    assert.equal(
      d1.calls.some((call) =>
        call.sql.includes("DELETE FROM background_jobs") &&
        call.sql.includes("WHERE id = ? AND status = 'running'") &&
        call.bindings.includes(jobId),
      ),
      true,
    );
    assert.equal(
      d1.calls.some((call) =>
        call.sql.includes("'applicant.deleted'") ||
        call.sql.includes("SET status = 'succeeded'") && call.bindings.includes(jobId),
      ),
      false,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("publication file routes keep sources private and expose only clean published derivatives", async () => {
  const admin = adminRow();
  const sourceKey = "private/publication-sources/report.pdf";
  const cleanSource = storedObject("%PDF-1.7 clean report");
  const quarantinedSource = storedObject("%PDF-1.7 quarantined report", { scanStatus: "pending" });
  const publication = {
    id: "publication-draft",
    slug: "draft-report",
    title: "Draft / Report",
    status: "draft",
    source_pdf_key: sourceKey,
  };
  const draftD1 = securityD1({ admins: [admin], publications: [publication] });
  const cleanR2 = securityR2({ [sourceKey]: cleanSource });

  const anonymousSource = await fetchSecurityRoute(
    `/api/files/publications/${publication.id}/source`,
    { d1: draftD1, r2: cleanR2 },
  );
  assert.equal(anonymousSource.status, 401);
  assert.deepEqual(cleanR2.gets, []);

  const authenticatedSource = await fetchSecurityRoute(
    `/api/files/publications/${publication.id}/source`,
    { d1: draftD1, r2: cleanR2, identity: admin },
  );
  assert.equal(authenticatedSource.status, 200);
  assert.equal(authenticatedSource.headers.get("cache-control"), "private, no-store, max-age=0");
  assert.equal(
    authenticatedSource.headers.get("content-security-policy"),
    "base-uri 'none'; object-src 'none'; frame-ancestors 'self'; form-action 'none'; upgrade-insecure-requests",
  );

  const quarantineR2 = securityR2({ [sourceKey]: quarantinedSource });
  const quarantined = await fetchSecurityRoute(
    `/api/files/publications/${publication.id}/source`,
    { d1: draftD1, r2: quarantineR2, identity: admin },
  );
  assert.equal(quarantined.status, 423);

  const unpublishedPdf = await fetchSecurityRoute("/api/publications/draft-report/pdf", {
    d1: draftD1,
    r2: cleanR2,
  });
  assert.equal(unpublishedPdf.status, 404);

  const published = { ...publication, id: "publication-published", slug: "published-report", status: "published" };
  const publishedD1 = securityD1({ publications: [published] });
  const dirtyPublicPdf = await fetchSecurityRoute("/api/publications/published-report/pdf", {
    d1: publishedD1,
    r2: quarantineR2,
  });
  assert.equal(dirtyPublicPdf.status, 404);

  const cleanPublicPdf = await fetchSecurityRoute("/api/publications/published-report/pdf?download=1", {
    d1: publishedD1,
    r2: cleanR2,
  });
  assert.equal(cleanPublicPdf.status, 200);
  assert.equal(cleanPublicPdf.headers.get("content-type"), "application/pdf");
  assert.match(cleanPublicPdf.headers.get("content-disposition") ?? "", /^attachment;/);
  assert.match(cleanPublicPdf.headers.get("cache-control") ?? "", /^public,/);
  assert.equal(cleanPublicPdf.headers.get("x-content-type-options"), "nosniff");
});

test("Admin image uploads derive dimensions from bytes for article, cover and Info assets", async () => {
  const admin = adminRow();
  const publication = {
    id: "publication_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    slug: "upload-target", edit_version: 0,
    status: "draft",
    cover_image_key: null,
  };
  const d1 = securityD1({ admins: [admin], publications: [publication] });
  const r2 = securityR2();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const upload = async (path, field, includeAlt = false) => {
    const form = new FormData();
    if (field === "cover") form.set("expectedVersion", "0");
    form.set(field, new File([png], "managed.png", { type: "image/png" }));
    form.set("width", "8192");
    form.set("height", "8192");
    if (includeAlt) form.set("alt", "Students reviewing a transaction report");
    const response = await fetchSecurityRoute(path, {
      d1,
      r2,
      identity: admin,
      method: "POST",
      headers: { origin: "https://mawatch.test" },
      body: form,
    });
    const result = await response.json();
    assert.equal(response.status, 201, result.error);
    const dimensions = result.cover ?? result;
    assert.equal(dimensions.width, 1, JSON.stringify(result));
    assert.equal(dimensions.height, 1, JSON.stringify(result));
    return result;
  };

  await upload(`/api/admin/publications/${publication.id}/images`, "image");
  await upload(`/api/admin/publications/${publication.id}/cover`, "cover", true);
  await upload("/api/admin/content/info/assets", "image", true);
  assert.equal(r2.puts.length, 3);
  assert.match(r2.puts[0].key, new RegExp(`^private/publication-assets/${publication.id}/`));
  assert.match(r2.puts[1].key, new RegExp(`^private/publication-covers/${publication.id}/`));
  assert.match(r2.puts[2].key, /^private\/site-assets\/info\//);
  for (const put of r2.puts) {
    assert.equal(put.options.httpMetadata.contentType, "image/png");
    assert.equal(put.options.customMetadata.width, "1");
    assert.equal(put.options.customMetadata.height, "1");
  }
});

test("unpublished publication assets are indistinguishable from missing files to anonymous users", async () => {
  const admin = adminRow();
  const draft = {
    id: "publication-assets-draft",
    slug: "asset-preview",
    title: "Asset preview",
    status: "draft",
    source_pdf_key: null,
  };
  const assetKey = `private/publication-assets/${draft.id}/${TEST_ASSET_ID}`;
  const image = storedObject("PNG", { contentType: "image/png" });
  const r2 = securityR2({ [assetKey]: image });
  const d1 = securityD1({ admins: [admin], publications: [draft] });

  const invalidAsset = await fetchSecurityRoute(
    `/api/publications/${draft.slug}/images/not-an-id.svg`,
    { d1, r2 },
  );
  assert.equal(invalidAsset.status, 404);
  assert.deepEqual(r2.gets, []);

  const anonymous = await fetchSecurityRoute(
    `/api/publications/${draft.slug}/images/${TEST_ASSET_ID}`,
    { d1, r2 },
  );
  assert.equal(anonymous.status, 404);
  assert.deepEqual(r2.gets, [], "anonymous draft access must not reveal whether an R2 object exists");

  const authenticated = await fetchSecurityRoute(
    `/api/publications/${draft.slug}/images/${TEST_ASSET_ID}`,
    { d1, r2, identity: admin },
  );
  assert.equal(authenticated.status, 200);
  assert.equal(authenticated.headers.get("cache-control"), "private, no-store, max-age=0");
  assert.equal(authenticated.headers.get("cross-origin-resource-policy"), "same-origin");

  const published = {
    ...draft,
    status: "published",
    web_body: JSON.stringify([{
      type: "image",
      src: `/api/publications/${draft.id}/images/${TEST_ASSET_ID}`,
    }]),
  };
  const publishedD1 = securityD1({ publications: [published] });
  const publicAsset = await fetchSecurityRoute(
    `/api/publications/${draft.slug}/images/${TEST_ASSET_ID}`,
    { d1: publishedD1, r2 },
  );
  assert.equal(publicAsset.status, 200);
  assert.match(publicAsset.headers.get("cache-control") ?? "", /^public,/);
  assert.equal(publicAsset.headers.get("content-type"), "image/png");
});

test("card previews follow the published cover reference and never replace originals", async () => {
  const previews = JSON.parse(await (await import("node:fs/promises")).readFile("lib/cover-previews.json", "utf8"));
  const assetId = Object.keys(previews)[0];
  const publication = {
    id: "publication_77777777-7777-4777-8777-777777777777",
    slug: "covered-report", status: "published",
    cover_image_key: JSON.stringify({
      schema: "publication-cover-v1", assetId, alt: "Artwork for an illustrated report",
      width: 1086, height: 1448, contentType: "image/webp",
    }),
  };
  const path = `/api/publications/${publication.slug}/cover/${assetId}`;
  const r2 = securityR2({
    [`private/publication-covers/${publication.id}/${assetId}`]: storedObject("original", { contentType: "image/webp" }),
  });
  const d1 = securityD1({ publications: [publication] });
  const preview = await fetchSecurityRoute(path + "?size=card", { d1, r2 });
  assert.equal(preview.status, 200);
  assert.equal(Buffer.from(await preview.arrayBuffer()).toString("base64"), previews[assetId]);
  assert.equal(await (await fetchSecurityRoute(path, { d1, r2 })).text(), "original");
  for (const change of [{ status: "draft" }, { cover_image_key: null }]) {
    const hidden = securityD1({ publications: [{ ...publication, ...change }] });
    assert.equal((await fetchSecurityRoute(path + "?size=card", { d1: hidden, r2 })).status, 404);
  }
});

test("stored card previews require the current cover and fall back to the original", async () => {
  const previews = JSON.parse(await (await import("node:fs/promises")).readFile("lib/cover-previews.json", "utf8"));
  const bytes = Buffer.from(Object.values(previews)[0], "base64");
  const assetId = "77777777-7777-4777-8777-777777777777.jpg";
  const reference = { schema: "publication-cover-v1", assetId, alt: "Report artwork", width: 1086,
    height: 1448, contentType: "image/jpeg" };
  const publication = { id: "publication_77777777-7777-4777-8777-777777777777",
    slug: "stored-card", status: "published", cover_image_key: JSON.stringify(reference) };
  const owner = adminRow({ id: TEST_SUPER_USER_ID, role: "super_user", email: "owner@mawatch.test" });
  const admin = adminRow();
  const d1 = securityD1({ admins: [owner, admin], publications: [publication] });
  const prefix = `private/publication-covers/${publication.id}/`;
  const r2 = securityR2({ [prefix + assetId]: storedObject("original", { contentType: "image/jpeg" }) });
  const action = `/api/admin/publications/${publication.id}/cover`;
  const path = `/api/publications/${publication.slug}/cover/${assetId}`;
  const cardPath = path + "?size=card";
  async function attach(identity, asset, data = bytes) {
    const body = new FormData();
    body.set("assetId", asset);
    body.set("card", new File([data], "preview.webp", { type: "image/webp" }));
    return fetchSecurityRoute(action, { d1, r2, identity, method: "PATCH", body,
      headers: { origin: "https://mawatch.test" } });
  }
  assert.equal((await attach(admin, assetId)).status, 403);
  assert.equal((await attach(owner, "previous.jpg")).status, 409);
  assert.equal((await attach(owner, assetId, "invalid")).status, 422);
  assert.equal(r2.puts.length, 0);
  assert.equal((await attach(owner, assetId)).status, 200);
  const update = d1.calls.find(call => call.sql.includes("UPDATE publications SET cover_image_key = ?"));
  assert.ok(update.sql.includes("status = 'published' AND cover_image_key = ?"));
  assert.equal(update.bindings[2], publication.cover_image_key);
  publication.cover_image_key = update.bindings[0];
  const { cardId } = JSON.parse(publication.cover_image_key);
  assert.equal(r2.puts[0].key, prefix + cardId);
  assert.equal((await attach(owner, assetId)).status, 409);
  const card = await fetchSecurityRoute(cardPath, { d1, r2 });
  assert.equal(card.headers.get("content-type"), "image/webp");
  assert.deepEqual(Buffer.from(await card.arrayBuffer()), bytes);
  assert.equal(await (await fetchSecurityRoute(path, { d1, r2 })).text(), "original");
  assert.equal((await fetchSecurityRoute(path.replace(assetId, cardId), { d1, r2 })).status, 404);
  publication.status = "archived";
  assert.equal((await fetchSecurityRoute(cardPath, { d1, r2 })).status, 404);
  publication.status = "published";
  await r2.binding.delete(prefix + cardId);
  assert.equal(await (await fetchSecurityRoute(cardPath, { d1, r2 })).text(), "original");
  const liveDelete = await fetchSecurityRoute(action, { d1, r2, identity: admin, method: "DELETE",
    headers: { origin: "https://mawatch.test" } });
  assert.equal(liveDelete.status, 409);
  assert.ok(!r2.deletes.includes(prefix + assetId));
  publication.status = "draft";
  publication.edit_version = 4;
  const remove = (expectedVersion) => fetchSecurityRoute(action, { d1, r2, identity: admin, method: "DELETE",
    body: JSON.stringify({ expectedVersion }),
    headers: { origin: "https://mawatch.test", "content-type": "application/json" } });
  assert.equal((await remove()).status, 409);
  assert.equal((await remove(3)).status, 409);
  assert.ok(!r2.deletes.includes(prefix + assetId));
  const removed = await remove(4);
  assert.equal(removed.status, 200);
  assert.deepEqual(r2.deletes.slice(-2), [prefix + assetId, prefix + cardId]);
});

test("managed covers and Info images expose only exact published references", async () => {
  const admin = adminRow();
  const coverId = "55555555-5555-4555-8555-555555555555.png";
  const infoId = "66666666-6666-4666-8666-666666666666.png";
  const publication = {
    id: "publication_77777777-7777-4777-8777-777777777777",
    slug: "covered-report",
    status: "published",
    cover_image_key: JSON.stringify({
      schema: "publication-cover-v1",
      assetId: coverId,
      alt: "A blue covered report",
      width: 1200,
      height: 1600,
      contentType: "image/png",
    }),
  };
  const coverPath = `/api/publications/${publication.slug}/cover/${coverId}`;
  const infoPath = `/api/content/info/assets/${infoId}`;
  const infoPublished = JSON.stringify({
    blocks: [{ type: "image", src: infoPath, alt: "Students discussing research", width: 1200, height: 800 }],
  });
  const d1 = securityD1({
    admins: [admin],
    publications: [publication],
    contentEntries: [{
      key: "info.page",
      draft_value: infoPublished,
      published_value: infoPublished,
      published_at: Date.now(),
    }],
  });
  const r2 = securityR2({
    [`private/publication-covers/${publication.id}/${coverId}`]: storedObject("PNG cover", { contentType: "image/png" }),
    [`private/site-assets/info/${infoId}`]: storedObject("PNG Info", { contentType: "image/png" }),
  });
  const cover = await fetchSecurityRoute(coverPath, { d1, r2 });
  assert.equal(cover.status, 200);
  assert.match(cover.headers.get("cache-control") ?? "", /max-age=300/);
  assert.equal((await fetchSecurityRoute(infoPath, { d1, r2 })).status, 200);
  assert.equal(
    (await fetchSecurityRoute(`/api/publications/${publication.slug}/cover/${TEST_ASSET_ID}`, { d1, r2 })).status,
    404,
  );

  const draftD1 = securityD1({
    admins: [admin],
    publications: [{ ...publication, status: "draft" }],
    contentEntries: [{
      key: "info.page",
      draft_value: infoPublished,
      published_value: "{}",
      published_at: null,
    }],
  });
  assert.equal((await fetchSecurityRoute(coverPath, { d1: draftD1, r2 })).status, 404);
  assert.equal((await fetchSecurityRoute(coverPath, { d1: draftD1, r2, identity: admin })).status, 200);
  assert.equal((await fetchSecurityRoute(infoPath, { d1: draftD1, r2 })).status, 404);
  assert.equal((await fetchSecurityRoute(infoPath, { d1: draftD1, r2, identity: admin })).status, 200);
});

test("the image optimizer resolves only public managed routes and keeps derivatives revocable", async () => {
  const coverId = "88888888-8888-4888-8888-888888888888.png";
  const publication = {
    id: "publication_99999999-9999-4999-8999-999999999999",
    slug: "optimizer-report",
    status: "published",
    cover_image_key: JSON.stringify({
      schema: "publication-cover-v1",
      assetId: coverId,
      alt: "Optimized report cover",
      width: 1200,
      height: 1600,
      contentType: "image/png",
    }),
  };
  const sourcePath = `/api/publications/${publication.slug}/cover/${coverId}`;
  const d1 = securityD1({ publications: [publication] });
  const r2 = securityR2({
    [`private/publication-covers/${publication.id}/${coverId}`]: storedObject("PNG source", { contentType: "image/png" }),
  });
  let staticFetches = 0;
  const runtime = {
    ASSETS: { fetch: async () => { staticFetches += 1; return new Response("Not found", { status: 404 }); } },
    IMAGES: {
      input(stream) {
        return {
          transform() {
            return {
              output: async () => ({
                response: () => new Response(stream, { headers: { "content-type": "image/webp" } }),
              }),
            };
          },
        };
      },
    },
  };
  const optimizerPath = `/_vinext/image?url=${encodeURIComponent(sourcePath)}&w=640&q=75`;
  const optimized = await fetchSecurityRoute(optimizerPath, {
    d1,
    r2,
    runtime,
    headers: { accept: "image/webp,image/*" },
  });
  assert.equal(optimized.status, 200);
  assert.equal(optimized.headers.get("content-type"), "image/webp");
  assert.equal(optimized.headers.get("cache-control"), "public, max-age=300, s-maxage=300, must-revalidate");
  const member = {
    id: "team_founding_example-member", name: "Example Member", role: "Director", group_name: "Founders",
    active: 1, consent_at: 1, updated_at: 1, photo_key: null, university_latitude: null, university_longitude: null,
  };
  const admin = adminRow();
  const teamD1 = securityD1({ teamMembers: [member], admins: [admin] });
  const form = new FormData();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  form.set("photo", new File([png], "portrait.png", { type: "image/png" }));
  form.set("photoAlt", "Test portrait");
  const upload = await fetchSecurityRoute(`/api/admin/team/${member.id}`, {
    d1: teamD1, r2, method: "PATCH", identity: admin, headers: { origin: "https://mawatch.test" }, body: form,
  });
  assert.equal(upload.status, 200, await upload.text());
  const update = teamD1.calls.find(call => call.sql.includes("UPDATE team_members SET name"));
  member.photo_key = update.bindings[3];
  assert.ok(member.photo_key.startsWith(`/api/team/images/${member.id}/`));
  const portrait = `/_vinext/image?url=${encodeURIComponent(member.photo_key)}&w=640&q=75`;
  const options = { d1: teamD1, r2, runtime, headers: { accept: "image/webp,image/*" } };
  assert.equal((await fetchSecurityRoute(portrait, options)).status, 200);
  member.consent_at = null;
  assert.equal((await fetchSecurityRoute(portrait, { ...options, identity: admin })).status, 404);
  assert.equal(staticFetches, 0, "managed API images must be sourced through their reference-gated route");

  const unpublished = securityD1({ publications: [{ ...publication, status: "draft" }] });
  const revoked = await fetchSecurityRoute(optimizerPath, {
    d1: unpublished,
    r2,
    runtime,
    headers: { accept: "image/webp,image/*" },
  });
  assert.equal(revoked.status, 404);
});

test("managed team photographs are member-scoped and unpublished images require an Admin or their owner", async () => {
  const admin = adminRow();
  const memberId = "team_33333333-3333-4333-8333-333333333333";
  const assetId = "44444444-4444-4444-8444-444444444444.png";
  const photoPath = `/api/team/images/${memberId}/${assetId}`;
  const assetKey = `private/team-assets/${memberId}/${assetId}`;
  const image = storedObject("PNG team portrait", { contentType: "image/png" });

  const publicR2 = securityR2({ [assetKey]: image });
  const activeD1 = securityD1({
    teamMembers: [{ id: memberId, photo_key: photoPath, active: 1, consent_at: 1 }],
  });
  const publicPhoto = await fetchSecurityRoute(photoPath, {
    d1: activeD1,
    r2: publicR2,
  });
  assert.equal(publicPhoto.status, 200);
  assert.equal(publicPhoto.headers.get("content-type"), "image/png");
  assert.match(publicPhoto.headers.get("cache-control") ?? "", /^public,/);
  assert.equal(publicPhoto.headers.get("x-content-type-options"), "nosniff");
  assert.equal(
    publicPhoto.headers.get("cross-origin-resource-policy"),
    "same-origin",
  );

  const privateR2 = securityR2({ [assetKey]: image });
  const inactiveD1 = securityD1({
    admins: [admin],
    teamMembers: [{ id: memberId, photo_key: photoPath, active: 0, consent_at: 1 }],
  });
  const anonymous = await fetchSecurityRoute(photoPath, {
    d1: inactiveD1,
    r2: privateR2,
  });
  assert.equal(anonymous.status, 404);
  assert.deepEqual(privateR2.gets, []);

  const authenticated = await fetchSecurityRoute(photoPath, {
    d1: inactiveD1,
    r2: privateR2,
    identity: admin,
  });
  assert.equal(authenticated.status, 200);
  assert.equal(
    authenticated.headers.get("cache-control"),
    "private, no-store, max-age=0",
  );

  // Until the person consents, an active profile's photograph is private to
  // administrators and to the member who owns the profile.
  const owner = adminRow({ id: "user_member_owner", email: "owner@mawatch.test", role: "member" });
  const stranger = adminRow({ id: "user_member_other", email: "other@mawatch.test", role: "member" });
  const unconsentedR2 = securityR2({ [assetKey]: image });
  const unconsentedD1 = securityD1({
    admins: [owner, stranger],
    teamMembers: [{ id: memberId, photo_key: photoPath, active: 1, consent_at: null, account_id: owner.id }],
  });
  assert.equal((await fetchSecurityRoute(photoPath, { d1: unconsentedD1, r2: unconsentedR2 })).status, 404);
  assert.equal(
    (await fetchSecurityRoute(photoPath, { d1: unconsentedD1, r2: unconsentedR2, identity: stranger })).status,
    404,
  );
  assert.deepEqual(unconsentedR2.gets, []);
  const ownPhoto = await fetchSecurityRoute(photoPath, { d1: unconsentedD1, r2: unconsentedR2, identity: owner });
  assert.equal(ownPhoto.status, 200);
  assert.equal(ownPhoto.headers.get("cache-control"), "private, no-store, max-age=0");

  const wrongAsset = await fetchSecurityRoute(
    `/api/team/images/${memberId}/55555555-5555-4555-8555-555555555555.png`,
    { d1: activeD1, r2: publicR2 },
  );
  assert.equal(wrongAsset.status, 404);
});

test("a member sign-in has no administrative access and can only reach its own profile", async () => {
  const member = adminRow({ id: "user_member_only", email: "member@mawatch.test", role: "member" });
  const d1 = () => securityD1({ admins: [member] });
  for (const path of ["/api/admin/users", "/api/admin/applicants/export", "/api/admin/publications"]) {
    const denied = await fetchSecurityRoute(path, { d1: d1(), identity: member });
    assert.equal(denied.status, 401, path);
  }
  const promote = await fetchSecurityRoute("/api/admin/team/team_x/lifecycle", {
    d1: d1(),
    identity: member,
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://mawatch.test" },
    body: JSON.stringify({ action: "record_consent", confirmed: "true" }),
  });
  assert.equal(promote.status, 401);

  // The administration pages send a member to their own profile instead.
  const adminPage = await fetchSecurityRoute("/admin/applicants", { d1: d1(), identity: member });
  assert.ok([302, 303, 307].includes(adminPage.status));
  assert.match(adminPage.headers.get("location") ?? "", /\/account$/);

  // With no profile linked to the account there is nothing to edit.
  const noProfile = await fetchSecurityRoute("/api/account/profile", {
    d1: d1(),
    identity: member,
    method: "PATCH",
    headers: { "content-type": "application/json", origin: "https://mawatch.test" },
    body: JSON.stringify({ biography: "Hello" }),
  });
  assert.equal(noProfile.status, 404);
  const anonymous = await fetchSecurityRoute("/api/account/profile", {
    d1: d1(),
    method: "PATCH",
    headers: { "content-type": "application/json", origin: "https://mawatch.test" },
    body: JSON.stringify({ biography: "Hello" }),
  });
  assert.equal(anonymous.status, 401);
});

test("identity headers are ignored outside the configured trusted hosts", async () => {
  const superUser = adminRow({
    id: TEST_SUPER_USER_ID,
    email: "super@mawatch.test",
    role: "super_user",
  });
  const untrusted = await fetchSecurityRoute("/api/admin/users", {
    d1: securityD1({ admins: [superUser] }),
    identity: superUser,
    headers: { host: "ma-watch.example.workers.dev" },
    runtime: { ADMIN_IDENTITY_HOSTS: "mawatch.test" },
  });
  assert.equal(untrusted.status, 401);

  const trusted = await fetchSecurityRoute("/api/admin/users", {
    d1: securityD1({ admins: [superUser] }),
    identity: superUser,
    headers: { host: "mawatch.test" },
    runtime: { ADMIN_IDENTITY_HOSTS: "mawatch.test" },
  });
  assert.equal(trusted.status, 200);

  const unconfigured = await fetchSecurityRoute("/api/admin/users", {
    d1: securityD1({ admins: [superUser] }),
    identity: superUser,
    headers: { host: "ma-watch.example.workers.dev" },
  });
  assert.equal(unconfigured.status, 200, "the guard is opt-in for local development");
});

test("a deployed environment fails closed without trusted sign-in hosts", async () => {
  const superUser = adminRow({ id: TEST_SUPER_USER_ID, email: "super@mawatch.test", role: "super_user" });
  const users = (host, runtime) => fetchSecurityRoute("/api/admin/users", {
    d1: securityD1({ admins: [superUser] }), identity: superUser, headers: { host }, runtime,
  });
  const health = async (runtime) => {
    const response = await fetchSecurityRoute("/api/health", { runtime });
    return { status: response.status, body: await response.json() };
  };
  const deployed = { NEXT_PUBLIC_SITE_URL: "https://mawatch.test" };

  // Correctly configured production stays trusted and healthy.
  const configured = { ...deployed, ADMIN_IDENTITY_HOSTS: "mawatch.test" };
  assert.equal((await users("mawatch.test", configured)).status, 200);
  const healthy = await health(configured);
  assert.equal(healthy.status, 200);
  assert.equal(healthy.body.checks.identityHosts, "ok");
  assert.equal(healthy.body.checks.productionServices, "not-enforced");

  // Forged headers on an unlisted host are anonymous.
  assert.equal((await users("ma-watch.example.workers.dev", configured)).status, 401);

  // Missing or malformed host lists sign everyone out and fail readiness.
  for (const hosts of [undefined, "", " , ", "*.mawatch.test", "https://mawatch.test", "mawatch.test:443", "mawatch.test/admin"]) {
    const runtime = { ...deployed, ADMIN_IDENTITY_HOSTS: hosts };
    assert.equal((await users("mawatch.test", runtime)).status, 401, String(hosts));
    assert.equal((await health(runtime)).status, 503, String(hosts));
  }
  // A malformed entry never matches, even beside a valid one; readiness still fails.
  const mixed = { ...deployed, ADMIN_IDENTITY_HOSTS: "mawatch.test, *.workers.dev" };
  assert.equal((await users("mawatch.test", mixed)).status, 200);
  assert.equal((await users("*.workers.dev", mixed)).status, 401);
  assert.equal((await health(mixed)).status, 503);

  // Enforcement alone also marks the environment as deployed.
  assert.equal((await users("mawatch.test", { REQUIRE_PRODUCTION_SERVICES: "true" })).status, 401);

  // Local development keeps the opt-in behaviour and a healthy check.
  const local = await health({ NEXT_PUBLIC_SITE_URL: "http://localhost:3000" });
  assert.equal(local.status, 200);
  assert.equal(local.body.checks.identityHosts, "not-required");
});

test("expired administrator invitations cannot be accepted", async () => {
  const invited = {
    ...adminRow({ id: "user_invited", email: "invitee@mawatch.test" }),
    external_user_id: null,
    status: "invited",
    invitation_expires_at: Date.now() - 1_000,
  };
  const response = await fetchSecurityRoute("/api/admin/users", {
    d1: securityD1({ admins: [invited] }),
    identity: { ...invited, external_user_id: "chatgpt-user_invited" },
  });
  assert.equal(response.status, 401);
});

test("archive import requires a same-origin super user and the approved archive", async () => {
  const user = adminRow();
  const owner = adminRow({ role: "super_user", id: TEST_SUPER_USER_ID, email: "owner@mawatch.test" });
  for (const [identity, origin, status] of [
    [undefined,"https://mawatch.test",401],
    [user,"https://mawatch.test",403],
    [owner,"https://unrelated.test",403],
    [owner,"https://mawatch.test",422],
  ]) {
    const d1 = securityD1({ admins: [user, owner] });
    const r2 = securityR2();
    const body = new FormData();
    body.set("record",new File(['{"id":"001","status":"published"}'],"001.json"));
    const response = await fetchSecurityRoute("/api/admin/publications/import", {
      d1, r2, identity, method:"PUT", headers:{origin}, body,
    });
    assert.equal(response.status,status);
    assert.equal(r2.puts.length,0);
    assert.ok(!d1.calls.some(c=>/INSERT INTO publications/i.test(c.sql)));
  }
});

test("the archive route bounds single-report uploads independently of the ZIP", async () => {
  const owner = adminRow({ role: "super_user", id: TEST_SUPER_USER_ID, email: "owner@mawatch.test" });
  const body = new FormData();
  body.set("record",new File([new Uint8Array(2*1024*1024)],"oversized.json"));
  const r2 = securityR2();
  const response = await fetchSecurityRoute("/api/admin/publications/import", {
    d1:securityD1({admins:[owner]}), r2, identity:owner, method:"PUT", headers:{origin:"https://mawatch.test"}, body,
  });
  assert.equal(response.status,413);
  assert.equal(r2.puts.length,0);
});

test("research search and previews expose only public summaries and bounded extracts", async () => {
  const index = await render("/api/research");
  assert.equal(index.status, 200);
  const items = await index.json();
  const href = "/reports/strategic/amd-acquisition-zt-systems";
  assert.ok(items.some(({ story }) => story.href === href));
  assert.ok(items.every(({ story }) => !("body" in story || "pdfUrl" in story || "parseWarnings" in story)));
  const preview = await render("/api/research?report=" + encodeURIComponent(href));
  assert.equal(preview.status, 200);
  const data = await preview.json();
  assert.deepEqual(Object.keys(data).sort(), ["authors", "text"]);
  assert.ok(data.text.length <= 540);
  for (const path of ["/admin", "/reports/strategic/unpublished", "/markets/unknown/extra"]) {
    assert.equal((await render("/api/research?report=" + encodeURIComponent(path))).status, 404);
  }
});
