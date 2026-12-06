import type { Publication } from "./types";

/**
 * Industry Watch taxonomy, modelled on investment-bank coverage groups. The
 * slug is stored on each publication (`publications.industry`) and used in
 * page anchors, so existing slugs must not be renamed once reports use them.
 */
export const INDUSTRIES = [
  {
    slug: "technology",
    label: "Technology",
    description: "Software, semiconductors, AI infrastructure, hardware and IT services.",
  },
  {
    slug: "media-telecoms",
    label: "Media & Telecoms",
    description: "Entertainment, gaming, publishing, advertising, networks and connectivity.",
  },
  {
    slug: "consumer-retail",
    label: "Consumer & Retail",
    description: "Food and beverage, consumer brands, retail and leisure.",
  },
  {
    slug: "healthcare",
    label: "Healthcare",
    description: "Pharmaceuticals, biotechnology, medical technology and healthcare services.",
  },
  {
    slug: "financial-institutions",
    label: "Financial Institutions",
    description: "Banks, insurers, asset managers, payments and fintech.",
  },
  {
    slug: "energy-resources",
    label: "Energy & Natural Resources",
    description: "Oil and gas, power, renewables, utilities, mining and chemicals.",
  },
  {
    slug: "industrials",
    label: "Industrials",
    description: "Aerospace and defence, manufacturing, transport and business services.",
  },
  {
    slug: "real-estate-infrastructure",
    label: "Real Estate & Infrastructure",
    description: "Property, construction and long-life infrastructure assets.",
  },
  {
    slug: "cross-sector",
    label: "Cross-sector & Macro",
    description: "Regulation, legal themes and market conditions that cut across industries.",
  },
] as const;

export type IndustrySlug = (typeof INDUSTRIES)[number]["slug"];

export type IndustryDefinition = (typeof INDUSTRIES)[number];

/** Group for Strategic and Legal reports that have not been classified yet. */
export const UNCLASSIFIED_INDUSTRY = {
  slug: "other",
  label: "Other reports",
  description: "Reports awaiting an industry classification.",
} as const;

const INDUSTRY_SLUGS = new Set<string>(INDUSTRIES.map((industry) => industry.slug));

export function isIndustrySlug(value: unknown): value is IndustrySlug {
  return typeof value === "string" && INDUSTRY_SLUGS.has(value);
}

/** Reads a stored or submitted value, discarding anything outside the taxonomy. */
export function industryFromStored(value: unknown): IndustrySlug | undefined {
  return isIndustrySlug(value) ? value : undefined;
}

export function getIndustryLabel(slug: IndustrySlug): string {
  return INDUSTRIES.find((industry) => industry.slug === slug)?.label ?? slug;
}

/**
 * Markets briefings describe conditions across asset classes, so an
 * unclassified issue belongs with cross-sector and macro coverage rather than
 * with reports that are simply missing a classification.
 */
export function resolvePublicationIndustry(publication: Publication): IndustrySlug | undefined {
  return publication.industry ?? (publication.type === "markets" ? "cross-sector" : undefined);
}

export interface IndustryGroup {
  slug: string;
  label: string;
  description: string;
  publications: Publication[];
}

/**
 * Groups publications in taxonomy order, preserving the incoming order within
 * each group. Empty industries are omitted; unclassified reports come last.
 */
export function groupPublicationsByIndustry(publications: readonly Publication[]): IndustryGroup[] {
  const buckets = new Map<string, Publication[]>();
  for (const publication of publications) {
    const key = resolvePublicationIndustry(publication) ?? UNCLASSIFIED_INDUSTRY.slug;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(publication);
    else buckets.set(key, [publication]);
  }
  return [...INDUSTRIES, UNCLASSIFIED_INDUSTRY]
    .filter((industry) => buckets.has(industry.slug))
    .map((industry) => ({
      slug: industry.slug,
      label: industry.label,
      description: industry.description,
      publications: buckets.get(industry.slug) ?? [],
    }));
}
