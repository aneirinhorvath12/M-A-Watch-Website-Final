import { ensureDatabase } from "@/db/bootstrap";
import { apiError, authorizeAdminRequest, readJsonObject, stringValue } from "@/lib/admin-api";
import { APPLICANT_STATUSES, type ApplicantStatus } from "@/lib/admin-data";
import { writeAudit } from "@/lib/audit";
import { createId, database } from "@/lib/platform";
import { activeApplicantRetentionSql } from "@/lib/applicant-retention";
import { createProfileForAcceptedApplicant, withdrawUnpublishedProfile } from "@/lib/team-accounts";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request, { mutation: true });
  if (!auth.ok) return auth.response;
  const payload = await readJsonObject(request);
  if (!payload) return apiError("The status update could not be read.", 400);
  const status = stringValue(payload.status, 30) as ApplicantStatus;
  if (!APPLICANT_STATUSES.includes(status)) return apiError("Choose a valid applicant status.", 422);
  const { id } = await params;
  await ensureDatabase();
  const accessTime = Date.now();
  const current = await database()
    .prepare(`SELECT status, name, email, university, division FROM applicants WHERE id = ? AND deletion_requested_at IS NULL AND ${activeApplicantRetentionSql("applicants")} LIMIT 1`)
    .bind(id, accessTime)
    .first<{ status: ApplicantStatus; name: string; email: string; university: string; division: string }>();
  if (!current) return apiError("Applicant not found or deletion is pending.", 404);
  if (current.status === status) return Response.json({ ok: true, message: "Status is already up to date." });

  const now = Date.now();
  const db = database();
  const results = await db.batch([
    db.prepare(`UPDATE applicants SET status = ?, updated_at = ? WHERE id = ? AND status = ? AND deletion_requested_at IS NULL AND ${activeApplicantRetentionSql("applicants")}`).bind(status, now, id, current.status, now),
    db
      .prepare(
        `INSERT INTO applicant_status_history
         (id, applicant_id, from_status, to_status, changed_by, changed_at)
         SELECT ?, id, ?, ?, ?, ? FROM applicants
         WHERE id = ? AND status = ? AND deletion_requested_at IS NULL
           AND ${activeApplicantRetentionSql("applicants")}`,
      )
      .bind(createId("history"), current.status, status, auth.actor.id, now, id, status, now),
  ]);
  if ((results[0].meta.changes ?? 0) !== 1) {
    return apiError("The applicant expired, changed or entered deletion before the status could be saved.", 409);
  }
  // Acceptance is what puts someone on the team: it prepares a hidden profile
  // and invites them to complete it. Leaving "accepted" undoes that, unless the
  // person has already agreed to be shown publicly.
  let teamOutcome = "";
  let teamNote = "";
  if (status === "accepted") {
    const profile = await createProfileForAcceptedApplicant({
      id,
      name: current.name,
      email: current.email,
      university: current.university,
      division: current.division,
    });
    teamOutcome = profile.created ? "profile_created" : "profile_existing";
    teamNote = ` A hidden team profile ${profile.created ? "was created" : "already exists"}; it stays off the website until they consent. ${
      profile.invitation.ok ? profile.invitation.message : `The invitation was not sent: ${profile.invitation.error}`
    }`;
    await writeAudit({
      actorId: auth.actor.id,
      action: profile.created ? "team_member.created_from_acceptance" : "team_member.invitation_reissued",
      entityType: "team_member",
      entityId: profile.teamMemberId,
      metadata: { invitationEmailed: profile.invitation.ok && profile.invitation.emailed },
    });
  } else if (current.status === "accepted") {
    const outcome = await withdrawUnpublishedProfile(id);
    teamOutcome = `profile_${outcome}`;
    teamNote =
      outcome === "removed"
        ? " Their unused team profile and pending invitation were removed."
        : outcome === "kept"
          ? " They have already signed in or been published, so their team profile was left in place. Manage it on the Team screen."
          : "";
  }
  await writeAudit({
    actorId: auth.actor.id,
    action: "applicant.status_changed",
    entityType: "applicant",
    entityId: id,
    metadata: { fromStatus: current.status, toStatus: status, emailSent: false, ...(teamOutcome ? { teamOutcome } : {}) },
  });
  return Response.json({
    ok: true,
    message: teamNote
      ? `Applicant moved to ${status}.${teamNote}`
      : `Applicant moved to ${status}. No email was sent.`,
  });
}
