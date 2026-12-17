import assert from "node:assert/strict";
import test from "node:test";
import { excerpt, frontPage, storyFor } from "../lib/publications/front-page";
import { getPublishedPublications } from "../lib/publications/service";

const report = getPublishedPublications("strategic")[0];
const cover = { src: "/cover.webp", width: 1086, height: 1448, alt: "Illustration" };

test("the front page respects editorial priority and never invents a missing story", () => {
  const pick = { ...report, cover, featured: false, slug: "amds-4-9bn-acquisition-of-zt-systems" };
  const featured = { ...report, cover, featured: true, slug: "editors-pick" };
  const stories = frontPage([
    { ...report, cover: undefined, slug: "text-only" }, pick, featured,
    { ...pick, status: "draft", slug: "draft" },
    { ...pick, visibility: "disabled", slug: "hidden" },
  ]);
  assert.deepEqual(stories.map(s => s.href), [featured.slug, pick.slug, "text-only"].map(slug => "/reports/strategic/" + slug));
  assert.equal(stories[1].facts?.length, 3);
  assert.equal(stories[0].title, report.title);
  assert.deepEqual(frontPage([]), []);
});

test("quick reads skip short captions and repeated summaries and stop at a complete sentence", () => {
  const sentence = "The board met in December to review the terms of the revised acquisition proposal. ";
  const summary = sentence.repeat(2).trim();
  const body = ["Source", summary, sentence.repeat(10)].map((text, i) => ({
    type: "paragraph" as const, content: [{ text }], id: String(i),
  }));
  assert.equal(excerpt({ ...report, summary, body }), sentence.repeat(6).trim());
  assert.equal(excerpt({ ...report, summary, body: [] }), "");
});

test("a deal overview takes precedence over a company biography and excludes sources", () => {
  const bio = "Company background. ".repeat(8).trim();
  const deal = "The transaction includes a cash payment and a second payment when the business meets its revenue target.";
  const body = [bio, "Deal Overview", deal, "Sources", bio].map((text, i) =>
    i % 2 ? { type: "heading" as const, level: 2 as const, id: String(i), content: [{ text }] }
      : { type: "paragraph" as const, id: String(i), content: [{ text }] });
  assert.equal(excerpt({ ...report, body }), deal);
  assert.equal(excerpt({ ...report, body: body.slice(0, 2) }), bio);
});

test("Eaton editorial details stay with the legal report and respect its saved summary", () => {
  const eaton = { ...getPublishedPublications("legal")[0], slug: "eaton-corporations-9-5b-acquisition-of-boyd-thermal", summary: "" };
  assert.match(storyFor(eaton).deck, /competition/);
  assert.equal(storyFor(eaton).facts?.length, 2);
  assert.equal(storyFor({ ...eaton, summary: "Edited summary" }).deck, "Edited summary");
  assert.equal(storyFor({ ...report, slug: eaton.slug }).facts, undefined);
});
