/**
 * Pure helpers shared by the team directory and the individual profile pages.
 * Nothing here touches the database, so it can be tested directly.
 */

import { TEAM_GROUP_NAMES, type TeamStage } from "@/lib/team-lifecycle";

/** Heading of the final section of the Team page. */
export const ALUMNI_GROUP_NAME = "Alumni";

export type TeamMemberProfile = {
  name: string;
  role: string;
  groupName: string;
  bio?: string;
  photoKey?: string;
  photoAlt?: string;
  linkedInUrl?: string;
  university?: string;
  stage: TeamStage;
  /** "2024 to 2026" and similar, when the dates are known. */
  years?: string;
};

export type TeamGroup<T> = {
  name: string;
  members: T[];
};

/**
 * Team members are shown in order of seniority when their group name matches
 * one of the standard sections; other groups follow.
 */
const TEAM_GROUP_ORDER = TEAM_GROUP_NAMES.map((name) => name.toLocaleLowerCase("en-GB"));

function groupRank(name: string): number {
  const index = TEAM_GROUP_ORDER.indexOf(name.trim().toLocaleLowerCase("en-GB"));
  return index === -1 ? TEAM_GROUP_ORDER.length : index;
}

/** Groups members by seniority. Members keep the order they arrive in. */
export function groupTeamMembers<T extends { groupName: string }>(members: T[]): TeamGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const member of members) {
    const list = groups.get(member.groupName) ?? [];
    list.push(member);
    groups.set(member.groupName, list);
  }
  return Array.from(groups, ([name, list]) => ({ name, members: list }))
    // Stable sort: groups outside the seniority order keep their stored order.
    .sort((a, b) => groupRank(a.name) - groupRank(b.name));
}

function plainWords(value: string): string[] {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLocaleLowerCase("en-GB")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function teamMemberSlug(name: string): string {
  return plainWords(name).join("-").slice(0, 80) || "member";
}

/**
 * Gives every member a unique profile address. A repeated name takes a
 * numbered suffix in list order, so the first holder keeps the plain address.
 */
export function withProfileSlugs<T extends { name: string }>(members: T[]): (T & { slug: string })[] {
  const taken = new Set<string>();
  return members.map((member) => {
    const base = teamMemberSlug(member.name);
    let slug = base;
    for (let suffix = 2; taken.has(slug); suffix += 1) slug = `${base}-${suffix}`;
    taken.add(slug);
    return { ...member, slug };
  });
}

/**
 * Reports store authors as names rather than links to team records, so a
 * member's work is every report crediting the same name.
 */
export function publicationsByMember<T extends { authors: string[] }>(name: string, publications: T[]): T[] {
  const wanted = plainWords(name).join(" ");
  if (!wanted) return [];
  return publications.filter((publication) =>
    publication.authors.some((author) => plainWords(author).join(" ") === wanted),
  );
}
