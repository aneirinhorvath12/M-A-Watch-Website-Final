# Applicant to team member to alumni

## Why

The Team page was a list written into the source, shown only while the team
table was empty. Keeping it current meant editing code or retyping people into
the admin form. The goal is one pipeline: an administrator moves a person
through stages and the public site follows.

## Goals

- Accepting an applicant creates their team profile with no retyping.
- Nobody appears publicly without consent that is on record.
- Team members can maintain their own biography, photograph and LinkedIn.
- Moving someone to alumni is one action, and alumni stay credited.

Non-goals: emailing applicants about decisions, approval queues for member
edits, new profile fields beyond those that already exist.

Anti-goal: a member sign-in must never reach applicant data, reports,
analytics or anyone else's profile.

## Approaches considered

1. **Publish on acceptance.** Simplest, but puts a person on a public page
   before they have agreed. Rejected by the owner.
2. **Administrator records consent.** Works, but every acceptance leaves an
   administrator chasing a reply.
3. **The member consents themselves (chosen).** Acceptance creates a private
   profile and invites the person to a Member account. Their own "Show me on
   the public Team page" switch is the consent. Administrators can still record
   consent on someone's behalf, which is logged under their name.

## Design

- `team_members` gains `stage` (current, alumni), `consent_at`, `consent_by`,
  `account_id`, `applicant_id`, `division`, `joined_at`, `left_at`
  (migration 0010). A profile is public only when `active = 1` and
  `consent_at` is set; `active` remains the administrator's hide switch.
- `admin_users.role` gains `member`. `getAdminActor()` refuses members, so
  every existing administrative check excludes them without change.
  `getAccountActor()` is used only for a member's own profile.
- Moving an applicant to Accepted copies name, division and university into a
  new private profile (group Analysts) and queues a `member-invitation` email.
  Moving them away from Accepted removes a profile nobody has used; one that
  is published or signed in to is left for the Team screen.
- The profile never depends on the applicant row, which the retention policy
  deletes. `applicant_id` is a plain value, not a foreign key.
- `/account` is the member's page. `PATCH /api/account/profile` finds the
  profile through the signed-in account, never a request value.
- `POST /api/admin/team/[id]/lifecycle` handles consent, alumni, invitations
  and revoking a sign-in.
- The public Team page and profile pages read only from the table. The
  migration loads the people who were previously in the source, once, into an
  empty table, and grandfathers consent for rows that already existed.
- Alumni are a list after the current team, keep their profile page, and do
  not count as dots on the university map.

## Calls made while building

- A member's edits go live immediately and are written to the audit history.
- Member sign-ins are managed on the Team screen and are not listed under
  User accounts.
- Sign-in uses the hosting platform's identity, matched by email address, so
  the invited person must sign in with the address the invitation went to.
