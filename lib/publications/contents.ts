import type { ArticleBlock } from "./types";

export type ContentsItem = {
  id: string;
  text: string;
  level: 2 | 3 | 4;
  children: ContentsItem[];
};

/** Attach skipped levels to the closest available parent, never invent a heading. */
export function reportContents(blocks: readonly ArticleBlock[]): ContentsItem[] {
  const roots: ContentsItem[] = [];
  const parents: ContentsItem[] = [];
  for (const block of blocks) {
    if (block.type !== "heading" && block.type !== "references") continue;
    const level = block.type === "references" ? 2 : block.level;
    while (parents.length && parents[parents.length - 1].level >= level) parents.pop();
    if (block.type === "heading" && block.omitFromContents) continue;
    const text = block.type === "references"
      ? block.title?.trim() || "References"
      : block.content.map((part) => part.text).join("").trim();
    if (!text) continue;
    const id = block.type === "references" ? `${block.id}-title` : block.id;
    const item: ContentsItem = { id, text, level, children: [] };
    (parents.at(-1)?.children ?? roots).push(item);
    parents.push(item);
  }
  return roots;
}
