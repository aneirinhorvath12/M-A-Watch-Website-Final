import { Schema, type DOMOutputSpec, type Node as DocNode } from "prosemirror-model";
import { Plugin } from "prosemirror-state";
import { isSafeArticleUrl } from "../article-block-validation";
import type { ArticleBlock, InlineText } from "./types";

export type InsertBlock = Extract<ArticleBlock, { type: "image" | "table" | "references" | "divider" }>;

function objectDOM(block: InsertBlock): DOMOutputSpec {
  if (block.type === "divider") return ["hr"];
  const attrs = { "data-object": block.type, title: "Click to edit", "data-block": block.id };
  if (block.type === "image") {
    return ["figure", attrs, ["img", { src: block.src, alt: block.alt }],
      ...(!block.alt.trim() ? [["small", "Add image description"] as DOMOutputSpec] : []),
      ["figcaption", block.caption ?? ""]];
  }
  if (block.type === "references") {
    return ["section", attrs, ["h2", block.title || "References"],
      ...block.entries.map((e): DOMOutputSpec => ["p", [ "strong", e.label + " " ], e.title + " " + (e.detail ?? "")])];
  }
  return ["figure", attrs, ["table", ["thead", ["tr", ...block.headers.map((h): DOMOutputSpec => ["th", h])]],
    ["tbody", ...block.rows.map((row): DOMOutputSpec => ["tr",
      ...row.map((c, i): DOMOutputSpec => [!i && block.rowHeaders ? "th" : "td", c])])]],
    ["figcaption", block.caption ?? ""]];
}

const id = { default: null };
export const reportSchema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: {
      group: "block", content: "inline*", attrs: { id },
      parseDOM: [{ tag: "p" }], toDOM: node => ["p", { "data-block": node.attrs.id }, 0],
    },
    heading: {
      group: "block", content: "inline*", defining: true,
      attrs: { id, level: { default: 2 }, omitFromContents: { default: null } },
      parseDOM: [1, 2, 3, 4, 5, 6].map(n => ({ tag: "h" + n, attrs: { level: Math.min(4, Math.max(2, n)) } })),
      toDOM: node => ["h" + node.attrs.level, { "data-block": node.attrs.id }, 0],
    },
    quote: {
      group: "block", content: "inline*", attrs: { id, attribution: { default: null } },
      parseDOM: [{ tag: "blockquote" }],
      toDOM: node => ["blockquote", { "data-block": node.attrs.id, "data-credit": node.attrs.attribution }, 0],
    },
    list: {
      group: "block", content: "list_item+", attrs: { id, ordered: { default: false } },
      parseDOM: [{ tag: "ol", attrs: { ordered: true } }, { tag: "ul" }],
      toDOM: node => [node.attrs.ordered ? "ol" : "ul", { "data-block": node.attrs.id }, 0],
    },
    list_item: { content: "paragraph", defining: true, parseDOM: [{ tag: "li" }], toDOM: () => ["li", 0] },
    object: {
      group: "block", atom: true, draggable: true, attrs: { id, block: {} },
      toDOM: node => objectDOM(node.attrs.block),
    },
    text: { group: "inline" },
  },
  marks: {
    bold: { parseDOM: [{ tag: "strong" }, { tag: "b" }, { style: "font-weight=bold" }, { style: "font-weight=700" }], toDOM: () => ["strong", 0] },
    italic: { parseDOM: [{ tag: "em" }, { tag: "i" }, { style: "font-style=italic" }], toDOM: () => ["em", 0] },
    link: {
      attrs: { href: {} }, inclusive: false,
      parseDOM: [{ tag: "a[href]", getAttrs: (el) => {
        const href = el.getAttribute("href") || "";
        return isSafeArticleUrl(href) ? { href } : false;
      } }],
      toDOM: mark => ["a", { href: mark.attrs.href }, 0],
    },
  },
});

function inline(parts: InlineText[]) {
  return parts.filter(p => p.text).map(p => {
    const marks = (p.marks ?? []).map(name => reportSchema.mark(name));
    if (p.href) marks.push(reportSchema.mark("link", { href: p.href }));
    return reportSchema.text(p.text, marks);
  });
}

export function editorNode(block: ArticleBlock): DocNode {
  const schema = reportSchema;
  if (block.type === "heading" || block.type === "paragraph" || block.type === "quote") {
    return schema.node(block.type, block, inline(block.content));
  }
  if (block.type === "list" && block.items.length) {
    return schema.node("list", block, block.items.map(parts =>
      schema.node("list_item", null, schema.node("paragraph", null, inline(parts)))));
  }
  if (block.type === "list") return schema.node("paragraph", { id: block.id });
  return schema.node("object", { id: block.id, block });
}

export function editorDocument(blocks: ArticleBlock[]) {
  return reportSchema.node("doc", null, blocks.length ? blocks.map(editorNode)
    : [reportSchema.node("paragraph", { id: crypto.randomUUID() })]);
}

function segments(node: DocNode): InlineText[] {
  const parts: InlineText[] = [];
  node.forEach(child => {
    const part: InlineText = { text: child.text ?? "" };
    for (const mark of child.marks) {
      if (mark.type.name === "link") part.href = mark.attrs.href;
      else (part.marks ??= []).push(mark.type.name as "bold" | "italic");
    }
    parts.push(part);
  });
  return parts;
}

export function articleBlocks(doc: DocNode): ArticleBlock[] {
  const blocks: ArticleBlock[] = [];
  doc.forEach(node => {
    const { id, level, omitFromContents, attribution, ordered } = node.attrs;
    switch (node.type.name) {
      case "object": blocks.push({ ...node.attrs.block, id }); break;
      case "list": {
        const items: InlineText[][] = [];
        node.forEach(item => items.push(segments(item.firstChild!)));
        blocks.push({ type: "list", id, ordered, items });
        break;
      }
      case "paragraph": blocks.push({ type: "paragraph", id, content: segments(node) }); break;
      case "heading": blocks.push({ type: "heading", id, level, content: segments(node),
        ...(omitFromContents != null ? { omitFromContents } : {}) }); break;
      case "quote": blocks.push({ type: "quote", id, content: segments(node),
        ...(attribution != null ? { attribution } : {}) }); break;
      default: throw new Error("Unknown report content.");
    }
  });
  return blocks;
}

// Splitting, pasting or duplicating a section must not share a link target.
export const stableIds = new Plugin({
  appendTransaction(transactions, _before, after) {
    if (!transactions.some(t => t.docChanged)) return null;
    const seen = new Set<string>();
    const tr = after.tr;
    after.doc.forEach((node, pos) => {
      let id = node.attrs.id;
      if (!id || seen.has(id)) {
        id = crypto.randomUUID();
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, id });
      }
      seen.add(id);
    });
    return tr.docChanged ? tr : null;
  },
});
