import { ReportCover } from "@/components/publications/ReportCover";
import { ResearchLink } from "./research-dialog";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { ResearchHome } from "./research-home";
import { frontPage } from "@/lib/publications/front-page";
import { DEAL_TICKER_LIMIT, DealTicker, WAYS_OF_WORKING } from "./brand-elements";
import { getPublicationHref, type Publication } from "@/lib/publications";
import styles from "./research.module.css";
import society from "./society.module.css";
import type { MappedUniversity } from "@/lib/universities";
import { UniversityMap } from "./university-map";
import {
  DEFAULT_HOMEPAGE_EDITORIAL,
  type BasicPageContent,
  type HomepageEditorialContent,
} from "@/lib/site-content";

export function HomePageContent({
  published,
  heroContent,
  overviewContent,
  editorialContent,
  universities = [],
}: {
  published: Publication[];
  heroContent: BasicPageContent;
  overviewContent: BasicPageContent;
  editorialContent: HomepageEditorialContent;
  /** Universities of active team members; the map is hidden while there are none. */
  universities?: readonly MappedUniversity[];
}) {
  const { hero, purpose, latest, research, impact } = editorialContent;
  const stories = frontPage(published);
  // Replace the original placeholder only. Keep custom labels and figures intact.
  const reportStat = DEFAULT_HOMEPAGE_EDITORIAL.impact.stats[0];
  const covers = stories.filter(story => story.cover).slice(0, 3);

  return (
    <main className={styles.home}>
      <section className={society.welcome} aria-labelledby="society-title">
        <div className={society.wrap} data-illustrated={covers.length > 0}>
          <div className={society.intro}>
            <p className={styles.kicker}>{hero.eyebrow}</p>
            <h1 id="society-title">{heroContent.title}</h1>
            <p>{heroContent.body}</p>
            <div className={society.actions}>
              <Link className={society.button} href={hero.secondaryCtaHref}>
                {hero.secondaryCtaLabel} <ArrowUpRight size={18} aria-hidden />
              </Link>
              <Link className={society.link} href={heroContent.ctaHref}>
                {heroContent.ctaLabel} <ArrowRight size={18} aria-hidden />
              </Link>
            </div>
          </div>
          {covers.length > 0 && (
            <div className={society.editions} aria-label={hero.featuredLabel} role="group">
              {covers.map(story => (
                <ResearchLink key={story.href} className={society.issue} label={hero.readPublicationLabel + " — " + story.title} story={story}>
                  <ReportCover cover={story.cover} type={story.type} placement="lead" />
                </ResearchLink>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className={society.split} aria-labelledby="purpose-title">
        <div>
          <p className={styles.kicker}>{purpose.eyebrow}</p>
          <h2 id="purpose-title">{overviewContent.title}</h2>
          <p>{overviewContent.body}</p>
          <Link className={society.link} href={overviewContent.ctaHref}>
            {overviewContent.ctaLabel} <ArrowRight size={18} aria-hidden />
          </Link>
        </div>
        <div className={society.work}>
          <p className={styles.kicker}>How we work</p>
          <h2>Every report is a team project</h2>
          <dl>
            {WAYS_OF_WORKING.map(({ title, body }) => (
              <div key={title}><dt>{title}</dt><dd>{body}</dd></div>
            ))}
          </dl>
        </div>
      </section>

      {universities.length > 0 && (
        <section className={society.campuses} aria-labelledby="universities-title">
          <div className={society.wrap}>
            <p className={styles.kicker}>Where we study</p>
            <h2 id="universities-title">
              {universities.length === 1 ? "Our university" : `Students at ${universities.length} universities`}
            </h2>
            <p>
              M&amp;A Watch is written by students. Select a dot to see who on the team studies there.
            </p>
            <UniversityMap universities={universities} />
          </div>
        </section>
      )}

      <section className={society.divisions} aria-labelledby="research-areas-title">
        <div className={society.wrap}>
          <p className={styles.kicker}>{research.eyebrow}</p>
          <h2 id="research-areas-title">{research.title}</h2>
          <p>{research.introduction}</p>
          <div className={society.areas}>
            {research.areas.map(area => (
              <article key={area.number + area.title}>
                <p className={styles.kicker}>{area.number} / {area.label}</p>
                <h3>{area.title}</h3>
                <p>{area.body}</p>
                <Link href={area.href} className={society.link}>
                  {area.linkLabel} <ArrowRight size={17} aria-hidden />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {stories.length ? (
        <>
          <ResearchHome stories={stories} latest={latest} featuredLabel={hero.featuredLabel} />
          <DealTicker items={published.slice(0, DEAL_TICKER_LIMIT).map(report => ({
            title: report.title, href: getPublicationHref(report),
          }))} />
        </>
      ) : (
        <section className={society.split} aria-label={hero.deskLabel}>
          <div>
            <p className={styles.kicker}>{latest.eyebrow}</p>
            <h2>{latest.title}</h2>
          </div>
          <div>
            <p className={styles.kicker}>{hero.awaitingLabel}</p>
            <p>{hero.emptyMessage}</p>
          </div>
        </section>
      )}

      <section className={society.split} aria-labelledby="impact-title">
        <div>
          <p className={styles.kicker}>{impact.eyebrow}</p>
          <h2 id="impact-title">{impact.title}</h2>
          <p>{impact.body}</p>
          <Link className={society.link} href={impact.ctaHref}>
            {impact.ctaLabel} <ArrowRight size={18} aria-hidden />
          </Link>
        </div>
        <dl className={society.stats}>
          {impact.stats.map(({ value, label }) => (
            <div key={label + value}>
              <dt>{label}</dt>
              <dd>{label === reportStat.label && value === reportStat.value ? published.length : value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
