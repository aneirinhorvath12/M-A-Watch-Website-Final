export const CREDIT_ROLES = {
  author: "Author",
  president: "Chapter president",
  editor: "Editor",
} as const;

export type Credit = {
  role: keyof typeof CREDIT_ROLES;
  name: string;
  chapter?: string;
};

export type Contributor = Credit & { role: "president" | "editor" };

export const MAX_CREDITS = 40;

// Authors remain the canonical byline used by search, social cards, team
// profiles and structured data. Only the additional roles use the new column.
export function parseCredits(input: unknown) {
  if (typeof input === "string") {
    try { input = JSON.parse(input); } catch { return null; }
  }
  if (!Array.isArray(input) || input.length > MAX_CREDITS) return null;
  const authors: string[] = [];
  const contributors: Contributor[] = [];
  const seen = new Set<string>();
  for (const row of input) {
    if (!row || typeof row !== "object") return null;
    const { role, name, chapter } = row;
    if (role !== "author" && role !== "president" && role !== "editor") return null;
    if (!validText(name, 254)) return null;
    if (chapter !== undefined && (role !== "president" || !validText(chapter, 180))) return null;
    const person = name.trim();
    const university = chapter?.trim();
    const key = JSON.stringify([role, person, university]).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (role === "author") authors.push(person);
    else contributors.push({ role, name: person, ...(university ? { chapter: university } : {}) });
  }
  return { authors, contributors };
}

function validText(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= limit &&
    !/[<>\u0000-\u001f]/.test(value);
}

export function contributorsFromStored(value: string | undefined): Contributor[] {
  return parseCredits(value)?.contributors ?? [];
}

export function reportCredits(authors: string[], contributors?: string): Credit[] {
  return [
    ...authors.map(name => ({ name, role: "author" as const })),
    ...contributorsFromStored(contributors),
  ];
}
