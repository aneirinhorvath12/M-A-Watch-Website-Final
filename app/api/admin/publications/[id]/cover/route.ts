import { matchesPublicationVersion, PUBLICATION_CONFLICT } from "@/lib/publication-edit-version";
import { getPublicationAdmin } from "@/lib/admin-data";
import { conflict, getDraft, releaseUnusedCover, saveDraft, workingCopy } from "@/lib/publications/live-draft";
import { ensureDatabase } from "@/db/bootstrap";
import { apiError, authorizeAdminRequest, readJsonObject } from "@/lib/admin-api";
import { CARD_WIDTH, MAX_CARD_BYTES } from "@/lib/cover-thumbnail";
import { writeAudit } from "@/lib/audit";
import {
  MAX_MANAGED_IMAGE_MULTIPART_BYTES,
  type PublicationCoverReference,
  createPublicationCoverReference,
  inspectManagedImage,
  meaningfulImageAlt,
  parsePublicationCoverReference,
  publicationCoverKey,
  publicationCoverPath,
  readBoundedImageForm,
} from "@/lib/managed-images";
import { database, privateFiles } from "@/lib/platform";

export const dynamic = "force-dynamic";

type PublicationCoverRow = {
  edit_version: number;
  id: string;
  status: string;
  cover_image_key: string | null;
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authorizeAdminRequest(request, { mutation: true });
  if (!auth.ok) return auth.response;
  await ensureDatabase();
  const { id } = await params;
  const publication = await getPublication(id);
  if (!publication) return apiError("Publication not found.", 404);
  if (publication.status === "archived") {
    return apiError("Restore the publication before changing its cover.", 409);
  }
  const upload = await readBoundedImageForm(request, MAX_MANAGED_IMAGE_MULTIPART_BYTES + MAX_CARD_BYTES);
  if (!upload.ok) return apiError(upload.error, upload.status);
  if (publication.status !== "published" && (upload.form.has("base") ||
      !matchesPublicationVersion(upload.form.get("expectedVersion"), publication.edit_version))) {
    return apiError(PUBLICATION_CONFLICT, 409);
  }
  const live = publication.status === "published" ? await getPublicationAdmin(id) : null;
  const draft = live ? await getDraft(id) : null;
  if (publication.status === "published" && (!live || live.status !== "published" ||
      upload.form.get("base") !== String(live.updated_at) ||
      upload.form.get("version") !== (draft?.version ?? ""))) return apiError(conflict, 409);
  const file = upload.form.get("cover");
  if (!(file instanceof File) || file.size < 1) {
    return apiError("Choose a JPEG, PNG or WebP cover image.", 422);
  }
  const alt = meaningfulImageAlt(upload.form.get("alt"));
  if (!alt) return apiError("Add meaningful alternative text for the cover.", 422);
  let image;
  try {
    image = await inspectManagedImage(file);
  } catch (cause) {
    return apiError(cause instanceof Error ? cause.message : "The cover image is invalid.", 422);
  }

  const assetId = `${crypto.randomUUID()}.${image.extension}`;
  const key = publicationCoverKey(publication.id, assetId);
  const src = publicationCoverPath(publication.id, assetId);
  if (!key || !src) return apiError("The cover identifier could not be created.", 500);
  const reference = createPublicationCoverReference(assetId, alt, image);
  await privateFiles().put(key, image.bytes, {
    httpMetadata: { contentType: image.contentType },
    customMetadata: {
      publicationId: publication.id,
      purpose: "cover",
      originalFilename: safeFilename(file.name),
      width: String(image.width),
      height: String(image.height),
      uploadedAt: String(Date.now()),
    },
  });
  const now = Date.now();
  try {
    const card = upload.form.get("card");
    if (card instanceof File && card.size < file.size) {
      reference.cardId = await storeCard(publication.id, reference, card).catch(() => undefined);
    }
    const storedReference = JSON.stringify(reference);
    if (live) {
      const copy = workingCopy(live, draft);
      const version = await saveDraft(live, draft, { ...copy, cover_image_key: storedReference }, auth.actor.id);
      if (!version) {
        await deleteCoverFiles(id, reference);
        return apiError(conflict, 409);
      }
      await releaseUnusedCover(id, copy.cover_image_key);
      return Response.json({ ok: true, version, cover: { src, alt } }, { status: 201 });
    }
    const updated = await database()
      .prepare(
        `UPDATE publications SET cover_image_key = ?, updated_by = ?, updated_at = ?
         WHERE id = ? AND status <> 'published' AND edit_version = ? AND cover_image_key IS ?`,
      )
      .bind(storedReference, auth.actor.id, now, publication.id, publication.edit_version, publication.cover_image_key)
      .run();
    if ((updated.meta.changes ?? 0) < 1) {
      await deleteCoverFiles(publication.id, reference);
      return apiError("The cover changed in another session. Refresh and try again.", 409);
    }
    try {
      await writeAudit({
        actorId: auth.actor.id,
        action: "publication.cover_replaced",
        entityType: "publication",
        entityId: publication.id,
        metadata: { assetId, contentType: image.contentType, size: image.bytes.byteLength, width: image.width, height: image.height },
      });
    } catch (cause) {
      await database()
        .prepare("UPDATE publications SET cover_image_key = ?, updated_by = ?, updated_at = ? WHERE id = ? AND status <> 'published' AND cover_image_key = ?")
        .bind(publication.cover_image_key, auth.actor.id, now, publication.id, storedReference)
        .run();
      throw cause;
    }
  } catch (cause) {
    await deleteCoverFiles(publication.id, reference);
    throw cause;
  }
  await deleteReplacedCover(publication, assetId);
  return Response.json({
    ok: true,
    cover: { src, alt, width: image.width, height: image.height },
    version: publication.edit_version + 1,
    message: "Publication cover saved.",
  }, { status: 201 });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authorizeAdminRequest(request, { mutation: true });
  if (!auth.ok) return auth.response;
  await ensureDatabase();
  const { id } = await params;
  const publication = await getPublication(id);
  if (!publication) return apiError("Publication not found.", 404);
  if (publication.status === "published") return apiError("Remove the cover from Report details in a private draft.", 409);
  const payload = await readJsonObject(request);
  if (!matchesPublicationVersion(payload?.expectedVersion, publication.edit_version)) return apiError(PUBLICATION_CONFLICT, 409);
  const current = parsePublicationCoverReference(publication.cover_image_key);
  if (!current) return Response.json({ ok: true, message: "No managed cover was set." });
  const now = Date.now();
  const removed = await database()
    .prepare(
      `UPDATE publications SET cover_image_key = NULL, updated_by = ?, updated_at = ?
       WHERE id = ? AND status <> 'published' AND edit_version = ? AND cover_image_key = ?`,
    )
    .bind(auth.actor.id, now, publication.id, publication.edit_version, publication.cover_image_key)
    .run();
  if ((removed.meta.changes ?? 0) < 1) {
    return apiError("The cover changed in another session. Refresh and try again.", 409);
  }
  try {
    await writeAudit({
      actorId: auth.actor.id,
      action: "publication.cover_removed",
      entityType: "publication",
      entityId: publication.id,
      metadata: { assetId: current.assetId },
    });
  } catch (cause) {
    await database()
      .prepare("UPDATE publications SET cover_image_key = ?, updated_by = ?, updated_at = ? WHERE id = ? AND status <> 'published' AND cover_image_key IS NULL")
      .bind(publication.cover_image_key, auth.actor.id, now, publication.id)
      .run();
    throw cause;
  }
  await releaseUnusedCover(publication.id, publication.cover_image_key);
  return Response.json({ ok: true, version: publication.edit_version + 1, message: "Publication cover removed." });
}

async function getPublication(id: string): Promise<PublicationCoverRow | null> {
  return database()
    .prepare("SELECT id, status, cover_image_key, edit_version FROM publications WHERE id = ? LIMIT 1")
    .bind(id)
    .first<PublicationCoverRow>();
}

async function deleteReplacedCover(publication: PublicationCoverRow, nextAssetId: string): Promise<void> {
  const previous = parsePublicationCoverReference(publication.cover_image_key);
  if (!previous || previous.assetId === nextAssetId) return;
  await releaseUnusedCover(publication.id, publication.cover_image_key);
}

async function deleteCoverFiles(id: string, reference: PublicationCoverReference) {
  for (const assetId of [reference.assetId, reference.cardId]) {
    const key = assetId && publicationCoverKey(id, assetId);
    if (!key) continue;
    try { await privateFiles().delete(key); } catch { console.error("Unable to remove a superseded publication cover."); }
  }
}

async function storeCard(id: string, original: PublicationCoverReference, file: File) {
  if (!file.size || file.size > MAX_CARD_BYTES || original.width <= CARD_WIDTH) return;
  const card = await inspectManagedImage(file).catch(() => null);
  if (!card || card.width !== CARD_WIDTH || card.height > 1280 ||
      Math.abs(card.height - original.height * CARD_WIDTH / original.width) > 1 ||
      (card.extension !== "webp" && card.extension !== "jpg")) return;
  const cardId = crypto.randomUUID() + "." + card.extension;
  const key = publicationCoverKey(id, cardId);
  if (!key) return;
  await privateFiles().put(key, card.bytes, {
    httpMetadata: { contentType: card.contentType },
    customMetadata: { publicationId: id, purpose: "cover-card", original: original.assetId },
  });
  return cardId;
}

// Attach a smaller copy to existing artwork without replacing it, republishing
// the report or changing its editorial timestamp.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request, { mutation: true, superUser: true });
  if (!auth.ok) return auth.response;
  await ensureDatabase();
  const { id } = await params;
  const publication = await getPublication(id);
  const current = parsePublicationCoverReference(publication?.cover_image_key);
  if (!publication || publication.status !== "published" || !current || current.cardId) {
    return apiError("This cover no longer needs a preview.", 409);
  }
  const upload = await readBoundedImageForm(request, MAX_CARD_BYTES + 8192);
  if (!upload.ok) return apiError(upload.error, upload.status);
  if (upload.form.get("assetId") !== current.assetId) return apiError("The cover has changed.", 409);
  const file = upload.form.get("card");
  const cardId = file instanceof File && await storeCard(id, current, file);
  if (!cardId) return apiError("The preview does not fit this cover.", 422);
  const next = JSON.stringify({ ...current, cardId });
  const updated = await database().prepare(
    "UPDATE publications SET cover_image_key = ? WHERE id = ? AND status = 'published' AND cover_image_key = ? AND NOT EXISTS (SELECT 1 FROM publication_drafts WHERE publication_id = publications.id)",
  ).bind(next, id, publication.cover_image_key).run();
  if (!updated.meta.changes) {
    const key = publicationCoverKey(id, cardId);
    if (key) await privateFiles().delete(key);
    return apiError("The cover has changed.", 409);
  }
  await writeAudit({ actorId: auth.actor.id, action: "publication.cover_preview_created", entityType: "publication",
    entityId: id, metadata: { assetId: current.assetId, cardId } });
  return Response.json({ ok: true });
}

function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "publication-cover";
}
