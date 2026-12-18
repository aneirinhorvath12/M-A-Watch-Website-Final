import type { MetadataRoute } from "next";
import { getLivePublishedPublications, getPublicationHref } from "@/lib/publications";
import { isTrainingVisible } from "@/lib/training-visibility";
import { getTeamDirectory } from "@/lib/team-directory";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mawatch.org";
  const now = new Date();
  const staticPages = ["", "/reports", "/reports/strategic", "/reports/legal", "/reports/industry", "/markets", "/apply", "/team", "/info", "/privacy", "/retention", "/terms", "/accessibility"];

  if (await isTrainingVisible()) staticPages.push("/training");

  return [
    ...staticPages.map((path) => ({
      url: `${base}${path}`,
      lastModified: now,
      changeFrequency: path === "" ? "weekly" as const : "monthly" as const,
      priority: path === "" ? 1 : path.includes("reports") || path === "/markets" ? 0.8 : 0.6,
    })),
    ...(await getTeamDirectory()).flatMap((group) => group.members).map((member) => ({
      url: `${base}/team/${member.slug}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
    ...(await getLivePublishedPublications()).map((publication) => ({
      url: `${base}${getPublicationHref(publication)}`,
      lastModified: new Date(publication.updatedAt),
      changeFrequency: "monthly" as const,
      priority: publication.featured ? 0.8 : 0.7,
    })),
  ];
}
