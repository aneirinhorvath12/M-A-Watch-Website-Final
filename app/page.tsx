import type { Metadata } from "next";
import { HomePageContent } from "@/components/site/home-page-content";
import { getLivePublishedPublications } from "@/lib/publications";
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
    published,
    heroContent,
    overviewContent,
    editorialContent,
    applicationSettings,
  ] = await Promise.all([
    getLivePublishedPublications(),
    getPublishedBasicContent("homepage.hero"),
    getPublishedBasicContent("homepage.overview"),
    getPublishedHomepageEditorial(),
    getPublicApplicationSettings(),
  ]);

  return (
    <HomePageContent
      published={published}
      heroContent={heroContent}
      overviewContent={overviewContent}
      editorialContent={editorialContent}
      applicationSettings={applicationSettings}
    />
  );
}
