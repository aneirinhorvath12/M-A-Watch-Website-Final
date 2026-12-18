/**
 * Pure helpers shared by the team directory and the individual profile pages.
 * Nothing here touches the database, so it can be tested directly.
 */

export type TeamMemberProfile = {
  name: string;
  role: string;
  groupName: string;
  bio?: string;
  photoKey?: string;
  photoAlt?: string;
  linkedInUrl?: string;
  university?: string;
};

export type TeamGroup<T> = {
  name: string;
  members: T[];
};

/**
 * Sections in order of seniority, shown until team members are added in the
 * admin area. Add names to a group to show it; groups with no members are
 * hidden.
 */
export const DEFAULT_TEAM_GROUPS: TeamGroup<Omit<TeamMemberProfile, "groupName">>[] = [
  {
    name: "Founding members",
    members: [
      { name: "Aneirin Horvath", role: "Co-Founder" },
      { name: "Alp Lester", role: "Co-Founder" },
      { name: "Jack Hulford-Funnell", role: "Co-Founder" },
      { name: "Meriel Horvath", role: "Co-Founder" },
      { name: "Alina Vyas", role: "Co-Founder" },
    ],
  },
  {
    name: "Managing Director",
    members: [{ name: "Arwel Horvath", role: "Managing Director" }],
  },
  {
    name: "Senior Vice Presidents",
    members: [
      { name: "Shaun Johnson", role: "Senior Vice President Law", linkedInUrl: "https://www.linkedin.com/in/shaun-johnson-b33100250/" },
      { name: "Rishi Samant", role: "Senior Vice President Law", linkedInUrl: "https://www.linkedin.com/in/rishi-samant-b6a293243/" },
      { name: "John Colman", role: "Senior Vice President Finance" },
      { name: "Seb Lama", role: "Senior Vice President Finance" },
      { name: "Jack Wilson", role: "Senior Vice President Markets", linkedInUrl: "https://www.linkedin.com/in/jack-wilson-6aber326/" },
      { name: "Krish Kothari", role: "Senior Vice President Markets" },
    ],
  },
  {
    name: "Vice Presidents",
    members: [
      { name: "Drasti Vala", role: "Vice President Finance", linkedInUrl: "https://www.linkedin.com/in/drasti-v/" },
      { name: "Samuel Bral", role: "Vice President Finance", linkedInUrl: "https://www.linkedin.com/in/samuel-bral/" },
    ],
  },
  { name: "Team Leads", members: [] },
  { name: "Analysts", members: [] },
];

/**
 * Team members added in the admin area are shown in the same order of
 * seniority when their group name matches; other groups follow.
 */
const TEAM_GROUP_ORDER = DEFAULT_TEAM_GROUPS.map((group) => group.name.toLocaleLowerCase("en-GB"));

function groupRank(name: string): number {
  const index = TEAM_GROUP_ORDER.indexOf(name.trim().toLocaleLowerCase("en-GB"));
  return index === -1 ? TEAM_GROUP_ORDER.length : index;
}

export function defaultTeamMembers(): TeamMemberProfile[] {
  return DEFAULT_TEAM_GROUPS.flatMap((group) =>
    group.members.map((member) => ({ ...member, groupName: group.name })),
  );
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
