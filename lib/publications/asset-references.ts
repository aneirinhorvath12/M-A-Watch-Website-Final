import { database } from "@/lib/platform";

// Managed images and covers are only ever served through their own
// publication, so a reference check is scoped to that publication's live row,
// its private working copy and its retained revisions. Every cleanup path must
// use this one query so that none of them can forget a place an asset is kept.
export async function isPublicationAssetReferenced(publicationId: string, assetId: string): Promise<boolean> {
  return Boolean(
    await database()
      .prepare(
        `SELECT 1 AS present FROM publications
         WHERE id = ? AND (instr(web_body, ?) > 0 OR instr(coalesce(cover_image_key, ''), ?) > 0)
         UNION ALL
         SELECT 1 AS present FROM publication_drafts
         WHERE publication_id = ? AND (instr(web_body, ?) > 0 OR instr(details, ?) > 0)
         UNION ALL
         SELECT 1 AS present FROM publication_revisions
         WHERE publication_id = ? AND (instr(web_body, ?) > 0 OR instr(coalesce(report_details, ''), ?) > 0)
         LIMIT 1`,
      )
      .bind(
        publicationId, assetId, assetId,
        publicationId, assetId, assetId,
        publicationId, assetId, assetId,
      )
      .first<{ present: number }>(),
  );
}
