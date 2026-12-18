import assert from "node:assert/strict";
import test from "node:test";
import { excerpt, frontPage, storyFor } from "../lib/publications/front-page";
import { getPublishedPublications } from "../lib/publications/service";

const report = getPublishedPublications("strategic")[0];
const cover = { src: "/cover.webp", width: 1086, height: 1448, alt: "Illustration" };

test("the homepage selects the latest featured cover per division, then the latest cover", () => {
  const finance = { ...report, cover, featured: true, slug: "finance-choice", publicationDate: "2026-03-12" };
  const law = { ...getPublishedPublications("legal")[0], cover, featured: false, publicationDate: "2026-04-15" };
  const markets = { ...getPublishedPublications("markets")[0], cover, featured: false };
  const { features, stories } = frontPage([
    markets, { ...finance, slug: "older-choice", publicationDate: "2026-03-11" },
    { ...law, slug: "older-law", publicationDate: "2026-04-14" },
    { ...finance, slug: "newer-unfeatured", publicationDate: "2026-03-13", featured: false },
    { ...law, slug: "no-cover", featured: true, cover: undefined },
    { ...law, slug: "private", featured: true, visibility: "disabled" },
    { ...markets, slug: "draft", featured: true, status: "draft" }, law, finance,
  ]);
  assert.deepEqual(features.map(s => s.href), [finance, law, markets].map(p => storyFor(p).href));
  assert.equal(stories.length, 7);
  assert.ok(stories.some(s => s.href.endsWith("/no-cover")));
});

test("cover lines never pin a report or fill a missing division", () => {
  const pick = { ...report, cover, featured: false, slug: "amds-4-9bn-acquisition-of-zt-systems", publicationDate: "2026-02-10" };
  const newest = { ...pick, slug: "newest", publicationDate: "2026-02-11" };
  const { features, stories } = frontPage([pick, newest]);
  assert.deepEqual(features, [storyFor(newest)]);
  assert.equal(stories[0].facts?.length, 3);
  assert.deepEqual(frontPage([]), { stories: [], features: [] });
  assert.deepEqual(frontPage([{ ...pick, cover: undefined }]).features, []);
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
