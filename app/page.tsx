import type { Metadata } from "next";
import { DEAL_TICKER_LIMIT } from "@/components/site/brand-elements";
import { HomePageContent } from "@/components/site/home-page-content";
import { getLiveFeaturedPublications, getLivePublishedPublications } from "@/lib/publications";
import {
  getPublishedBasicContent,
  getPublishedHomepageEditorial,
  getPublicApplicationSettings,
} from "@/lib/public-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const content = await getPublishedHomepageEditorial();
  return {
    title: { absolute: content.seo.title },
    description: content.seo.description,
    alternates: { canonical: "/" },
  };
}

export default async function Home() {
  const [
    featured,
    published,
    heroContent,
    overviewContent,
    editorialContent,
    applicationSettings,
  ] = await Promise.all([
    getLiveFeaturedPublications(3),
    getLivePublishedPublications(),
    getPublishedBasicContent("homepage.hero"),
    getPublishedBasicContent("homepage.overview"),
    getPublishedHomepageEditorial(),
    getPublicApplicationSettings(),
  ]);

  return (
    <HomePageContent
      featured={featured}
      tickerPublications={published.slice(0, DEAL_TICKER_LIMIT)}
      heroContent={heroContent}
      overviewContent={overviewContent}
      editorialContent={editorialContent}
      applicationSettings={applicationSettings}
    />
  );
}
