import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicationCard } from "@/components/publications/PublicationCard";
import publicationStyles from "@/components/publications/publications.module.css";
import {
  formatPublicationDate,
  getLivePublishedPublications,
  type Publication,
} from "@/lib/publications";
import { getTeamMemberBySlug } from "@/lib/team-directory";
import { publicationsByMember } from "@/lib/team-profiles";
import { findKnownUniversity } from "@/lib/universities";

export const dynamic = "force-dynamic";

type ProfilePageProps = { params: Promise<{ slug: string }> };

async function publishedWork(name: string): Promise<Publication[]> {
  try {
    return publicationsByMember(name, await getLivePublishedPublications());
  } catch {
    // The profile still shows the person when research cannot be loaded.
    return [];
  }
}

export async function generateMetadata({ params }: ProfilePageProps): Promise<Metadata> {
  const { slug } = await params;
  const member = await getTeamMemberBySlug(slug);
  if (!member) return { title: "Team member not found", robots: { index: false, follow: false } };
  const description = member.bio || `${member.name}, ${member.role} at M&A Watch.`;
  const canonical = `/team/${member.slug}`;
  return {
    title: member.name,
    description,
    alternates: { canonical },
    openGraph: { title: member.name, description, type: "profile", url: canonical },
  };
}

/** Adds the city and country when the university is one the site knows. */
function universityLabel(name: string): string {
  const known = findKnownUniversity(name);
  if (!known) return name;
  const place = known.name.includes(known.city) ? known.country : `${known.city}, ${known.country}`;
  return `${known.name}, ${place}`;
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return [words[0], words.length > 1 ? words[words.length - 1] : undefined]
    .map((word) => word?.[0]?.toLocaleUpperCase("en-GB") ?? "")
    .join("");
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export default async function TeamMemberPage({ params }: ProfilePageProps) {
  const { slug } = await params;
  const member = await getTeamMemberBySlug(slug);
  if (!member) notFound();

  const work = await publishedWork(member.name);
  const deals = work.filter((publication) => publication.type !== "markets");
  const markets = work.filter((publication) => publication.type === "markets");
  const firstName = member.name.trim().split(/\s+/)[0];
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
  const sections = [
    { id: "profile-deals", title: `Deals ${firstName} has covered`, items: deals },
    { id: "profile-markets", title: "Markets coverage", items: markets },
  ].filter((section) => section.items.length > 0);

  return (
    <main className="team-profile">
      <header className="team-profile__header">
        <div className="site-shell">
          <Link className="team-profile__back" href="/team">
            <span aria-hidden="true">←</span> Team
          </Link>
          <div className="team-profile__identity">
            {member.photoKey && member.photoAlt ? (
              <div className="team-profile__portrait">
                <Image
                  alt={member.photoAlt}
                  className="team-profile__photo"
                  fill
                  priority
                  sizes="(max-width: 50rem) 40vw, 14rem"
                  src={member.photoKey}
                />
              </div>
            ) : (
              <div className="team-profile__portrait team-profile__portrait--initials" aria-hidden="true">
                {initials(member.name)}
              </div>
            )}
            <div>
              <p className="team-profile__role">
                {member.stage === "alumni" ? `Alumni · ${member.role}` : member.role}
                {member.university ? ` · ${member.university}` : ""}
              </p>
              <h1>{member.name}</h1>
              {member.linkedInUrl ? (
                <a className="button team-profile__linkedin" href={member.linkedInUrl} rel="noreferrer" target="_blank">
                  LinkedIn <span aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <section className="site-shell team-profile__about" aria-labelledby="profile-about">
        <div>
          <h2 id="profile-about">About</h2>
          {member.bio ? (
            member.bio.split(/\n{2,}/).map((paragraph, index) => <p key={index}>{paragraph}</p>)
          ) : (
            <p>{member.name}, {member.role} at M&amp;A Watch.</p>
          )}
        </div>
        <dl className="team-profile__details">
          {details.map((detail) => (
            <div key={detail.label}>
              <dt>{detail.label}</dt>
              <dd>{detail.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {sections.map((section) => (
        <section className="site-shell team-profile__work" key={section.id} aria-labelledby={section.id}>
          <h2 id={section.id}>{section.title}</h2>
          <div className={publicationStyles.publicationGrid}>
            {section.items.map((publication) => (
              <PublicationCard headingLevel={3} key={publication.id} publication={publication} />
            ))}
          </div>
        </section>
      ))}
      {work.length === 0 ? (
        <section className="site-shell team-profile__work" aria-labelledby="profile-no-work">
          <h2 id="profile-no-work">Published work</h2>
          <p className="team-profile__empty">
            Reports {firstName} writes will appear here once they are published.{" "}
            <Link href="/reports">Browse all research</Link>
          </p>
        </section>
      ) : null}
    </main>
  );
}
