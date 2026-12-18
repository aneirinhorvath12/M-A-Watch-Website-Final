import { env } from "cloudflare:workers";
import { queueEmail } from "@/lib/email-queue";
import { createId, database, normaliseEmail, privateFiles } from "@/lib/platform";
import { secureMemberAccountUrl } from "@/lib/recruitment-policy";
import {
  INVITATION_LIFETIME_MS,
  NEW_MEMBER_GROUP,
  isTeamDivision,
  newMemberRole,
} from "@/lib/team-lifecycle";
import { managedTeamPhotoKey } from "@/lib/team-media";
import { resolveUniversityInput } from "@/lib/universities";

export type MemberInvitationResult =
  | { ok: true; message: string; emailed: boolean }
  | { ok: false; error: string; status: number };

type AccountRow = {
  id: string;
  role: "admin" | "super_user" | "member";
  status: "invited" | "active" | "disabled";
  external_user_id: string | null;
};

/**
 * Gives a team member their own sign-in. The person signs in through the
 * hosting platform with this email address; no password or token is issued.
 * An administrator who is also on the team is linked to their existing account.
 */
export async function issueMemberInvitation(input: {
  teamMemberId: string;
  name: string;
  email: string;
}): Promise<MemberInvitationResult> {
  const email = normaliseEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { ok: false, error: "Enter a valid email address.", status: 422 };
  }
  const db = database();
  const now = Date.now();
  const member = await db
    .prepare("SELECT account_id FROM team_members WHERE id = ? LIMIT 1")
    .bind(input.teamMemberId)
    .first<{ account_id: string | null }>();
  if (!member) return { ok: false, error: "Team member not found.", status: 404 };

  let account = await db
    .prepare("SELECT id, role, status, external_user_id FROM admin_users WHERE email = ? LIMIT 1")
    .bind(email)
    .first<AccountRow>();
  if (member.account_id && member.account_id !== account?.id) {
    return {
      ok: false,
      error: "This profile already has a sign-in under a different email address. Revoke it before inviting another.",
      status: 409,
    };
  }
  if (account) {
    const owner = await db
      .prepare("SELECT id FROM team_members WHERE account_id = ? AND id != ? LIMIT 1")
      .bind(account.id, input.teamMemberId)
      .first<{ id: string }>();
    if (owner) {
      return { ok: false, error: "That email address already manages another team profile.", status: 409 };
    }
    if (account.status === "disabled" && account.role !== "member") {
      return {
        ok: false,
        error: "That email address belongs to a disabled administrative account. A Super User must reactivate it first.",
        status: 409,
      };
    }
  }

  const accountUrl = secureMemberAccountUrl(env.NEXT_PUBLIC_SITE_URL);
  const expiresAt = now + INVITATION_LIFETIME_MS;
  if (!account) {
    account = { id: createId("user"), role: "member", status: "invited", external_user_id: null };
    await db
      .prepare(
        `INSERT INTO admin_users
         (id, name, email, role, status, invitation_token_hash, invitation_expires_at, created_at, updated_at)
         VALUES (?, ?, ?, 'member', 'invited', NULL, ?, ?, ?)`,
      )
      .bind(account.id, input.name, email, expiresAt, now, now)
      .run();
  } else if (account.role === "member" && account.status !== "active") {
    // A pending or revoked member sign-in gets a fresh seven-day window.
    await db
      .prepare(
        `UPDATE admin_users SET status = CASE WHEN external_user_id IS NULL THEN 'invited' ELSE 'active' END,
           invitation_expires_at = CASE WHEN external_user_id IS NULL THEN ? ELSE NULL END, updated_at = ?
         WHERE id = ? AND role = 'member'`,
      )
      .bind(expiresAt, now, account.id)
      .run();
    account.status = account.external_user_id ? "active" : "invited";
  }
  await db
    .prepare("UPDATE team_members SET account_id = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?")
    .bind(account.id, now, input.teamMemberId)
    .run();

  if (account.status === "active") {
    return {
      ok: true,
      emailed: false,
      message: "That person already has an active sign-in, so the profile is now linked to it. They can edit it from the account page.",
    };
  }
  if (!accountUrl) {
    return {
      ok: true,
      emailed: false,
      message: "Sign-in created, but no email was sent because the site address is not configured. Ask them to open /account on the website and sign in with that email address within seven days.",
    };
  }
  await queueEmail({
    template: "member-invitation",
    to: [email],
    data: { name: input.name, invitationUrl: accountUrl, expiresAt: new Date(expiresAt).toISOString() },
  });
  return { ok: true, emailed: true, message: "Invitation queued. They have seven days to sign in with that email address." };
}

export type AcceptedApplicant = {
  id: string;
  name: string;
  email: string;
  university: string;
  division: string;
};

/**
 * Turns an accepted applicant into a hidden team profile and invites them to
 * finish it. Only the name, division and university are copied; the profile
 * must not depend on the applicant record, which the retention policy deletes.
 */
export async function createProfileForAcceptedApplicant(
  applicant: AcceptedApplicant,
): Promise<{ teamMemberId: string; created: boolean; invitation: MemberInvitationResult }> {
  const db = database();
  const now = Date.now();
  let teamMemberId = (
    await db.prepare("SELECT id FROM team_members WHERE applicant_id = ? LIMIT 1").bind(applicant.id).first<{ id: string }>()
  )?.id;
  const created = !teamMemberId;
  if (!teamMemberId) {
    teamMemberId = createId("team");
    const university = resolveUniversityInput(applicant.university.slice(0, 160), "", "");
    const division = isTeamDivision(applicant.division) ? applicant.division : null;
    await db
      .prepare(
        `INSERT INTO team_members
         (id, name, role, group_name, biography, display_order, active, stage, division,
          university, applicant_id, joined_at, created_at, updated_at)
         SELECT ?, ?, ?, ?, '', COALESCE(MAX(display_order), -1) + 1, 1, 'current', ?, ?, ?, ?, ?, ?
         FROM team_members WHERE group_name = ?`,
      )
      .bind(
        teamMemberId,
        applicant.name.slice(0, 120),
        newMemberRole(division),
        NEW_MEMBER_GROUP,
        division,
        university.ok ? university.university : null,
        applicant.id,
        now,
        now,
        now,
        NEW_MEMBER_GROUP,
      )
      .run();
  }
  const invitation = await issueMemberInvitation({
    teamMemberId,
    name: applicant.name.slice(0, 120),
    email: applicant.email,
  });
  return { teamMemberId, created, invitation };
}

/**
 * Undoes an acceptance. A profile nobody has used yet (never published, and
 * the person has not signed in) is removed with its pending invitation.
 * Anything further along is left for an administrator on the Team screen.
 */
export async function withdrawUnpublishedProfile(applicantId: string): Promise<"removed" | "kept" | "none"> {
  const db = database();
  const member = await db
    .prepare(
      `SELECT team.id, team.account_id, team.consent_at, team.photo_key, account.status AS account_status,
              account.role AS account_role
       FROM team_members team LEFT JOIN admin_users account ON account.id = team.account_id
       WHERE team.applicant_id = ? LIMIT 1`,
    )
    .bind(applicantId)
    .first<{
      id: string;
      account_id: string | null;
      consent_at: number | null;
      photo_key: string | null;
      account_status: string | null;
      account_role: string | null;
    }>();
  if (!member) return "none";
  const untouched = member.account_id === null || (member.account_role === "member" && member.account_status === "invited");
  if (member.consent_at !== null || !untouched) return "kept";
  const removed = await db
    .prepare("DELETE FROM team_members WHERE id = ? AND consent_at IS NULL")
    .bind(member.id)
    .run();
  if ((removed.meta.changes ?? 0) !== 1) return "kept";
  const photoKey = member.photo_key ? managedTeamPhotoKey(member.photo_key) : null;
  if (photoKey) await privateFiles().delete(photoKey);
  if (member.account_id) {
    await db
      .prepare("DELETE FROM admin_users WHERE id = ? AND role = 'member' AND status = 'invited' AND external_user_id IS NULL")
      .bind(member.account_id)
      .run();
  }
  return "removed";
}
