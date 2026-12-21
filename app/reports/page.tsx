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
  title: "Reports",
  description:
    "Explore student-led Strategic Deal Reports, Legal Reports and Markets briefings from M&A Watch.",
  alternates: { canonical: "/reports" },
  openGraph: {
    title: "Reports | M&A Watch",
    description:
      "Strategic, legal and markets reports written by M&A Watch's student analysts.",
    type: "website",
    url: "/reports",
  },
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<PublicationSearchParams>;
}) {
  const query = parsePublicationSearchParams(await searchParams);
  const [result, filters] = await Promise.all([
    searchLivePublishedPublications({ ...query, pageSize: 6 }),
    getLivePublicationFilters(undefined, query.q),
  ]);

  return (
    <PublicationCollectionPage
      basePath="/reports"
      eyebrow="Reports"
      filters={filters}
      introduction="Every strategic, legal and markets report we have published. Use the filters to narrow the list."
      query={query}
      result={result}
      showTypeFilter
      title="All reports"
    />
  );
}
