import { ensureDatabase } from "@/db/bootstrap";
import { apiError, authorizeAdminRequest, readJsonObject, stringValue } from "@/lib/admin-api";
import { writeAudit } from "@/lib/audit";
import { database } from "@/lib/platform";
import { issueMemberInvitation } from "@/lib/team-accounts";

type MemberRow = {
  id: string;
  name: string;
  stage: "current" | "alumni";
  consent_at: number | null;
  account_id: string | null;
  updated_at: number;
};

/**
 * One-step moves through the team lifecycle: consent, alumni and the member's
 * own sign-in. Profile details are edited through the sibling PATCH route.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request, { mutation: true });
  if (!auth.ok) return auth.response;
  const payload = await readJsonObject(request);
  if (!payload) return apiError("The request could not be read.", 400);
  const action = stringValue(payload.action, 40);
  const { id } = await params;
  await ensureDatabase();
  const db = database();
  const member = await db
    .prepare("SELECT id, name, stage, consent_at, account_id, updated_at FROM team_members WHERE id = ? LIMIT 1")
    .bind(id)
    .first<MemberRow>();
  if (!member) return apiError("Team member not found.", 404);
  const now = Math.max(Date.now(), member.updated_at + 1);
  let message: string;
  let metadata: Record<string, unknown> = {};

  if (action === "move_to_alumni") {
    if (member.stage === "alumni") return Response.json({ ok: true, message: "Already an alumnus." });
    await db
      .prepare("UPDATE team_members SET stage = 'alumni', left_at = COALESCE(left_at, ?), updated_at = ? WHERE id = ?")
      .bind(now, now, id)
      .run();
    message = `${member.name} moved to alumni.`;
  } else if (action === "restore_current") {
    if (member.stage === "current") return Response.json({ ok: true, message: "Already on the current team." });
    await db
      .prepare("UPDATE team_members SET stage = 'current', left_at = NULL, updated_at = ? WHERE id = ?")
      .bind(now, id)
      .run();
    message = `${member.name} returned to the current team.`;
  } else if (action === "record_consent") {
    // Recorded against the administrator, who is vouching that the person agreed.
    if (payload.confirmed !== "true") {
      return apiError("Confirm that this person has agreed to appear on the public website.", 422);
    }
    if (member.consent_at !== null) return Response.json({ ok: true, message: "Consent is already on record." });
    await db
      .prepare("UPDATE team_members SET consent_at = ?, consent_by = ?, updated_at = ? WHERE id = ? AND consent_at IS NULL")
      .bind(now, auth.actor.id, now, id)
      .run();
    message = `Consent recorded for ${member.name}. Their profile is public while it is not hidden.`;
    metadata = { recordedOnBehalf: true };
  } else if (action === "withdraw_consent") {
    if (member.consent_at === null) return Response.json({ ok: true, message: "No consent is on record." });
    await db
      .prepare("UPDATE team_members SET consent_at = NULL, consent_by = NULL, updated_at = ? WHERE id = ?")
      .bind(now, id)
      .run();
    message = `Consent withdrawn for ${member.name}. Their profile is no longer public.`;
  } else if (action === "invite") {
    const result = await issueMemberInvitation({
      teamMemberId: id,
      name: member.name,
      email: stringValue(payload.email, 254),
    });
    if (!result.ok) return apiError(result.error, result.status);
    message = result.message;
    metadata = { emailed: result.emailed };
  } else if (action === "revoke_access") {
    if (!member.account_id) return apiError("This profile has no sign-in to revoke.", 409);
    // Administrators keep their own account; only the link to the profile goes.
    await db.batch([
      db
        .prepare(
          "UPDATE admin_users SET status = 'disabled', invitation_expires_at = NULL, updated_at = ? WHERE id = ? AND role = 'member'",
        )
        .bind(now, member.account_id),
      db.prepare("UPDATE team_members SET account_id = NULL, updated_at = ? WHERE id = ?").bind(now, id),
    ]);
    message = `${member.name} can no longer edit this profile.`;
  } else {
    return apiError("Unsupported team action.", 400);
  }

  await writeAudit({
    actorId: auth.actor.id,
    action: `team_member.${action}`,
    entityType: "team_member",
    entityId: id,
    metadata,
  });
  return Response.json({ ok: true, message });
}
