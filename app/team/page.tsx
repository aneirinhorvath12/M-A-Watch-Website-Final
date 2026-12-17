import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PageIntro } from "@/components/site/page-intro";
import { AlumniDestinations } from "@/components/site/alumni-destinations";
import { UniversityMap } from "@/components/site/university-map";
import { getPublicTeamMembers, hasManagedTeamRecords } from "@/lib/public-content";
import { getAlumniDestinations } from "@/lib/alumni-destinations";
import { UNIVERSITIES } from "@/lib/universities";

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

function countWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}

function capitalise(text: string): string {
  return text.charAt(0).toLocaleUpperCase("en-GB") + text.slice(1);
}

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Team",
  description:
    "Meet the student leaders and analysts behind M&A Watch's strategic, legal and markets research.",
  alternates: { canonical: "/team" },
};

type TeamMemberView = {
  name: string;
  role: string;
  bio?: string;
  photoKey?: string;
  photoAlt?: string;
  linkedInUrl?: string;
};

type TeamGroupView = {
  name: string;
  members: TeamMemberView[];
};

/**
 * Sections in order of seniority, shown until team members are added in the
 * admin area. Add names to a group to show it; groups with no members are
 * hidden.
 */
const defaultGroups: TeamGroupView[] = [
  {
    name: "Founding members",
    members: [
      { name: "Aneirin Horvath", role: "Co-Founder" },
      { name: "Alp Lester", role: "Co-Founder" },
      { name: "Jack Hulford-Funnell", role: "Co-Founder" },
      { name: "Meriel Horvath", role: "Co-Founder" },
      { name: "Alina Vyas", role: "Co-Founder" },
    ],
  },
  {
    name: "Managing Director",
    members: [{ name: "Arwel Horvath", role: "Managing Director" }],
  },
  {
    name: "Senior Vice Presidents",
    members: [
      { name: "Shaun Johnson", role: "Senior Vice President Law", linkedInUrl: "https://www.linkedin.com/in/shaun-johnson-b33100250/" },
      { name: "Rishi Samant", role: "Senior Vice President Law", linkedInUrl: "https://www.linkedin.com/in/rishi-samant-b6a293243/" },
      { name: "John Colman", role: "Senior Vice President Finance" },
      { name: "Seb Lama", role: "Senior Vice President Finance" },
      { name: "Jack Wilson", role: "Senior Vice President Markets", linkedInUrl: "https://www.linkedin.com/in/jack-wilson-6aber326/" },
      { name: "Krish Kothari", role: "Senior Vice President Markets" },
    ],
  },
  {
    name: "Vice Presidents",
    members: [
      { name: "Drasti Vala", role: "Vice President Finance", linkedInUrl: "https://www.linkedin.com/in/drasti-v/" },
      { name: "Samuel Bral", role: "Vice President Finance", linkedInUrl: "https://www.linkedin.com/in/samuel-bral/" },
    ],
  },
  { name: "Team Leads", members: [] },
  { name: "Analysts", members: [] },
];

/**
 * Team members added in the admin area are shown in the same order of
 * seniority when their group name matches; other groups follow.
 */
const TEAM_GROUP_ORDER = defaultGroups.map((group) => group.name);

function groupRank(name: string): number {
  const index = TEAM_GROUP_ORDER.findIndex(
    (group) => group.toLocaleLowerCase("en-GB") === name.trim().toLocaleLowerCase("en-GB"),
  );
  return index === -1 ? TEAM_GROUP_ORDER.length : index;
}

export default async function TeamPage() {
  const [records, hasManagedRecords] = await Promise.all([
    getPublicTeamMembers(),
    hasManagedTeamRecords(),
  ]);
  const liveGroups = new Map<string, TeamMemberView[]>();
  records.forEach((member) => {
    const list = liveGroups.get(member.groupName) ?? [];
    list.push({
      name: member.name,
      role: member.role,
      bio: member.biography,
      photoKey: member.photoKey,
      photoAlt: member.photoAlt,
      linkedInUrl: member.linkedInUrl,
    });
    liveGroups.set(member.groupName, list);
  });
  const groups: TeamGroupView[] = (
    hasManagedRecords
      ? Array.from(liveGroups, ([name, members]) => ({ name, members }))
          // Stable sort: groups outside TEAM_GROUP_ORDER keep their stored order.
          .sort((a, b) => groupRank(a.name) - groupRank(b.name))
      : defaultGroups
  ).filter((group) => group.members.length > 0);
  const continentCount = new Set(UNIVERSITIES.map((university) => university.continent)).size;
  return (
    <main className="team-page">
      <PageIntro eyebrow="Team" title="The people who run M&A Watch">
        <p>
          M&amp;A Watch was founded and is run by students who are interested in mergers,
          acquisitions and the markets around them.
        </p>
      </PageIntro>

      <section className="team-overview section-pad">
        <div className="site-shell team-overview__grid">
          <p className="section-index">Our members</p>
          <div>
            <p className="display-copy">
              Our members study a range of subjects at different universities.
            </p>
            <p>
              Between them, they cover financial analysis, legal research and markets, and they
              review and challenge each other&apos;s work.
            </p>
          </div>
        </div>
      </section>

      <section className="uni-map-section section-pad" aria-labelledby="uni-map-title">
        <div className="site-shell">
          <div className="uni-map-section__header">
            <p className="section-index section-index--light">Where we study</p>
            <h2 id="uni-map-title">
              {capitalise(countWord(UNIVERSITIES.length))}{" "}
              {UNIVERSITIES.length === 1 ? "university" : "universities"},{" "}
              {countWord(continentCount)} {continentCount === 1 ? "continent" : "continents"}
            </h2>
          </div>
          <UniversityMap universities={UNIVERSITIES} />
        </div>
      </section>

      <div className="site-shell team-groups">
        {groups.length === 0 ? (
          <section className="team-group" aria-labelledby="team-empty-title">
            <header className="team-group__header">
              <p>—</p>
              <div>
                <h2 id="team-empty-title">Team profiles are being updated</h2>
                <p>Please check back soon for the current M&amp;A Watch team.</p>
              </div>
            </header>
          </section>
        ) : null}
        {groups.map((group, groupIndex) => (
          <section className="team-group" key={group.name} aria-labelledby={`team-group-${groupIndex}`}>
            <header className="team-group__header">
              <p>{String(groupIndex + 1).padStart(2, "0")}</p>
              <div>
                <h2 id={`team-group-${groupIndex}`}>{group.name}</h2>
              </div>
            </header>
            <div className="team-grid">
              {group.members.map((member) => (
                <article className="team-card" key={`${member.name}-${member.role}`}>
                  {member.photoKey && member.photoAlt ? (
                    <div className="team-card__portrait">
                      <Image
                        alt={member.photoAlt}
                        className="team-card__photo"
                        fill
                        sizes="(max-width: 720px) 100vw, (max-width: 1080px) 50vw, 33vw"
                        src={member.photoKey}
                      />
                    </div>
                  ) : null}
                  <div className="team-card__content">
                    <p className="team-card__role">{member.role}</p>
                    <h3>{member.name}</h3>
                    {member.bio ? <p className="team-card__bio">{member.bio}</p> : null}
                    {member.linkedInUrl ? (
                      <a className="team-card__link" href={member.linkedInUrl} rel="noreferrer" target="_blank">
                        LinkedIn <span aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>

      <AlumniDestinations destinations={getAlumniDestinations()} />

      <section className="inline-cta">
        <div className="site-shell inline-cta__grid">
          <p className="eyebrow eyebrow--light">Join us</p>
          <h2>Want to write for M&amp;A Watch?</h2>
          <Link className="button button--light" href="/apply">Apply to join <span aria-hidden="true">→</span></Link>
        </div>
      </section>
    </main>
  );
}
