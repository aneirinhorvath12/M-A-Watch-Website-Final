import { cache } from "react";
import { getPublicTeamMembers, getPublicTeamNames } from "@/lib/public-content";
import { membershipYears } from "@/lib/team-lifecycle";
import {
  ALUMNI_GROUP_NAME,
  groupTeamMembers,
  profileLookup,
  withProfileSlugs,
  type TeamGroup,
  type TeamMemberProfile,
} from "@/lib/team-profiles";

export type TeamDirectoryMember = TeamMemberProfile & { slug: string };

/**
 * The public team in order of seniority, each member with a profile address,
 * followed by one Alumni group when there are alumni. Everything comes from
 * the team records; a person appears only once their consent is on record.
 */
export async function getTeamDirectory(): Promise<TeamGroup<TeamDirectoryMember>[]> {
  const records = await getPublicTeamMembers();
  const members: TeamMemberProfile[] = records.map((member) => ({
    name: member.name,
    role: member.role,
    groupName: member.groupName,
    bio: member.biography || undefined,
    photoKey: member.photoKey,
    photoAlt: member.photoAlt,
    linkedInUrl: member.linkedInUrl,
    university: member.university,
    stage: member.stage,
    years: membershipYears(member.joinedAt, member.leftAt) || undefined,
  }));
  const ordered = orderedProfiles(members);
  const currentWithSlugs = groupTeamMembers(ordered.filter((member) => member.stage === "current"));
  const alumniWithSlugs = ordered.filter((member) => member.stage === "alumni");
  return alumniWithSlugs.length
    ? [...currentWithSlugs, { name: ALUMNI_GROUP_NAME, members: alumniWithSlugs }]
    : currentWithSlugs;
}

export async function getTeamMemberBySlug(slug: string): Promise<TeamDirectoryMember | undefined> {
  return (await getTeamDirectory())
    .flatMap((group) => group.members)
    .find((member) => member.slug === slug);
}

function orderedProfiles<T extends Pick<TeamMemberProfile, "name" | "groupName" | "stage">>(members: T[]) {
  const current = groupTeamMembers(members.filter((member) => member.stage === "current"));
  const alumni = members
    .filter((member) => member.stage === "alumni")
    .sort((a, b) => a.name.localeCompare(b.name, "en-GB"));
  // Addresses are assigned in display order so they match on every page, and
  // current members come first so an alumnus never takes over a live address.
  return withProfileSlugs([...current.flatMap((group) => group.members), ...alumni]);
}

// Shared across all cards in a single render, never cached across requests.
const creditProfiles = cache(async () => profileLookup(orderedProfiles(await getPublicTeamNames())));

export async function creditSlugs(names: string[]) {
  return names.length ? names.map(await creditProfiles()) : [];
}
