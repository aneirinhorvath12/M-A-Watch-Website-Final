/**
 * Pure rules for the path from applicant to team member to alumni. Nothing
 * here touches the database, so it can be tested directly.
 */

export const TEAM_STAGES = ["current", "alumni"] as const;
export type TeamStage = (typeof TEAM_STAGES)[number];

export const TEAM_DIVISIONS = ["finance", "law", "markets"] as const;
export type TeamDivision = (typeof TEAM_DIVISIONS)[number];

/** Sections of the public Team page, most senior first. */
export const TEAM_GROUP_NAMES = [
  "Founding members",
  "Managing Director",
  "Senior Vice Presidents",
  "Vice Presidents",
  "Team Leads",
  "Analysts",
] as const;

/** The group and title an accepted applicant starts with. */
export const NEW_MEMBER_GROUP = "Analysts";

export const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

const DIVISION_LABELS: Record<TeamDivision, string> = {
  finance: "Finance",
  law: "Law",
  markets: "Markets",
};

export function isTeamDivision(value: unknown): value is TeamDivision {
  return typeof value === "string" && (TEAM_DIVISIONS as readonly string[]).includes(value);
}

export function isTeamStage(value: unknown): value is TeamStage {
  return typeof value === "string" && (TEAM_STAGES as readonly string[]).includes(value);
}

export function newMemberRole(division: unknown): string {
  return isTeamDivision(division) ? `Analyst, ${DIVISION_LABELS[division]}` : "Analyst";
}

export type TeamLifecycleInput = {
  active: boolean;
  stage: TeamStage;
  consentAt: number | null;
  /** Status of the member's own sign-in, when one has been issued. */
  accountStatus: "invited" | "active" | "disabled" | null;
};

/**
 * Where a profile sits for administrators. Exactly one applies:
 * hidden beats everything, then missing consent, then the public stage.
 */
export type TeamLifecycleState = "hidden" | "invited" | "awaiting_consent" | "live" | "alumni";

export function teamLifecycleState(member: TeamLifecycleInput): TeamLifecycleState {
  if (!member.active) return "hidden";
  if (member.consentAt === null) {
    return member.accountStatus === "invited" ? "invited" : "awaiting_consent";
  }
  return member.stage === "alumni" ? "alumni" : "live";
}

/** A profile is public only when it is active and consent is on record. */
export function isPubliclyVisible(member: Pick<TeamLifecycleInput, "active" | "consentAt">): boolean {
  return member.active && member.consentAt !== null;
}

export const TEAM_LIFECYCLE_LABELS: Record<TeamLifecycleState, string> = {
  invited: "Invited",
  awaiting_consent: "Awaiting consent",
  live: "Live",
  alumni: "Alumni",
  hidden: "Hidden",
};

/** "2024 to 2026", "Since 2025" and so on, or nothing when no year is known. */
export function membershipYears(joinedAt: number | null | undefined, leftAt: number | null | undefined): string {
  const year = (value: number | null | undefined) =>
    typeof value === "number" && Number.isFinite(value) ? new Date(value).getUTCFullYear() : null;
  const joined = year(joinedAt);
  const left = year(leftAt);
  if (joined && left) return joined === left ? String(joined) : `${joined} to ${left}`;
  if (left) return `Until ${left}`;
  if (joined) return `Since ${joined}`;
  return "";
}
