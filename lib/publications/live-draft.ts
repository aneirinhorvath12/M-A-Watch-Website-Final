import type { PublicationAdminRow } from "@/lib/admin-data";
import { database, privateFiles, createId } from "@/lib/platform";
import { parsePublicationCoverReference, publicationCoverKey } from "@/lib/managed-images";

export type ReportFields = Pick<PublicationAdminRow, "title" | "summary" | "authors" | "contributors" | "chapter" |
  "industry" | "advisors" | "publication_date" | "featured" | "cover_image_key">;
export type ReportCopy = ReportFields & { web_body: string };
export type Draft = { version: string; base_updated_at: number; details: string; web_body: string };

export function reportFields(row: ReportFields): ReportFields {
  const { title, summary, authors, contributors = "[]", chapter, industry, advisors, publication_date, featured, cover_image_key } = row;
  return { title, summary, authors, contributors, chapter, industry, advisors, publication_date, featured, cover_image_key };
}

export function workingCopy(row: ReportCopy, draft: Draft | null): ReportCopy {
  return draft
    ? { ...reportFields(JSON.parse(draft.details)), web_body: draft.web_body }
    : { ...reportFields(row), web_body: row.web_body };
}

const labels: Record<keyof ReportCopy, string> = {
  title: "title", summary: "summary", authors: "authors", contributors: "credits", chapter: "team", industry: "industry",
  advisors: "advisers", publication_date: "date", featured: "homepage placement",
  cover_image_key: "cover", web_body: "article",
};

export function changedFields(live: ReportCopy, draft: ReportCopy) {
  return (Object.keys(labels) as (keyof ReportCopy)[]).filter(key => live[key] !== draft[key]).map(key => labels[key]);
}

export function getDraft(id: string) {
  return database().prepare(
    "SELECT version, base_updated_at, details, web_body FROM publication_drafts WHERE publication_id = ?",
  ).bind(id).first<Draft>();
}

export const conflict = "Someone else changed this report. Your edits are still here. Copy them before reloading.";

// A first save may only insert. A subsequent save may only replace the exact
// draft that the editor saw. Both also check the public row in the same write.
export async function saveDraft(live: PublicationAdminRow, prior: Draft | null, copy: ReportCopy, actor: string) {
  const db = database();
  const version = createId("draft");
  const fields = [version, JSON.stringify(reportFields(copy)), copy.web_body, actor, Date.now()];
  const result = prior
    ? await db.prepare(`UPDATE publication_drafts SET version=?, details=?, web_body=?, updated_by=?, updated_at=?
        WHERE publication_id=? AND version=? AND base_updated_at=?
        AND EXISTS (SELECT 1 FROM publications WHERE id=? AND status='published' AND updated_at=?)`)
      .bind(...fields, live.id, prior.version, live.updated_at, live.id, live.updated_at).run()
    : await db.prepare(`INSERT INTO publication_drafts
        (version,details,web_body,updated_by,updated_at,publication_id,base_updated_at)
        SELECT ?,?,?,?,?,id,updated_at FROM publications WHERE id=? AND status='published' AND updated_at=?
        ON CONFLICT(publication_id) DO NOTHING`)
      .bind(...fields, live.id, live.updated_at).run();
  return result.meta.changes === 1 ? version : null;
}

// Replaced covers must remain available to both live readers and version history.
export async function releaseUnusedCover(id: string, stored: string | null) {
  const cover = parsePublicationCoverReference(stored);
  if (!cover) return;
  const db = database();
  try {
    const ref = await db.prepare(`SELECT 1 FROM publications WHERE id=? AND instr(cover_image_key, ?)>0
      UNION ALL SELECT 1 FROM publication_drafts WHERE publication_id=? AND instr(details, ?)>0
      UNION ALL SELECT 1 FROM publication_revisions WHERE publication_id=? AND instr(report_details, ?)>0 LIMIT 1`)
      .bind(id, cover.assetId, id, cover.assetId, id, cover.assetId).first();
    if (ref) return;
    for (const asset of [cover.assetId, cover.cardId]) {
      const key = asset && publicationCoverKey(id, asset);
      if (key) await privateFiles().delete(key);
    }
  } catch { console.error("Could not clean up an unused report cover."); }
}
