import { ensureDatabase } from "@/db/bootstrap";
import {
  apiError,
  authorizeAdminRequest,
  readJsonObject,
  stringValue,
} from "@/lib/admin-api";
import { writeAudit } from "@/lib/audit";
import { infoAssetKey, infoImageAssetIds } from "@/lib/managed-images";
import { database, privateFiles, safeJson } from "@/lib/platform";
import {
  isManagedContentKey,
  validateManagedContent,
} from "@/lib/site-content";

const MAX_REQUEST_BYTES = 64_000;
const CONFLICT_MESSAGE =
  "Someone else changed this section after you opened it. Your text is still in the editor: copy anything you need, then reload the page to see their version.";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const auth = await authorizeAdminRequest(request, { mutation: true });
  if (!auth.ok) return auth.response;
  const { key } = await params;
  if (!isManagedContentKey(key)) {
    return apiError("This content section is not editable.", 404);
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
    return apiError("The content update is too large.", 413);
  }
  const payload = await readJsonObject(request, MAX_REQUEST_BYTES);
  if (!payload) return apiError("The content update could not be read.", 400);
  const intent = stringValue(payload.intent, 20) || "save";
  if (intent !== "save" && intent !== "publish") {
    return apiError("Unsupported content action.", 400);
  }
  // Optimistic concurrency: the editor echoes the updated_at it loaded (null
  // before the section has ever been saved).
  const expectedVersion =
    payload.version === null
      ? null
      : Number.isSafeInteger(payload.version)
        ? (payload.version as number)
        : undefined;
  if (expectedVersion === undefined) {
    return apiError("This editor is out of date. Copy your changes, then reload the page.", 409);
  }

  await ensureDatabase();
  const current = await database()
    .prepare("SELECT draft_value, published_value, updated_at FROM content_entries WHERE key = ?")
    .bind(key)
    .first<{ draft_value: string; published_value: string; updated_at: number }>();
  if ((current?.updated_at ?? null) !== expectedVersion) return apiError(CONFLICT_MESSAGE, 409);
  const now = Date.now();
  // The guarded writes below are authoritative; the check above only avoids
  // work. updated_at always advances, even within one millisecond.
  let version: number | undefined;
  let discardedInfoAssets = new Set<string>();

  if (intent === "save") {
    const validation = validateManagedContent(key, payload.value);
    if (!validation.ok) return apiError(validation.error, 422);
    const json = JSON.stringify(validation.value);
    if (key === "info.page") {
      const previousDraft = infoImageAssetIds(safeJson<unknown>(current?.draft_value, null));
      const nextDraft = infoImageAssetIds(validation.value);
      const published = infoImageAssetIds(safeJson<unknown>(current?.published_value, null));
      discardedInfoAssets = new Set(
        [...previousDraft].filter((assetId) => !nextDraft.has(assetId) && !published.has(assetId)),
      );
    }
    const saved = await (expectedVersion === null
      ? database()
          .prepare(
            `INSERT INTO content_entries
             (key, draft_value, published_value, updated_by, updated_at, published_at)
             VALUES (?, ?, '{}', ?, ?, NULL)
             ON CONFLICT(key) DO NOTHING
             RETURNING updated_at`,
          )
          .bind(key, json, auth.actor.id, now)
      : database()
          .prepare(
            `UPDATE content_entries
             SET draft_value = ?, updated_by = ?, updated_at = MAX(?, updated_at + 1)
             WHERE key = ? AND updated_at = ?
             RETURNING updated_at`,
          )
          .bind(json, auth.actor.id, now, key, expectedVersion)
    ).first<{ updated_at: number }>();
    if (!saved) return apiError(CONFLICT_MESSAGE, 409);
    version = saved.updated_at;
  } else {
    if (!current) return apiError("Save a draft before publishing this section.", 409);
    const validation = validateManagedContent(
      key,
      safeJson<unknown>(current.draft_value, null),
    );
    if (!validation.ok) {
      return apiError(`The saved draft cannot be published: ${validation.error}`, 422);
    }
    if (key === "info.page") {
      const previousPublished = infoImageAssetIds(safeJson<unknown>(current.published_value, null));
      const nextPublished = infoImageAssetIds(validation.value);
      discardedInfoAssets = new Set(
        [...previousPublished].filter((assetId) => !nextPublished.has(assetId)),
      );
    }
    const published = await database()
      .prepare(
        `UPDATE content_entries
         SET published_value = ?, updated_by = ?, updated_at = MAX(?, updated_at + 1),
             published_at = ?
         WHERE key = ? AND updated_at = ?
         RETURNING updated_at`,
      )
      .bind(JSON.stringify(validation.value), auth.actor.id, now, now, key, expectedVersion)
      .first<{ updated_at: number }>();
    if (!published) return apiError(CONFLICT_MESSAGE, 409);
    version = published.updated_at;
  }

  await writeAudit({
    actorId: auth.actor.id,
    action: intent === "publish" ? "content.published" : "content.draft_saved",
    entityType: "content_entry",
    entityId: key,
    metadata: { schema: "managed-content-v1" },
  });
  if (key === "info.page" && discardedInfoAssets.size) {
    const latest = await database()
      .prepare("SELECT draft_value, published_value FROM content_entries WHERE key = 'info.page' LIMIT 1")
      .first<{ draft_value: string; published_value: string }>();
    const retained = new Set([
      ...infoImageAssetIds(safeJson<unknown>(latest?.draft_value, null)),
      ...infoImageAssetIds(safeJson<unknown>(latest?.published_value, null)),
    ]);
    await Promise.all([...discardedInfoAssets].map(async (assetId) => {
      if (retained.has(assetId)) return;
      const assetKey = infoAssetKey(assetId);
      if (!assetKey) return;
      try {
        await privateFiles().delete(assetKey);
      } catch {
        // The asset is private and no longer referenced. A transient cleanup
        // failure must not roll back an otherwise valid content publication.
        console.error("Unable to clean up an unreferenced Info image.");
      }
    }));
  }
  return Response.json({
    ok: true,
    version,
    message: intent === "publish"
      ? "Saved draft published."
      : "Draft saved; public content is unchanged.",
  });
}
