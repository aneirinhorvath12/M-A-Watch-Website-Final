/**
 * Pure helpers shared by the team directory and the individual profile pages.
 * Nothing here touches the database, so it can be tested directly.
 */

import type { Credit, Contributor } from "@/lib/publications/credits";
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

// Slugs are truncated and ASCII-only. Match on the whole name instead, keeping
// non-Latin letters so two different names cannot collapse to the same suffix.
function creditKey(name: string) {
  return name.normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "")
    .toLocaleLowerCase("en-GB").replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();
}

// A name alone cannot distinguish namesakes, including current vs former members.
export function profileLookup(members: { name: string; slug: string }[]) {
  const index = new Map<string, string | null>();
  for (const member of members) {
    const key = creditKey(member.name);
    if (key) index.set(key, index.has(key) ? null : member.slug);
  }
  return (name: string) => index.get(creditKey(name)) ?? null;
}

type CreditedReport = { authors: string[]; contributors?: Contributor[] };

export function publicationsByMember<T extends CreditedReport>(name: string, publications: T[]) {
  const wanted = creditKey(name);
  if (!wanted) return [];
  return publications.flatMap(publication => {
    const roles = new Set<Credit["role"]>();
    if (publication.authors.some(author => creditKey(author) === wanted)) roles.add("author");
    for (const person of publication.contributors ?? []) {
      if (creditKey(person.name) === wanted) roles.add(person.role);
    }
    return roles.size ? [{ publication, roles: [...roles] }] : [];
  });
}
