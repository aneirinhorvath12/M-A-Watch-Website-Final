import type { Metadata } from "next";
import { HomePageContent } from "@/components/site/home-page-content";
import { getLivePublishedPublications } from "@/lib/publications";
import {
  getPublishedBasicContent,
  getPublishedHomepageEditorial,
  getPublicTeamMembers,
} from "@/lib/public-content";
import { mapUniversities } from "@/lib/universities";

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
    teamMembers,
  ] = await Promise.all([
    getLivePublishedPublications(),
    getPublishedBasicContent("homepage.hero"),
    getPublishedBasicContent("homepage.overview"),
    getPublishedHomepageEditorial(),
    getPublicTeamMembers(),
  ]);

  return (
    <HomePageContent
      published={published}
      heroContent={heroContent}
      overviewContent={overviewContent}
      editorialContent={editorialContent}
      universities={mapUniversities(teamMembers.filter((member) => member.showOnMap))}
    />
  );
}
