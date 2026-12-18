import { ensureDatabase } from "@/db/bootstrap";
import { apiError, authorizeAdminRequest, readJsonObject } from "@/lib/admin-api";
import { createId, database } from "@/lib/platform";
import { TRAINING_VISIBILITY_KEY } from "@/lib/training-visibility";

export async function PATCH(request: Request) {
  const auth = await authorizeAdminRequest(request, { mutation: true });
  if (!auth.ok) return auth.response;
  const payload = await readJsonObject(request, 1024);
  if (payload?.visibility !== "show" && payload?.visibility !== "hide") {
    return apiError("Choose whether to show or hide Training.", 422);
  }

  const visible = payload.visibility === "show";
  const value = JSON.stringify(visible);
  await ensureDatabase();
  const db = database();
  const now = Date.now();
  await db.batch([
    db.prepare(
      `INSERT INTO content_entries
       (key, draft_value, published_value, updated_by, updated_at, published_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         draft_value = excluded.draft_value, published_value = excluded.published_value,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at,
         published_at = excluded.published_at`,
    ).bind(TRAINING_VISIBILITY_KEY, value, value, auth.actor.id, now, now),
    db.prepare(
      `INSERT INTO audit_log (id, actor_id, action, entity_type, entity_id, metadata, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(createId("audit"), auth.actor.id, visible ? "training.shown" : "training.hidden",
      "content_entry", TRAINING_VISIBILITY_KEY, "{}", now),
  ]);
  return Response.json({ ok: true, visible });
}
