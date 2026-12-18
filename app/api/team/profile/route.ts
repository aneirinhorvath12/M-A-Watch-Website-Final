import { formatPublicationDate, getLivePublishedPublications, type Publication } from "@/lib/publications";
import { storyFor } from "@/lib/publications/front-page";
import { getTeamMemberBySlug } from "@/lib/team-directory";
import { publicationsByMember } from "@/lib/team-profiles";
import { findKnownUniversity } from "@/lib/universities";

export const dynamic = "force-dynamic";

async function publishedWork(name: string): Promise<Publication[]> {
  try {
    return publicationsByMember(name, await getLivePublishedPublications());
  } catch {
    // The profile still shows the person when research cannot be loaded.
    return [];
  }
}

/** Adds the city and country when the university is one the site knows. */
function universityLabel(name: string): string {
  const known = findKnownUniversity(name);
  if (!known) return name;
  const place = known.name.includes(known.city) ? known.country : `${known.city}, ${known.country}`;
  return `${known.name}, ${place}`;
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get("slug");
  const member = slug && await getTeamMemberBySlug(slug);
  const headers = { "Cache-Control": "no-store" };
  if (!member) return new Response(null, { status: 404, headers });

  const work = await publishedWork(member.name);
  const deals = work.filter((publication) => publication.type !== "markets");
  const markets = work.filter((publication) => publication.type === "markets");
  const details: { label: string; value: string }[] = [
    { label: member.stage === "alumni" ? "Last role" : "Role", value: member.role },
    { label: "Team", value: member.stage === "alumni" ? "Alumni" : member.groupName },
    ...(member.university ? [{ label: "University", value: universityLabel(member.university) }] : []),
    ...(member.years ? [{ label: "At M&A Watch", value: member.years }] : []),
    ...(work.length
      ? [
          {
            label: "Published",
            value: [
              deals.length ? countLabel(deals.length, "deal report", "deal reports") : "",
              markets.length ? countLabel(markets.length, "markets issue", "markets issues") : "",
            ].filter(Boolean).join(", "),
          },
          { label: "Latest", value: formatPublicationDate(work[0].publicationDate) },
        ]
      : []),
  ];
  return Response.json({ member, details, work: work.map(storyFor) }, { headers });
}
