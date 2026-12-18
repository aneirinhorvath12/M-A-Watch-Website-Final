import type { Metadata } from "next";
import Image from "next/image";
import { TeamProfileDialog } from "@/components/site/team-profile-dialog";
import { PageIntro } from "@/components/site/page-intro";
import { getTeamDirectory } from "@/lib/team-directory";
import { NEW_MEMBER_GROUP } from "@/lib/team-lifecycle";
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
  const isAnalystGroup = (name: string) => name.trim().toLowerCase() === NEW_MEMBER_GROUP.toLowerCase();
  const groups = directory.filter(({ name }) => name !== ALUMNI_GROUP_NAME && !isAnalystGroup(name));
  const analysts = directory.filter(({ name }) => isAnalystGroup(name)).flatMap(group => group.members);
  const alumni = directory.find(group => group.name === ALUMNI_GROUP_NAME)?.members ?? [];
  const lists = [
    { id: "team-analysts", title: NEW_MEMBER_GROUP, members: analysts },
    { id: "team-alumni", title: ALUMNI_GROUP_NAME, members: alumni },
  ];
  return (
    <main className="team-page">
      <PageIntro eyebrow="Team" title="The people who run M&A Watch">
        <p>
          Students from different universities run M&amp;A Watch. Our analysts cover finance,
          law and markets, and review each other&apos;s work before publication.
        </p>
      </PageIntro>

      <TeamProfileDialog>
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
                      <a aria-haspopup="dialog" className="team-card__profile" href={`#profile-${member.slug}`}>{member.name}</a>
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
        {lists.map(({ id, title, members }) => members.length ? (
          <section key={id} id={id} className={`team-group ${id}`} aria-labelledby={`${id}-title`}>
            <header className="team-group__header">
              <div>
                <h2 id={`${id}-title`}>{title}</h2>
                {title === ALUMNI_GROUP_NAME ? <p>People who helped build M&amp;A Watch and have since moved on.</p> : null}
              </div>
            </header>
            <ul className="team-roster">
              {members.map(member => {
                const detail = member.stage === "alumni"
                  ? [member.role, member.years].filter(Boolean).join(" · ")
                  : member.university;
                return (
                  <li key={member.slug}>
                    <a aria-haspopup="dialog" className="team-roster__name" href={`#profile-${member.slug}`}>{member.name}</a>
                    {detail ? <span className="team-roster__detail">{detail}</span> : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null)}
      </TeamProfileDialog>
    </main>
  );
}
