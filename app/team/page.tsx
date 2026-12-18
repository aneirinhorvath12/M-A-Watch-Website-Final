import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PageIntro } from "@/components/site/page-intro";
import { getTeamDirectory } from "@/lib/team-directory";
import { ALUMNI_GROUP_NAME } from "@/lib/team-profiles";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Team",
  description:
    "Meet the student leaders and analysts behind M&A Watch's strategic, legal and markets research.",
  alternates: { canonical: "/team" },
};

export default async function TeamPage() {
  const directory = await getTeamDirectory();
  const groups = directory.filter((group) => group.name !== ALUMNI_GROUP_NAME);
  const alumni = directory.find((group) => group.name === ALUMNI_GROUP_NAME)?.members ?? [];
  return (
    <main className="team-page">
      <PageIntro eyebrow="Team" title="The people who run M&A Watch">
        <p>
          Students from different universities run M&amp;A Watch. Our analysts cover finance,
          law and markets, and review each other&apos;s work before publication.
        </p>
      </PageIntro>

      <div className="site-shell team-groups">
        {directory.length === 0 ? (
          <section className="team-group" aria-labelledby="team-empty-title">
            <header className="team-group__header">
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
              <div>
                <h2 id={`team-group-${groupIndex}`}>{group.name}</h2>
              </div>
            </header>
            <div className="team-grid">
              {group.members.map((member) => (
                <article className="team-card" key={member.slug}>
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
                    <h3>
                      <Link className="team-card__profile" href={`/team/${member.slug}`}>{member.name}</Link>
                    </h3>
                    {member.bio ? <p className="team-card__bio">{member.bio}</p> : null}
                    <p className="team-card__more" aria-hidden="true">View profile <span>→</span></p>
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
        {alumni.length ? (
          <section className="team-group team-alumni" aria-labelledby="team-alumni-title">
            <header className="team-group__header">
              <div>
                <h2 id="team-alumni-title">Alumni</h2>
                <p>People who helped build M&amp;A Watch and have since moved on.</p>
              </div>
            </header>
            <ul className="team-alumni__list">
              {alumni.map((member) => (
                <li key={member.slug}>
                  <Link className="team-alumni__name" href={`/team/${member.slug}`}>{member.name}</Link>
                  <span className="team-alumni__detail">
                    {[member.role, member.years].filter(Boolean).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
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
