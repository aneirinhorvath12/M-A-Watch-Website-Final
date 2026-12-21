import type { Metadata } from "next";
import { HomePageContent } from "@/components/site/home-page-content";
import { getHomeCatalogue } from "@/lib/publications";
import {
  getHomepageCopy,
  getPublicTeamMembers,
} from "@/lib/public-content";
import { mapUniversities } from "@/lib/universities";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { editorial: content } = await getHomepageCopy();
  return {
    title: { absolute: content.seo.title },
    description: content.seo.description,
    alternates: { canonical: "/" },
  };
}

export default async function Home() {
  const [
    published,
    copy,
    teamMembers,
  ] = await Promise.all([
    getHomeCatalogue(),
    getHomepageCopy(),
    getPublicTeamMembers(),
  ]);

  return (
    <HomePageContent
      published={published}
      heroContent={copy.hero}
      overviewContent={copy.overview}
      editorialContent={copy.editorial}
      universities={mapUniversities(teamMembers.filter((member) => member.showOnMap))}
    />
  );
}
