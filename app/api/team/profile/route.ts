import { formatPublicationDate, getProfileCatalogue } from "@/lib/publications";
import { storyFor } from "@/lib/publications/front-page";
import { getTeamDirectory } from "@/lib/team-directory";
import { profileLookup, publicationsByMember } from "@/lib/team-profiles";
import { findKnownUniversity } from "@/lib/universities";

export const dynamic = "force-dynamic";

async function publishedWork(name: string) {
  try {
    return publicationsByMember(name, await getProfileCatalogue());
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
  const members = slug ? (await getTeamDirectory()).flatMap(group => group.members) : [];
  const member = members.find(person => person.slug === slug);
  const headers = { "Cache-Control": "no-store" };
  if (!member) return new Response(null, { status: 404, headers });

  const credits = profileLookup(members)(member.name) === slug ? await publishedWork(member.name) : [];
  const authored = credits.filter(item => item.roles.includes("author")).map(item => item.publication);
  const deals = authored.filter((publication) => publication.type !== "markets");
  const markets = authored.filter((publication) => publication.type === "markets");
  const details: { label: string; value: string }[] = [
    { label: member.stage === "alumni" ? "Last role" : "Role", value: member.role },
    { label: "Team", value: member.stage === "alumni" ? "Alumni" : member.groupName },
    ...(member.university ? [{ label: "University", value: universityLabel(member.university) }] : []),
    ...(member.years ? [{ label: "At M&A Watch", value: member.years }] : []),
    ...(authored.length
      ? [
          {
            label: "Published",
            value: [
              deals.length ? countLabel(deals.length, "deal report", "deal reports") : "",
              markets.length ? countLabel(markets.length, "markets issue", "markets issues") : "",
            ].filter(Boolean).join(", "),
          },
          { label: "Latest", value: formatPublicationDate(authored[0].publicationDate) },
        ]
      : []),
  ];
  const work = credits.map(({ publication, roles }) => ({ ...storyFor(publication), roles }));
  return Response.json({ member, details, work }, { headers });
}
