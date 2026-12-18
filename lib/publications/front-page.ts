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
  takeaway: string;
  facts: [string, string][];
}

const coverLines: Feature[] = [
  {
    slug: "silver-lake-affinity-partners-and-saudi-arabia-pifs-55bn-acquistion-of-ea",
    headline: "The $55bn bid for Electronic Arts",
    deck: "A Saudi-led consortium offered $210 a share for EA. Can its sports franchises carry the debt?",
    sector: "Gaming", colours: ["#002c23", "#01563c"], position: 75,
    takeaway: "EA’s buyers are counting on fans returning each season. With $18bn of debt expected at closing, EA will need to keep investing in its games while paying down that debt.",
    facts: [["Deal value", "$55bn"], ["Offer per share", "$210"], ["Premium", "25%"]],
  },
  {
    slug: "amds-4-9bn-acquisition-of-zt-systems",
    headline: "Why AMD bought ZT Systems",
    deck: "AMD spent $4.9bn on a server company and sold its factories. The engineers were the point.",
    sector: "Technology", colours: ["#45120d", "#a62816"], position: 69,
    takeaway: "ZT’s engineers design complete server racks for cloud customers. The test for AMD is how quickly those customers can put a new chip to work at scale.",
    facts: [["Deal value", "$4.9bn"], ["Base valuation", "$5.5bn"], ["Closed", "Mar 2025"]],
  },
  {
    slug: "celsiuss-1-8bn-acquisition-of-alani-nu",
    headline: "Celsius buys Alani Nu",
    deck: "The $1.8bn deal gives Celsius a new audience. How much can it change without losing that following?",
    sector: "Consumer & Retail", colours: ["#031e52", "#053985"], position: 74,
    takeaway: "PepsiCo’s network can get Alani Nu into more shops. Repeat purchases will show whether the brand can keep its following as distribution grows.",
    facts: [["Headline price", "$1.8bn"], ["Net price", "$1.65bn"], ["Target savings", "$50m"]],
  },
  {
    slug: "pfizers-10bn-acquisition-of-metsera",
    headline: "Pfizer’s bid for Metsera",
    deck: "A rival bid from Novo Nordisk pushed Pfizer’s offer to as much as $10bn. What does Pfizer get for the premium?",
    sector: "Healthcare", colours: ["#31030f", "#650316"], position: 76,
    takeaway: "Pfizer will pay most of the price upfront. The bet is that patients and doctors will switch treatments for the chance to go longer between injections.",
    facts: [["Maximum value", "$10bn"], ["Cash per share", "$65.60"], ["Extra per share", "≤ $20.65"]],
  },
  {
    slug: "nintendos-acquisition-of-cri-middleware",
    headline: "Should Nintendo buy CRI Middleware?",
    deck: "More than 800 Nintendo titles already use CRI technology. We model what owning it might be worth.",
    tag: "Proposed transaction", sector: "Gaming", colours: ["#1b2438", "#67444d"], position: 87,
    takeaway: "Licence savings alone would cover little of the modelled purchase price. The bigger question is whether Nintendo can keep CRI’s engineers and its outside customers.",
    facts: [["Modelled price", "¥9.57bn"], ["Premium", "25.6%"], ["EPS impact", "+1.85%"]],
  },
];

export function storyFor(report: Publication) {
  const pick = report.type === "strategic" ? coverLines.find(p => p.slug === report.slug) : undefined;
  const eaton = report.type === "legal" && report.slug === "eaton-corporations-9-5b-acquisition-of-boyd-thermal";
  const group = resolvePublicationIndustry(report);
  const section = { strategic: "Finance", legal: "Legal", markets: "Markets" }[report.type];
  return {
    href: getPublicationHref(report),
    type: report.type,
    title: pick?.headline ?? report.title,
    deck: pick?.deck || report.summary || (eaton
      ? "One supplier can now power a data centre and cool it. When does that convenience become a barrier to competition?"
      : ""),
    sector: pick?.sector ?? (group ? getIndustryLabel(group) : section),
    tag: pick?.tag ?? (report.type === "strategic" ? "Deal analysis" : section),
    date: report.publicationDate,
    cover: report.cover,
    position: pick?.position ?? (eaton ? 62 : 70),
    colours: pick?.colours ?? ["#10161f", "#27394a"],
    facts: pick?.facts ?? (eaton ? [["Agreed price", "$9.5bn"], ["Closed", "12 March 2026"]] : undefined),
    takeaway: pick?.takeaway,
  };
}
export type Story = ReturnType<typeof storyFor>;

export function frontPage(catalogue: Publication[]) {
  const reports = catalogue.filter(report => report.status === "published" && report.visibility === "enabled");
  // Feature one illustrated report per division. Cover copy never determines placement.
  const illustrated = reports.filter(report => report.cover).sort((a, b) =>
    Number(b.featured) - Number(a.featured) ||
    b.publicationDate.localeCompare(a.publicationDate) ||
    a.slug.localeCompare(b.slug)
  );
  const features = (["strategic", "legal", "markets"] as const).flatMap(type => {
    const report = illustrated.find(item => item.type === type);
    return report ? [storyFor(report)] : [];
  });
  return { features, stories: reports.map(storyFor) };
}

export function excerpt(report: Publication) {
  const paragraphs: string[] = [];
  const body = report.body ?? [];
  const end = body.findIndex(block => block.type === "references" || (
    block.type === "heading" && /^(references|sources|bibliography)$/i.test(block.content.map(p => p.text).join("").trim())
  ));
  const blocks = end < 0 ? body : body.slice(0, end);
  const overview = blocks.findIndex(block => block.type === "heading" &&
    /^(?:(deal|transaction) (overview|summary)|executive summary|the (acquisition|merger))$/i
      .test(block.content.map(p => p.text).join("").trim()));
  // A company biography often comes first. Prefer the report’s own deal section.
  for (const block of blocks.slice(overview + 1)) {
    if (block.type === "heading" && paragraphs.length) break;
    if (block.type !== "paragraph") continue;
    const text = block.content.map(part => part.text).join("").trim();
    if (text.length < 90 || text === report.summary || /^https?:/i.test(text)) continue;
    paragraphs.push(text);
    if (paragraphs.join(" ").length >= 430 || paragraphs.length === 2) break;
  }
  if (!paragraphs.length && overview > 0) return excerpt({ ...report, body: blocks.slice(0, overview) });
  const copy = paragraphs.join(" ");
  if (copy.length <= 540) return copy;
  const cut = copy.slice(0, 540);
  const stop = cut.lastIndexOf(". ");
  if (stop > 240) return cut.slice(0, stop + 1);
  const space = cut.lastIndexOf(" ");
  return cut.slice(0, space > 0 ? space : 539).trimEnd() + "…";
}
