/**
 * Advising firms (banks, law firms and other advisers) recorded against a
 * report. Names are free text entered by editors, so matching ignores case,
 * accents and surrounding whitespace.
 */
export const MAX_ADVISORS = 16;
export const MAX_ADVISOR_LENGTH = 120;

export function advisorKey(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("en-GB");
}

function cleanAdvisor(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

/** Accepts editor input separated by commas, semicolons or new lines. */
export function parseAdvisorList(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : typeof value === "string"
      ? value.split(/[,;\n]/)
      : [];
  const seen = new Set<string>();
  const advisors: string[] = [];
  for (const item of raw) {
    const advisor = cleanAdvisor(item).slice(0, MAX_ADVISOR_LENGTH);
    const key = advisorKey(advisor);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    advisors.push(advisor);
    if (advisors.length >= MAX_ADVISORS) break;
  }
  return advisors;
}

/** Reads the stored JSON array, discarding anything malformed. */
export function advisorsFromStored(value: unknown): string[] {
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    return parseAdvisorList(JSON.parse(value));
  } catch {
    return [];
  }
}

export function publicationHasAdvisor(
  advisors: readonly string[] | undefined,
  advisor: string | undefined,
): boolean {
  if (!advisor) return true;
  const key = advisorKey(advisor);
  return Boolean(advisors?.some((item) => advisorKey(item) === key));
}

/** Unique advisor names across publications, alphabetically. */
export function collectAdvisors(publications: readonly { advisors?: string[] }[]): string[] {
  const names = new Map<string, string>();
  for (const publication of publications) {
    for (const advisor of publication.advisors ?? []) {
      const key = advisorKey(advisor);
      if (key && !names.has(key)) names.set(key, advisor);
    }
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, "en-GB"));
}
