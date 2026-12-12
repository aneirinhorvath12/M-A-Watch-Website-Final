import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PageIntro } from "@/components/site/page-intro";
import { getPublicTeamMembers, hasManagedTeamRecords } from "@/lib/public-content";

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
  bio: string;
  initials: string;
  colour: string;
  photoKey?: string;
  photoAlt?: string;
  linkedInUrl?: string;
};

type TeamGroupView = {
  name: string;
  description?: string;
  members: TeamMemberView[];
};

const defaultGroups: TeamGroupView[] = [
  {
    name: "National leadership",
    description: "Sets the society's direction and works with the chapters at each university.",
    members: [
      { name: "Maya Shah", role: "National President", bio: "Coordinates M&A Watch's national strategy, partnerships and chapter network.", initials: "MS", colour: "blue" },
      { name: "Edward Collins", role: "Chief Operating Officer", bio: "Leads operations and builds the systems that help our student teams do their best work.", initials: "EC", colour: "midnight" },
    ],
  },
  {
    name: "Editorial leadership",
    description: "Leads each research division and reviews reports before they are published.",
    members: [
      { name: "Nadia Okafor", role: "Head of Strategic Reports", bio: "Guides our retrospective deal analysis across valuation, rationale and integration.", initials: "NO", colour: "teal" },
      { name: "Leo Bennett", role: "Head of Legal Reports", bio: "Oversees research into the legal and regulatory questions behind landmark transactions.", initials: "LB", colour: "sky" },
      { name: "Sofia Malik", role: "Head of Markets", bio: "Leads our student perspectives on macro themes, asset classes and market structure.", initials: "SM", colour: "green" },
    ],
  },
  {
    name: "Community and growth",
    description: "Looks after partnerships, recruitment and support for members.",
    members: [
      { name: "Daniel Kim", role: "Head of Partnerships", bio: "Develops relationships with universities, societies, alumni and industry partners.", initials: "DK", colour: "charcoal" },
      { name: "Amelia Jones", role: "Head of People", bio: "Supports recruitment, development and collaboration across every division.", initials: "AJ", colour: "light" },
    ],
  },
];

export default async function TeamPage() {
  const [records, hasManagedRecords] = await Promise.all([
    getPublicTeamMembers(),
    hasManagedTeamRecords(),
  ]);
  const liveGroups = new Map<string, TeamMemberView[]>();
  const colours = ["blue", "midnight", "teal", "sky", "green", "charcoal", "light"];
  records.forEach((member, index) => {
    const list = liveGroups.get(member.groupName) ?? [];
    list.push({
      name: member.name,
      role: member.role,
      bio: member.biography,
      initials: member.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase(),
      colour: colours[index % colours.length],
      photoKey: member.photoKey,
      photoAlt: member.photoAlt,
      linkedInUrl: member.linkedInUrl,
    });
    liveGroups.set(member.groupName, list);
  });
  const groups: TeamGroupView[] = hasManagedRecords
    ? Array.from(liveGroups, ([name, members]) => ({ name, members }))
    : defaultGroups;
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
            {!hasManagedRecords ? (
              <p className="content-note">
                These representative profiles are placeholder content and can be replaced
                with the confirmed M&amp;A Watch team before launch.
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <div className="site-shell team-groups">
        {groups.length === 0 ? (
          <section className="team-group" aria-labelledby="team-empty-title">
            <header className="team-group__header">
              <p>—</p>
              <div>
                <h2 id="team-empty-title">Team profiles are being updated.</h2>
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
                {group.description ? <p>{group.description}</p> : null}
              </div>
            </header>
            <div className="team-grid">
              {group.members.map((member) => (
                <article className="team-card" key={member.name}>
                  {member.photoKey && member.photoAlt ? (
                    <div className="team-card__portrait team-card__portrait--photo">
                      <Image
                        alt={member.photoAlt}
                        className="team-card__photo"
                        fill
                        sizes="(max-width: 720px) 100vw, (max-width: 1080px) 50vw, 33vw"
                        src={member.photoKey}
                      />
                    </div>
                  ) : (
                    <div className={`team-card__portrait team-card__portrait--${member.colour}`} role="img" aria-label={`Portrait placeholder for ${member.name}`}>
                      <span>{member.initials}</span>
                      <span className="team-card__portrait-line" aria-hidden="true" />
                    </div>
                  )}
                  <div className="team-card__content">
                    <p className="team-card__role">{member.role}</p>
                    <h3>{member.name}</h3>
                    <p>{member.bio}</p>
                    {member.linkedInUrl ? (
                      <a href={member.linkedInUrl} rel="noreferrer" target="_blank">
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
