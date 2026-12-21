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
  title: "Strategic Deal Reports",
  description:
    "Read student-led analysis of transaction rationale, valuation, execution and value creation.",
  alternates: { canonical: "/reports/strategic" },
  openGraph: {
    title: "Strategic Deal Reports | M&A Watch",
    description: "Student analysis of the strategy and valuation behind major transactions.",
    type: "website",
    url: "/reports/strategic",
  },
};

export default async function StrategicReportsPage({
  searchParams,
}: {
  searchParams: Promise<PublicationSearchParams>;
}) {
  const parsed = parsePublicationSearchParams(await searchParams);
  const query = { ...parsed, type: undefined };
  const [result, filters] = await Promise.all([
    searchLivePublishedPublications({ ...query, type: "strategic", pageSize: 6 }),
    getLivePublicationFilters("strategic", query.q),
  ]);

  return (
    <PublicationCollectionPage
      activeType="strategic"
      basePath="/reports/strategic"
      eyebrow="Strategic Deal Reports"
      filters={filters}
      introduction="Each report looks at why the buyer wanted the deal, how it was valued and financed, and what has to go right for it to pay off."
      query={query}
      result={result}
      title="The strategy, valuation and structure of major deals"
    />
  );
}
