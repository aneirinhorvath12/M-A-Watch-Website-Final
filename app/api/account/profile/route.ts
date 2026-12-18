import { ensureDatabase } from "@/db/bootstrap";
import { apiError, stringValue } from "@/lib/admin-api";
import { getAccountActor } from "@/lib/admin-auth";
import { writeAudit } from "@/lib/audit";
import { database, privateFiles } from "@/lib/platform";
import { hasSafeRequestOrigin } from "@/lib/security";
import {
  inspectTeamPhoto,
  normaliseLinkedInUrl,
  managedTeamPhotoKey,
  managedTeamPhotoPath,
  readTeamMemberRequest,
} from "@/lib/team-media";

export const dynamic = "force-dynamic";

type OwnProfile = {
  id: string;
  photo_key: string | null;
  photo_alt: string | null;
  consent_at: number | null;
  updated_at: number;
};

const isChecked = (value: unknown) => value === "on" || value === "true" || value === true;

/**
 * A signed-in person edits their own team profile. Only the biography,
 * LinkedIn address, photograph and their consent to be public can change
 * here; name, role, group and stage belong to administrators.
 */
export async function PATCH(request: Request) {
  if (!hasSafeRequestOrigin(request)) return apiError("Invalid request origin.", 403);
  const actor = await getAccountActor();
  if (!actor) return apiError("Sign in to edit your profile.", 401);
  const input = await readTeamMemberRequest(request);
  if (!input.ok) return apiError(input.error, input.status);
  const { payload, photo } = input.value;
  await ensureDatabase();
  const db = database();
  // The profile is found through the signed-in account, never a request value.
  const current = await db
    .prepare("SELECT id, photo_key, photo_alt, consent_at, updated_at FROM team_members WHERE account_id = ? LIMIT 1")
    .bind(actor.id)
    .first<OwnProfile>();
  if (!current) return apiError("No team profile is linked to your account.", 404);

  const biography = stringValue(payload.biography, 1_500);
  const linkedInUrl = normaliseLinkedInUrl(stringValue(payload.linkedInUrl, 500));
  const photoAlt = stringValue(payload.photoAlt, 220);
  const removePhoto = isChecked(payload.removePhoto);
  const consent = isChecked(payload.publicConsent);
  if (linkedInUrl === null) return apiError("Enter a LinkedIn profile address, for example linkedin.com/in/your-name.", 422);
  if (photo && removePhoto) return apiError("Choose either a new photograph or remove the current one.", 422);
  if (photo && !photoAlt) return apiError("Describe the photograph in a few words before uploading it.", 422);

  let photoKey = removePhoto ? null : current.photo_key;
  let uploadedKey: string | null = null;
  if (photo) {
    let inspected: Awaited<ReturnType<typeof inspectTeamPhoto>>;
    try {
      inspected = await inspectTeamPhoto(photo);
    } catch (error) {
      return apiError(error instanceof Error ? error.message : "The photograph is invalid.", 422);
    }
    const assetId = `${crypto.randomUUID()}.${inspected.extension}`;
    photoKey = managedTeamPhotoPath(current.id, assetId) ?? null;
    if (!photoKey) return apiError("The photograph could not be stored safely.", 500);
    uploadedKey = `private/team-assets/${current.id}/${assetId}`;
    await privateFiles().put(uploadedKey, inspected.bytes, {
      httpMetadata: { contentType: inspected.contentType },
      customMetadata: {
        teamMemberId: current.id,
        uploadedBy: actor.id,
        width: String(inspected.width),
        height: String(inspected.height),
      },
    });
  }

  const now = Math.max(Date.now(), current.updated_at + 1);
  const consentAt = consent ? current.consent_at ?? now : null;
  try {
    const result = await db
      .prepare(
        `UPDATE team_members SET biography = ?, linkedin_url = ?, photo_key = ?, photo_alt = ?,
           consent_at = ?, consent_by = CASE WHEN ? IS NULL THEN NULL WHEN consent_at IS NULL THEN ? ELSE consent_by END,
           updated_at = ?
         WHERE id = ? AND account_id = ? AND updated_at = ?`,
      )
      .bind(
        biography,
        linkedInUrl || null,
        photoKey,
        photoKey ? photoAlt || current.photo_alt : null,
        consentAt,
        consentAt,
        actor.id,
        now,
        current.id,
        actor.id,
        current.updated_at,
      )
      .run();
    if ((result.meta.changes ?? 0) !== 1) {
      if (uploadedKey) await privateFiles().delete(uploadedKey);
      return apiError("Your profile changed while you were saving. Reload and try again.", 409);
    }
  } catch (error) {
    if (uploadedKey) await privateFiles().delete(uploadedKey);
    throw error;
  }
  if (current.photo_key && current.photo_key !== photoKey) {
    const oldKey = managedTeamPhotoKey(current.photo_key);
    if (oldKey) await privateFiles().delete(oldKey);
  }
  const consentChange =
    consent === (current.consent_at !== null) ? "unchanged" : consent ? "given" : "withdrawn";
  await writeAudit({
    actorId: actor.id,
    action: "team_member.self_updated",
    entityType: "team_member",
    entityId: current.id,
    metadata: { consent: consentChange },
  });
  return Response.json({
    ok: true,
    message:
      consentChange === "given"
        ? "Saved. Your profile is now on the public Team page."
        : consentChange === "withdrawn"
          ? "Saved. Your profile has been taken off the public website."
          : "Saved.",
  });
}
