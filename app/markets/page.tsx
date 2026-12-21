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
  title: "Markets",
  description:
    "Monthly M&A Watch briefings on the economy and financial markets, and what they mean for dealmaking.",
  alternates: { canonical: "/markets" },
  openGraph: {
    title: "Markets | M&A Watch",
    description: "Monthly student-led perspectives on macro and global markets.",
    type: "website",
    url: "/markets",
  },
};

export default async function MarketsPage({
  searchParams,
}: {
  searchParams: Promise<PublicationSearchParams>;
}) {
  const parsed = parsePublicationSearchParams(await searchParams);
  const query = { ...parsed, type: undefined, by: undefined };
  const [result, filters] = await Promise.all([
    searchLivePublishedPublications({ ...query, type: "markets", pageSize: 6 }),
    getLivePublicationFilters("markets", query.q),
  ]);

  return (
    <PublicationCollectionPage
      activeType="markets"
      basePath="/markets"
      eyebrow="Markets"
      filters={filters}
      introduction="Our Markets team covers the economic news and moves across asset classes that affect companies, investors and dealmaking."
      query={query}
      result={result}
      showAttributionFilter={false}
      title="Monthly briefings on global markets"
    />
  );
}
