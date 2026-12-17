import { publicationWarningMessage, type PublicationWarning } from "../publication-warnings";
import type { ArticleBlock } from "./types";

export type ReviewTask = { title: string; help: string; page?: number; blockId?: string; count: number; image?: boolean };

function explain(code: unknown, message: string): [string, string] {
  if (code === "UNSCORED_EXTRACTION" || code === "LOW_CONFIDENCE_BLOCK")
    return ["Check names and numbers", "Compare names, dates, amounts and percentages with the original PDF."];
  if (/list items/i.test(message)) return ["Check for a missing list", "Compare the bullet points with the PDF. Add any missing items in the same order."];
  if (/merged table cells/i.test(message)) return ["Rebuild the table", "The PDF combines cells, so this table may be missing. Use Insert table to add it and check the values."];
  if (/figure rendition/i.test(message)) return ["Check for missing figures", "Compare the charts and illustrations with the PDF. Insert any that are missing and add descriptions."];
  const pages = /table spans source pages ([\d, ]+)/i.exec(message);
  if (pages) return ["Check the table across pages " + pages[1].trim().replace(/,\s*(?=\d+$)/, " and "), "Check that the rows continue in order, with no gaps or repeated headers."];
  if (/header row|row headers/i.test(message)) return ["Check the table headings", "Recreate any missing table with a clear label for each column."];
  if (/table/i.test(message)) return ["Compare the table with the PDF", "Recreate any missing rows and check the numbers and headings."];
  if (code === "MISSING_DOCUMENT_TITLE") return ["Check the report title", "Enter the full title in Report details."];
  return ["Compare this section with the PDF", "Check the wording, formatting and any missing content before approval."];
}

export function reviewTasks(warnings: PublicationWarning[], blocks: ArticleBlock[]) {
  const tasks = new Map<string, ReviewTask>();
  for (const warning of warnings) {
    const data = typeof warning === "string" ? {} : warning;
    if (data.code === "MISSING_IMAGE_ALT") continue;
    const page = typeof data.sourcePage === "number" ? data.sourcePage : undefined;
    const blockId = typeof data.blockId === "string" ? data.blockId : undefined;
    const [title, help] = explain(data.code, publicationWarningMessage(warning));
    const key = JSON.stringify([page, title, blockId]);
    const task = tasks.get(key);
    if (task) task.count++;
    else tasks.set(key, { title, help, page, blockId, count: 1 });
  }
  let figure = 0;
  for (const block of blocks) {
    if (block.type !== "image") continue;
    figure++;
    if (block.alt.trim()) continue;
    const warning = warnings.find(w => typeof w !== "string" && w.blockId === block.id);
    const page = typeof warning === "object" && typeof warning.sourcePage === "number" ? warning.sourcePage : undefined;
    tasks.set(block.id, { title: "Describe image " + figure, help: "Write a short description of what this image shows for readers who cannot see it.", page, blockId: block.id, image: true, count: 1 });
  }
  return Array.from(tasks.values()).sort((a,b) => (a.page ?? 0) - (b.page ?? 0));
}
