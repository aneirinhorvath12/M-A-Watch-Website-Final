import { getPublicTeamMembers, hasManagedTeamRecords } from "@/lib/public-content";
import {
  defaultTeamMembers,
  groupTeamMembers,
  withProfileSlugs,
  type TeamGroup,
  type TeamMemberProfile,
} from "@/lib/team-profiles";

export type TeamDirectoryMember = TeamMemberProfile & { slug: string };

/**
 * The public team in order of seniority, each member with a profile address.
 * Members added in the admin area replace the built-in list entirely.
 */
export async function getTeamDirectory(): Promise<TeamGroup<TeamDirectoryMember>[]> {
  const [records, hasManagedRecords] = await Promise.all([
    getPublicTeamMembers(),
    hasManagedTeamRecords(),
  ]);
  const members: TeamMemberProfile[] = hasManagedRecords
    ? records.map((member) => ({
        name: member.name,
        role: member.role,
        groupName: member.groupName,
        bio: member.biography || undefined,
        photoKey: member.photoKey,
        photoAlt: member.photoAlt,
        linkedInUrl: member.linkedInUrl,
        university: member.university,
      }))
    : defaultTeamMembers();
  // Addresses are assigned in display order so they match on every page.
  const ordered = groupTeamMembers(members).flatMap((group) => group.members);
  return groupTeamMembers(withProfileSlugs(ordered));
}

export async function getTeamMemberBySlug(slug: string): Promise<TeamDirectoryMember | undefined> {
  return (await getTeamDirectory())
    .flatMap((group) => group.members)
    .find((member) => member.slug === slug);
}
