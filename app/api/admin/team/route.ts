import { ensureDatabase } from "@/db/bootstrap";
import { apiError, authorizeAdminRequest, stringValue } from "@/lib/admin-api";
import { writeAudit } from "@/lib/audit";
import { createId, database, privateFiles } from "@/lib/platform";
import { resolveUniversityInput, teamMemberSavedMessage } from "@/lib/universities";
import {
  inspectTeamPhoto,
  normaliseLinkedInUrl,
  isManagedTeamPhotoReference,
  managedTeamPhotoPath,
  normaliseTeamPhotoPath,
  readTeamMemberRequest,
} from "@/lib/team-media";

export async function POST(request: Request) {
  const auth = await authorizeAdminRequest(request, { mutation: true });
  if (!auth.ok) return auth.response;
  const input = await readTeamMemberRequest(request);
  if (!input.ok) return apiError(input.error, input.status);
  const { payload, photo } = input.value;
  const name = stringValue(payload.name, 120);
  const role = stringValue(payload.role, 160);
  const group = stringValue(payload.groupName, 120);
  const biography = stringValue(payload.biography, 1_500);
  const linkedInUrl = normaliseLinkedInUrl(stringValue(payload.linkedInUrl, 500));
  const requestedPhotoKey = stringValue(payload.photoKey, 500);
  const photoAlt = stringValue(payload.photoAlt, 220);
  const displayOrder = Math.max(0, Math.min(10_000, Number.parseInt(stringValue(payload.displayOrder, 8) || "0", 10) || 0));
  if (name.length < 2 || !role || !group) return apiError("Name, role and team/group are required.", 422);
  if (linkedInUrl === null) return apiError("Enter a LinkedIn profile address, for example linkedin.com/in/your-name.", 422);
  const university = resolveUniversityInput(
    stringValue(payload.university, 160),
    stringValue(payload.universityLatitude, 24),
    stringValue(payload.universityLongitude, 24),
  );
  if (!university.ok) return apiError(university.error, 422);
  if (photo && !photoAlt) return apiError("Add alternative text before uploading the photograph.", 422);
  if (isManagedTeamPhotoReference(requestedPhotoKey)) {
    return apiError("Upload the photograph for this team member instead of reusing another managed asset.", 422);
  }
  if (requestedPhotoKey && !normaliseTeamPhotoPath(requestedPhotoKey)) return apiError("Enter a same-site image path ending in AVIF, GIF, JPEG, PNG or WebP.", 422);
  if (requestedPhotoKey && !photoAlt) return apiError("Add alternative text when a photograph asset is supplied.", 422);
  const stage = payload.stage === "alumni" ? "alumni" : "current";
  const showOnMap = stage === "current" && ["on", "true", true].includes(payload.showOnMap as never);
  // Without the person's agreement the profile is saved but stays private.
  const consentConfirmed = ["on", "true", true].includes(payload.consentConfirmed as never);
  await ensureDatabase();
  const id = createId("team");
  const now = Date.now();
  let uploadedKey: string | null = null;
  let photoKey = normaliseTeamPhotoPath(requestedPhotoKey) ?? null;
  if (photo) {
    let inspected: Awaited<ReturnType<typeof inspectTeamPhoto>>;
    try {
      inspected = await inspectTeamPhoto(photo);
    } catch (error) {
      return apiError(error instanceof Error ? error.message : "The photograph is invalid.", 422);
    }
    const assetId = `${crypto.randomUUID()}.${inspected.extension}`;
    photoKey = managedTeamPhotoPath(id, assetId);
    if (!photoKey) return apiError("The photograph could not be stored safely.", 500);
    uploadedKey = `private/team-assets/${id}/${assetId}`;
    await privateFiles().put(uploadedKey, inspected.bytes, {
      httpMetadata: { contentType: inspected.contentType },
      customMetadata: {
        teamMemberId: id,
        uploadedBy: auth.actor.id,
        originalFilename: photo.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120),
        width: String(inspected.width),
        height: String(inspected.height),
      },
    });
  }
  try {
    await database().prepare(
      `INSERT INTO team_members
       (id, name, role, group_name, photo_key, photo_alt, biography, linkedin_url, display_order,
        university, university_latitude, university_longitude, active, stage, show_on_map,
        consent_at, consent_by, joined_at, left_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      id, name, role, group, photoKey, photoAlt || null, biography, linkedInUrl || null, displayOrder,
      university.university, university.latitude, university.longitude,
      stage, showOnMap ? 1 : 0,
      consentConfirmed ? now : null, consentConfirmed ? auth.actor.id : null,
      stage === "alumni" ? null : now, null, now, now,
    ).run();
  } catch (error) {
    if (uploadedKey) await privateFiles().delete(uploadedKey);
    throw error;
  }
  await writeAudit({ actorId: auth.actor.id, action: "team_member.created", entityType: "team_member", entityId: id, metadata: { consentRecordedOnBehalf: consentConfirmed } });
  return Response.json({ ok: true, message: teamMemberSavedMessage(consentConfirmed ? "Team member created and shown on the website." : "Team member created. The profile stays private until consent is recorded.", university) }, { status: 201 });
}
