/**
 * Options for the public application form, shared by the browser form, the
 * intake API, administrator views and notification emails. Values are what
 * is stored; labels are what applicants and administrators see.
 */

export const APPLICATION_DIVISIONS = [
  { value: "finance", label: "Finance" },
  { value: "law", label: "Legal" },
  { value: "markets", label: "Markets" },
] as const;

export type ApplicationDivision = (typeof APPLICATION_DIVISIONS)[number]["value"];

export const YEARS_TO_GRADUATION = [
  { value: 0, label: "0 (final year)" },
  { value: 1, label: "1 (penultimate year)" },
  { value: 2, label: "2" },
  { value: 3, label: "3" },
] as const;

export type YearsToGraduation = (typeof YEARS_TO_GRADUATION)[number]["value"];

/** Coverage groups Finance applicants rank, in the order shown on the form. */
export const FINANCE_INDUSTRIES = [
  { letter: "a", slug: "technology", label: "Technology" },
  { letter: "b", slug: "media-telecoms", label: "Media & Telecoms" },
  { letter: "c", slug: "energy-resources", label: "Energy & Natural Resources" },
  { letter: "d", slug: "industrials", label: "Industrials" },
  { letter: "e", slug: "consumer-retail", label: "Consumer & Retail" },
  { letter: "f", slug: "healthcare", label: "Healthcare" },
  { letter: "g", slug: "financial-institutions", label: "FIG (Financial Institutions)" },
  { letter: "h", slug: "real-estate", label: "Real Estate" },
] as const;

export type FinanceIndustry = (typeof FINANCE_INDUSTRIES)[number]["slug"];

export const MAX_TEAM_LEAD_PREFERENCE_LENGTH = 300;

export const INDUSTRY_RANKING_ERROR =
  "Rank every industry from 1 to 8, using each number once.";

export function industryRankFieldName(slug: FinanceIndustry): string {
  return `industryRank-${slug}`;
}

function isDivision(value: unknown): value is ApplicationDivision {
  return APPLICATION_DIVISIONS.some((division) => division.value === value);
}

/** Known divisions only, de-duplicated, in form order (Finance, Legal, Markets). */
export function parseDivisions(values: readonly unknown[]): ApplicationDivision[] {
  const chosen = new Set(
    values
      .map((value) => (typeof value === "string" ? value.trim().toLowerCase() : value))
      .filter(isDivision),
  );
  return APPLICATION_DIVISIONS.map((division) => division.value).filter((value) => chosen.has(value));
}

export function divisionLabel(value: string): string {
  return APPLICATION_DIVISIONS.find((division) => division.value === value)?.label ?? value;
}

/** "Finance", "Finance and Markets", "Finance, Legal and Markets". */
export function formatDivisions(values: readonly string[]): string {
  const labels = values.map(divisionLabel);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

/** Stored divisions, falling back to the single primary division of older records. */
export function storedDivisions(value: unknown, primary: string): ApplicationDivision[] {
  let parsed: unknown = [];
  try {
    parsed = typeof value === "string" ? JSON.parse(value) : [];
  } catch {
    parsed = [];
  }
  const divisions = parseDivisions(Array.isArray(parsed) ? parsed : []);
  return divisions.length ? divisions : parseDivisions([primary]);
}

export function parseYearsToGraduation(value: unknown): YearsToGraduation | null {
  const text = typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
  const match = YEARS_TO_GRADUATION.find((option) => String(option.value) === text);
  return match ? match.value : null;
}

export function yearsToGraduationLabel(value: number | null | undefined): string {
  return YEARS_TO_GRADUATION.find((option) => option.value === value)?.label ?? "Not provided";
}

/**
 * Reads one rank (1–8) per industry and returns the industries in preference
 * order, or null unless every industry has a distinct rank.
 */
export function parseIndustryRanking(
  readRank: (fieldName: string) => unknown,
): FinanceIndustry[] | null {
  const byRank = new Map<number, FinanceIndustry>();
  for (const industry of FINANCE_INDUSTRIES) {
    const raw = readRank(industryRankFieldName(industry.slug));
    const rank = Number(typeof raw === "string" ? raw.trim() : raw);
    if (!Number.isInteger(rank) || rank < 1 || rank > FINANCE_INDUSTRIES.length || byRank.has(rank)) {
      return null;
    }
    byRank.set(rank, industry.slug);
  }
  return [...byRank.entries()].sort(([a], [b]) => a - b).map(([, slug]) => slug);
}

export function storedIndustryPreferences(value: unknown): FinanceIndustry[] {
  try {
    const parsed: unknown = typeof value === "string" ? JSON.parse(value) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((slug): slug is FinanceIndustry =>
      FINANCE_INDUSTRIES.some((industry) => industry.slug === slug),
    );
  } catch {
    return [];
  }
}

export function financeIndustryLabel(slug: string): string {
  return FINANCE_INDUSTRIES.find((industry) => industry.slug === slug)?.label ?? slug;
}
