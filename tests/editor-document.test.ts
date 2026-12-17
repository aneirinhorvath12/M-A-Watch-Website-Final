import assert from "node:assert/strict";
import test from "node:test";
import { EditorState } from "prosemirror-state";
import { articleBlocks, editorDocument, stableIds } from "../lib/publications/editor-document";
import { reviewTasks } from "../lib/publications/review-tasks";
import { validateArticleBlocks } from "../lib/article-block-validation";
import type { ArticleBlock } from "../lib/publications/types";

const sample: ArticleBlock[] = [
  { type: "heading", id: "a", level: 3, omitFromContents: true, content: [{ text: "Buyer" }] },
  { type: "paragraph", id: "b", content: [{ text: "Deal", marks: ["bold","italic"], href: "https://example.org" }] },
  { type: "quote", id: "c", content: [{ text: "Comment" }], attribution: "The team" },
  { type: "list", id: "d", ordered: true, items: [[{ text: "Point" }], [{ text: "Next" }]] },
  { type: "image", id: "e", src: "/chart.png", alt: "", width: 200, height: 300, caption: "Chart" },
  { type: "table", id: "f", rowHeaders: true, headers: ["Year","Sales"], rows: [["2025","£35m"]] },
  { type: "references", id: "g", entries: [{ label: "1", title: "Source", href: "https://example.org" }] },
  { type: "divider", id: "h" },
];
test("the report editor round trips every supported block, including repeated list entries, links and financial tables", () => {
  assert.deepEqual(articleBlocks(editorDocument(sample)), sample);
});
test("splitting a paragraph retains unique links and does not disturb adjacent figures", () => {
  const state = EditorState.create({ doc: editorDocument(sample), plugins: [stableIds] });
  const next = state.apply(state.tr.split(state.doc.child(0).nodeSize + 3));
  const result = articleBlocks(next.doc);
  assert.ok(validateArticleBlocks(result));
  assert.equal(result.length, sample.length + 1);
  assert.deepEqual(result.slice(3),sample.slice(2));
});
test("group repeats by PDF page and resolve image tasks from the current text", () => {
  const figure = {message:"Figure rendition is missing or ambiguous", sourcePage:12};
  const warnings = [figure,figure,{...figure,sourcePage:13},{code:"MISSING_IMAGE_ALT",blockId:"e",sourcePage:12}];
  const tasks = reviewTasks(warnings, sample);
  assert.deepEqual(tasks.map(t=>[t.page,t.count]), [[12,2],[12,1],[13,1]]);
  assert.equal(tasks[1].blockId,"e");
  assert.equal(reviewTasks(warnings, sample.map(b=> b.type==="image"?{...b,alt:"Revenue"}:b)).length,2);
});
