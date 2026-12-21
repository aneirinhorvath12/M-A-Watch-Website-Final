import type { PublicationAdminRow } from "../admin-data";
import type { ArticleBlock } from "./types";
import { digest, isWebImport } from "./web-import";

// Keep article text out of source control and the public bundle. Only accept the
// reviewed local file, and save through the regular versioned, authenticated editor.
const approved = "19b6a25371736ae22583e3d6942b9a131263780f37538f55207dbec866cbab9b";
type Review = {
  id: string;
  updatedAt: number;
  before: string;
  after: string;
  changes: Record<string, ArticleBlock[]>;
  summary: string;
  advisors: string;
};

export async function readReview(file: File): Promise<Review[]> {
  const invalid = "Choose the Report review.json file from the December migration.";
  if (file.size > 1_000_000) throw new Error(invalid);
  const bytes = await file.arrayBuffer();
  if (await digest(bytes) !== approved) throw new Error(invalid);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function fingerprint(blocks: ArticleBlock[]) {
  // Storage assigns different image keys to each installation.
  const shape = blocks.map(b => b.type === "image" ? { ...b, src: "" } : b);
  return digest(new TextEncoder().encode(JSON.stringify(shape)).buffer);
}

type Draft = Pick<PublicationAdminRow, "id" | "status" | "source_pdf_key" | "parser_version" |
  "web_body" | "edit_version" | "updated_at" | "summary" | "advisors">;

export async function reviewUpdate(row: Draft, review: Review) {
  if (!isWebImport(row) || row.id !== review.id || row.status !== "draft") return "skipped";
  const blocks: ArticleBlock[] = JSON.parse(row.web_body || "[]");
  const before = await fingerprint(blocks);
  if (before === review.after) return "done";
  if (before !== review.before || row.updated_at !== review.updatedAt ||
      (review.summary && row.summary) || (review.advisors && row.advisors !== "[]")) return "skipped";

  const revised = blocks.flatMap(block => {
    const change = review.changes[block.id];
    if (!change) return [block];
    if (block.type !== "image") return change;
    const [image] = change;
    if (image?.type !== "image" || image.id !== block.id) throw new Error("Image mismatch");
    return [{ ...block, alt: image.alt }];
  });
  if (await fingerprint(revised) !== review.after) throw new Error("Review mismatch");
  return {
    intent: "save",
    expectedVersion: row.edit_version,
    webBody: JSON.stringify(revised),
    ...(review.summary && { summary: review.summary }),
    ...(review.advisors && { advisors: review.advisors }),
  };
}
