import { MAX_ARTICLE_BODY_BYTES, validateArticleBlocks } from "../article-block-validation";
import { createPublicationCoverReference, inspectManagedImage, managedPublicationImagePath,
  publicationCoverKey, publicationImageKey, type InspectedManagedImage } from "../managed-images";
import { boundedSearchText, utf8ByteLength } from "../text-limits";
import { publicationSearchText } from "../publication-search-text";
import type { ArticleBlock, InlineText, PublicationType } from "./types";
import { digest, IMPORT_VERSION } from "./web-import";
import fingerprints from "./squarespace-digests.json";

type Asset = { file: string; sha256: string; width: number; height: number };
type RecordData = {
  id: string; source: string; type: PublicationType; date: string; title: string; destination: string;
  sourceByline: string; body: ArticleBlock[]; images: Asset[]; cover: Asset | null; bodySha256: string;
};
export class ImportError extends Error {}
type Stored = { key: string; image: InspectedManagedImage; cover: boolean };

// Only this exact inventory can create PDF-free records. Never ingest source HTML,
// fetch a remote URL, or accept client-supplied publication state or storage keys.
async function approvedRecord(file: FormDataEntryValue | null): Promise<RecordData> {
  if (!(file instanceof File) || file.size > 1_000_000) throw new ImportError("Choose the original archive.");
  const bytes = await file.arrayBuffer();
  const hash = await digest(bytes);
  const match = Object.entries(fingerprints.records).find(([, value]) => value === hash);
  if (!match) throw new ImportError("This report does not match the saved archive.");
  const record: RecordData = JSON.parse(new TextDecoder().decode(bytes));
  if (record.id !== match[0]) throw new ImportError("The report number does not match.");
  return record;
}

function upgradeLinks(items: InlineText[]) {
  for (const item of items) {
    if (item.href) item.href = item.href.trim().replace(/^http:\/\//i, "https://");
  }
}

async function prepare(record: RecordData, id: string, form: FormData) {
  const files: Stored[] = [];
  async function stage(asset: Asset, cover: boolean) {
    const file = form.get(asset.file);
    if (!(file instanceof File) || await digest(await file.arrayBuffer()) !== asset.sha256) {
      throw new ImportError("An image is missing or changed. Use the original ZIP.");
    }
    const image = await inspectManagedImage(file).catch(() => { throw new ImportError("An image could not be verified."); });
    if (image.width !== asset.width || image.height !== asset.height) throw new ImportError("Unexpected image dimensions.");
    const assetId = crypto.randomUUID() + "." + image.extension;
    const key = cover ? publicationCoverKey(id, assetId) : publicationImageKey(id, assetId);
    if (!key) throw new ImportError("Invalid image reference.");
    files.push({ key, image, cover });
    return { assetId, image };
  }
  const body = record.body;
  for (const block of body) {
    if (block.type === "image") {
      const asset = record.images.find(item => item.file === block.src);
      if (!asset) throw new ImportError("The image list is incomplete.");
      const { assetId } = await stage(asset, false);
      block.src = managedPublicationImagePath(id, assetId)!;
    } else if ("content" in block) upgradeLinks(block.content);
    else if (block.type === "list") block.items.forEach(upgradeLinks);
  }
  const webBody = JSON.stringify(body);
  if (!body.length || !validateArticleBlocks(body) || utf8ByteLength(webBody) > MAX_ARTICLE_BODY_BYTES) {
    throw new ImportError("This article cannot be opened in the editor.");
  }
  let coverKey = null;
  if (record.cover) {
    const { assetId, image } = await stage(record.cover, true);
    coverKey = JSON.stringify(createPublicationCoverReference(assetId, record.title, image));
  }
  return { webBody, coverKey, files };
}

export async function importDraft(form: FormData, actor: string, db: D1Database, bucket: R2Bucket) {
  const record = await approvedRecord(form.get("record"));
  const { title, sourceByline, type } = record;
  const id = "publication_20261217-0000-8000-8000-000000000" + record.id;
  const slug = record.destination.split("/").at(-1)!;
  const lookup = () => db.prepare("SELECT id, parser_version FROM publications WHERE id = ? OR slug = ? ORDER BY id = ? DESC LIMIT 1")
    .bind(id, slug, id).first<{id: string; parser_version: string | null}>();
  const existing = await lookup();
  if (existing) {
    if (existing.id === id && existing.parser_version === IMPORT_VERSION) return { id, created: false };
    throw new ImportError("Another report already uses this address. Nothing was overwritten.");
  }
  const { webBody, coverKey, files } = await prepare(record, id, form);
  const now = Date.now();
  const metadata = JSON.stringify({ source: record.source, sourceHash: record.bodySha256, batch: IMPORT_VERSION });
  const search = publicationSearchText(boundedSearchText([title, sourceByline]), record.body);
  const revisionId = "revision_"+crypto.randomUUID();
  const written: string[] = [];
  try {
    for (const { key, image, cover } of files) {
      written.push(key);
      const stored = await bucket.put(key, image.bytes, {
        httpMetadata: { contentType: image.contentType },
        customMetadata: { publicationId: id, purpose: cover ? "cover" : "article", batch: IMPORT_VERSION },
      });
      if (!stored) throw new Error("Storage unavailable");
    }
    await db.batch([
      db.prepare(`INSERT INTO publications
       (id, type, title, slug, publication_date, status, authors, cover_image_key,
        web_body, parser_version, structured_metadata, search_text, created_by, updated_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, type, title, slug, Date.parse(record.date+"T12:00:00Z"), JSON.stringify([sourceByline]),
          coverKey, webBody, IMPORT_VERSION, metadata, search, actor, actor, now, now),
      db.prepare(`INSERT INTO publication_revisions
        (id, publication_id, revision_number, web_body, note, created_by, created_at)
        VALUES (?, ?, 1, ?, 'Imported from Squarespace', ?, ?)`)
        .bind(revisionId, id, webBody, actor, now),
      db.prepare(`INSERT INTO audit_log (id, actor_id, action, entity_type, entity_id, metadata, created_at)
        VALUES (?, ?, 'publication.imported', 'publication', ?, ?, ?)`)
        .bind("audit_"+crypto.randomUUID(), actor, id, metadata, now),
    ]);
  } catch (cause) {
    // Resolve an ambiguous commit before removing anything. Concurrent attempts
    // have different random asset IDs, even for the same source record.
    const saved = await db.prepare("SELECT id FROM publication_revisions WHERE id = ?")
      .bind(revisionId).first();
    if (saved) return { id, created: true };
    if (written.length) await bucket.delete(written);
    throw cause;
  }
  return { id, created: true };
}
