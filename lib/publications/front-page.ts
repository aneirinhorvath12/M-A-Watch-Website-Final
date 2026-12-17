import { getIndustryLabel, resolvePublicationIndustry } from "./industries";
import { getPublicationHref } from "./service";
import type { Publication } from "./types";

// Short cover lines and art direction from the editorial mockup. Only attach
// these to an existing published story. Never create a link from this list.
interface Feature {
  slug: string;
  headline: string;
  deck: string;
  sector: string;
  tag?: string;
  colours: [string, string];
  position: number;
  facts: [string, string][];
}

const picks: Feature[] = [
  {
    slug: "silver-lake-affinity-partners-and-saudi-arabia-pifs-55bn-acquistion-of-ea",
    headline: "The $55bn bid for Electronic Arts",
    deck: "A Saudi-led consortium offered $210 a share for EA. Can its sports franchises carry the debt?",
    sector: "Gaming", colours: ["#002c23", "#01563c"], position: 75,
    facts: [["Deal value", "$55bn"], ["Offer per share", "$210"], ["Premium", "25%"]],
  },
  {
    slug: "amds-4-9bn-acquisition-of-zt-systems",
    headline: "Why AMD bought ZT Systems",
    deck: "AMD spent $4.9bn on a server company and sold its factories. The engineers were the point.",
    sector: "Technology", colours: ["#45120d", "#a62816"], position: 69,
    facts: [["Deal value", "$4.9bn"], ["Base valuation", "$5.5bn"], ["Closed", "Mar 2025"]],
  },
  {
    slug: "celsiuss-1-8bn-acquisition-of-alani-nu",
    headline: "Celsius buys Alani Nu",
    deck: "The $1.8bn deal gives Celsius a new audience. How much can it change without losing that following?",
    sector: "Consumer & Retail", colours: ["#031e52", "#053985"], position: 74,
    facts: [["Headline price", "$1.8bn"], ["Net price", "$1.65bn"], ["Target savings", "$50m"]],
  },
  {
    slug: "pfizers-10bn-acquisition-of-metsera",
    headline: "Pfizer’s bid for Metsera",
    deck: "A rival bid from Novo Nordisk pushed Pfizer’s offer to as much as $10bn. What does Pfizer get for the premium?",
    sector: "Healthcare", colours: ["#31030f", "#650316"], position: 76,
    facts: [["Maximum value", "$10bn"], ["Cash per share", "$65.60"], ["Extra per share", "≤ $20.65"]],
  },
  {
    slug: "nintendos-acquisition-of-cri-middleware",
    headline: "Should Nintendo buy CRI Middleware?",
    deck: "More than 800 Nintendo titles already use CRI technology. We model what owning it might be worth.",
    tag: "Proposed transaction", sector: "Gaming", colours: ["#1b2438", "#67444d"], position: 87,
    facts: [["Modelled price", "¥9.57bn"], ["Premium", "25.6%"], ["EPS impact", "+1.85%"]],
  },
];

export function storyFor(report: Publication) {
  const pick = report.type === "strategic" ? picks.find(p => p.slug === report.slug) : undefined;
  const group = resolvePublicationIndustry(report);
  const section = { strategic: "Finance", legal: "Legal", markets: "Markets" }[report.type];
  return {
    href: getPublicationHref(report),
    title: pick?.headline ?? report.title,
    deck: pick?.deck || report.summary,
    sector: pick?.sector ?? (group ? getIndustryLabel(group) : section),
    tag: pick?.tag ?? (report.type === "strategic" ? "Deal analysis" : section),
    date: report.publicationDate,
    cover: report.cover,
    position: pick?.position ?? 72,
    colours: pick?.colours ?? ["#10161f", "#27394a"],
    facts: pick?.facts,
  };
}
export type Story = ReturnType<typeof storyFor>;

export function frontPage(reports: Publication[]) {
  const illustrated = reports.filter(report => report.cover);
  const priority = [
    ...illustrated.filter(report => report.featured),
    ...picks.flatMap(pick => illustrated.filter(report => report.type === "strategic" && report.slug === pick.slug)),
    ...illustrated,
  ];
  const leads = [...new Set(priority)].slice(0, 5);
  return [...new Set([...leads, ...reports])].map(storyFor);
}

export function excerpt(report: Publication) {
  const paragraphs: string[] = [];
  for (const block of report.body ?? []) {
    if (block.type === "references") break;
    if (block.type !== "paragraph") continue;
    const text = block.content.map(part => part.text).join("").trim();
    if (text.length < 90 || text === report.summary || /^https?:/i.test(text)) continue;
    paragraphs.push(text);
    if (paragraphs.join(" ").length >= 430 || paragraphs.length === 2) break;
  }
  const copy = paragraphs.join(" ");
  if (copy.length <= 540) return copy;
  const cut = copy.slice(0, 540);
  const stop = cut.lastIndexOf(". ");
  return stop > 240 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(" ")).trimEnd() + "…";
}
