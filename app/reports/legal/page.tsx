import type { Metadata } from "next";
import { PublicationCollectionPage } from "@/components/publications";
import {
  getLivePublicationFilters,
  parsePublicationSearchParams,
  searchLivePublishedPublications,
  type PublicationSearchParams,
} from "@/lib/publications";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Legal Reports",
  description:
    "Student analysis of the legal frameworks, contract terms and regulatory issues that affect M&A transactions.",
  alternates: { canonical: "/reports/legal" },
  openGraph: {
    title: "Legal Reports | M&A Watch",
    description: "Student analysis of the law and regulation behind M&A transactions.",
    type: "website",
    url: "/reports/legal",
  },
};

export default async function LegalReportsPage({
  searchParams,
}: {
  searchParams: Promise<PublicationSearchParams>;
}) {
  const parsed = parsePublicationSearchParams(await searchParams);
  const query = { ...parsed, type: undefined };
  const [result, filters] = await Promise.all([
    searchLivePublishedPublications({ ...query, type: "legal", pageSize: 6 }),
    getLivePublicationFilters("legal", query.q),
  ]);

  return (
    <PublicationCollectionPage
      activeType="legal"
      basePath="/reports/legal"
      eyebrow="Legal Reports"
      filters={filters}
      introduction="Our legal analysts look at the regulation, contract terms and legal risks that affect whether and how a deal goes ahead."
      query={query}
      result={result}
      title="The legal and regulatory side of M&A"
    />
  );
}
