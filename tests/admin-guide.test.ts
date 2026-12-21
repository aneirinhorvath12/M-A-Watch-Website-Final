import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { ADMIN_GUIDE, ADMIN_GUIDE_INTRODUCTION, ADMIN_GUIDE_TITLE } from "../lib/admin-guide";
import { renderAdminGuidePdf } from "../lib/admin-guide-pdf";

function guideText(): string[] {
  return [
    ADMIN_GUIDE_TITLE,
    ADMIN_GUIDE_INTRODUCTION,
    ...ADMIN_GUIDE.flatMap((section) => [
      section.title,
      section.location,
      section.summary,
      ...section.blocks.flatMap((block) => ("items" in block ? block.items : [block.text])),
    ]),
  ];
}

test("the guide covers every administration screen once", () => {
  const ids = ADMIN_GUIDE.map((section) => section.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of [
    "overview", "publications", "applicants", "team", "university-map", "page-content",
    "application-settings", "analytics", "user-accounts", "audit-history",
  ]) {
    assert.ok(ids.includes(id), `missing guide section: ${id}`);
  }
  for (const section of ADMIN_GUIDE) assert.ok(section.blocks.length > 0, `${section.id} is empty`);
});

test("guide text uses only characters the PDF's built-in font can draw", () => {
  for (const text of guideText()) {
    const unsupported = text.match(/[^\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]/u);
    assert.equal(unsupported, null, `unsupported character ${JSON.stringify(unsupported?.[0])} in: ${text}`);
  }
});

test("the guide is generated as a dated PDF with a cover, contents and every section", async () => {
  const generatedAt = new Date("2026-12-21T12:00:00Z");
  const bytes = await renderAdminGuidePdf({ generatedAt });
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getTitle(), "M&A Watch Administration user guide");
  assert.equal(pdf.getCreationDate()?.toISOString(), generatedAt.toISOString());
  // Cover, contents, then at least a page per section.
  assert.ok(pdf.getPageCount() >= ADMIN_GUIDE.length + 2);
  assert.ok(pdf.getPageCount() <= ADMIN_GUIDE.length * 2 + 2, "sections should not sprawl");
  for (const page of pdf.getPages()) assert.deepEqual(page.getSize(), { width: 595.28, height: 841.89 });
});
