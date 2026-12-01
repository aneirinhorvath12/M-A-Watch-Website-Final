import type { Metadata } from "next";
import { IndustryWatchPage } from "@/components/publications";
import {
  getLivePublishedPublications,
  groupPublicationsByIndustry,
  parsePublicationSearchParams,
  type PublicationSearchParams,
} from "@/lib/publications";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Industry Watch",
  description:
    "Explore M&A Watch Strategic Deal Reports, Legal Reports and Markets briefings grouped by industry.",
  alternates: { canonical: "/reports/industry" },
  openGraph: {
    title: "Industry Watch | M&A Watch",
    description: "Student-led deal, legal and markets research, organised by industry.",
    type: "website",
    url: "/reports/industry",
  },
};

export default async function IndustryWatchRoute({
  searchParams,
}: {
  searchParams: Promise<PublicationSearchParams>;
}) {
  const { type } = parsePublicationSearchParams(await searchParams);
  const publications = await getLivePublishedPublications(type);
  return <IndustryWatchPage activeType={type} groups={groupPublicationsByIndustry(publications)} />;
}
