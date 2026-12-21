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

export const advisorFields = ["financialAdvisors", "legalAdvisors", "otherAdvisors"] as const;
export type AdvisorGroups = Record<typeof advisorFields[number], string[]>;

// Pre-split catalogue only. Match exact known firm names, never the report's
// division or suffixes like LLP. Explicit editorial assignments always win.
const banks = new Set([
  "Allen & Company", "Bank of America", "Bank of America Merrill Lynch", "Barclays",
  "BDA Partners", "BNP Paribas", "BofA Securities", "Centerview Partners", "Citi",
  "Citigroup", "Crédit Agricole Corporate Investment Bank", "Credit Suisse", "CS First Boston",
  "Dillon Read", "Evercore", "Goldman Sachs", "Guggenheim Securities", "J.P. Morgan",
  "Jefferies", "Lazard", "Morgan Stanley", "PJT Partners", "Qatalyst Partners",
  "Robey Warshaw", "Rothschild", "TD Securities", "Tidal Partners", "UBS",
  "UBS Investment Bank", "Wells Fargo Securities",
].map(advisorKey));
const lawFirms = new Set([
  "Allen Overy Shearman Sterling", "AS&H", "Axinn", "Baker McKenzie", "Bonelli Erede Pappalardo",
  "Chiomenti", "Cleary Gottlieb Steen & Hamilton", "Clifford Chance", "Cooley", "Covington & Burling",
  "Cravath", "Davis Polk & Wardwell", "Debevoise & Plimpton", "DLA Piper", "Fenwick & West",
  "Freshfields", "Garrigues", "Gibson Dunn", "Goodwin Procter", "Hengeler Mueller",
  "Herbert Smith Freehills", "Kirkland & Ellis", "Latham & Watkins", "Linklaters", "Loyens & Loeff",
  "Nauta Dutilh", "Paul Hastings", "Paul Weiss", "Ropes & Gray", "Skadden", "Slaughter and May",
  "Sullivan & Cromwell", "Travers Smith", "Wachtell", "Wilmer Cutler Pickering Hale and Dorr",
].map(advisorKey));

export const advisorError = "Enter up to 16 firms per advisor field, with at most 120 characters per name.";

export function advisorGroupsFromStored(value: unknown): AdvisorGroups {
  const groups: AdvisorGroups = { financialAdvisors: [], legalAdvisors: [], otherAdvisors: [] };
  if (typeof value !== "string") return groups;
  try {
    const data = JSON.parse(value);
    if (Array.isArray(data)) {
      for (const name of parseAdvisorList(data)) {
        const key = advisorKey(name);
        const field = banks.has(key) ? "financialAdvisors" : lawFirms.has(key) ? "legalAdvisors" : "otherAdvisors";
        groups[field].push(name);
      }
    } else if (data && typeof data === "object") {
      for (const field of advisorFields) groups[field] = parseAdvisorList(data[field]);
    }
  } catch { /* malformed legacy data */ }
  return groups;
}

export function advisorDetails(value: unknown) {
  const groups = advisorGroupsFromStored(value);
  return { ...groups, advisors: [...new Set(advisorFields.flatMap(field => groups[field]))] };
}

export function advisorsFromStored(value: unknown) {
  return advisorDetails(value).advisors;
}

export function advisorInputs(value: unknown) {
  const groups = advisorGroupsFromStored(value);
  return {
    financialAdvisors: groups.financialAdvisors.join(", "),
    legalAdvisors: groups.legalAdvisors.join(", "),
    otherAdvisors: groups.otherAdvisors.join(", "),
  };
}

// A live autosave may contain just one field. Preserve the other roles and
// leave previous versions and untouched legacy arrays byte-for-byte intact.
export function updateAdvisors(stored: string, edits: Record<string, unknown>): string | null {
  const fields = advisorFields.filter(field => edits[field] !== undefined);
  if (edits.advisors !== undefined) {
    if (fields.length || typeof edits.advisors !== "string" || edits.advisors.length > 2000) return null;
    return JSON.stringify(parseAdvisorList(edits.advisors));
  }
  if (!fields.length) return stored;
  const groups = advisorGroupsFromStored(stored);
  for (const field of fields) {
    const raw = edits[field];
    if (typeof raw !== "string" || raw.length > 2000) return null;
    const names = raw.split(/[,;\n]/).map(cleanAdvisor).filter(Boolean);
    if (names.some(name => name.length > MAX_ADVISOR_LENGTH) ||
        new Set(names.map(advisorKey)).size > MAX_ADVISORS) return null;
    groups[field] = parseAdvisorList(names);
  }
  return JSON.stringify(groups);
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
export function collectAdvisors(
  publications: readonly (Partial<AdvisorGroups> & { advisors?: string[] })[],
  field: keyof AdvisorGroups | "advisors" = "advisors",
): string[] {
  const names = new Map<string, string>();
  for (const publication of publications) {
    for (const advisor of publication[field] ?? []) {
      const key = advisorKey(advisor);
      if (key && !names.has(key)) names.set(key, advisor);
    }
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, "en-GB"));
}
