import { ResearchHome } from "./research-home";
import { frontPage } from "@/lib/publications/front-page";
import styles from "./research.module.css";
import { DEAL_TICKER_LIMIT, BrandWave, DealTicker, HowWeWork } from "@/components/site/brand-elements";
import Link from "next/link";
import { ReportCover } from "@/components/publications/ReportCover";
import {
  formatPublicationDate,
  getPublicationHref,
  getPublicationTypeLabel,
  type Publication,
} from "@/lib/publications";
import type { PublicApplicationSettings } from "@/lib/public-content";
import type {
  BasicPageContent,
  HomepageEditorialContent,
} from "@/lib/site-content";

/**
 * Pairs editor-managed strings with content-derived keys that stay stable when
 * an editor removes or reorders entries (duplicates get an occurrence suffix).
 */
function withContentKeys(values: readonly string[], prefix: string) {
  const seen = new Map<string, number>();
  return values.map((value) => {
    const occurrence = seen.get(value) ?? 0;
    seen.set(value, occurrence + 1);
    return { key: `${prefix}-${value}-${occurrence}`, value };
  });
}

export function HomePageContent({
  published,
  heroContent,
  overviewContent,
  editorialContent,
  applicationSettings,
}: {
  published: Publication[];
  heroContent: BasicPageContent;
  overviewContent: BasicPageContent;
  editorialContent: HomepageEditorialContent;
  applicationSettings: PublicApplicationSettings;
}) {
  const featured = [...published.filter(p => p.featured), ...published.filter(p => !p.featured)].slice(0, 3);
  const tickerPublications = published.slice(0, DEAL_TICKER_LIMIT);
  const leadPublication = featured[0];
  const leadParties = leadPublication?.type !== "markets" &&
    leadPublication?.structured.acquirer &&
    leadPublication.structured.target
    ? [leadPublication.structured.acquirer, leadPublication.structured.target]
    : leadPublication
      ? [leadPublication.title]
      : [];
  const {
    hero,
    purpose,
    latest,
    research,
    impact,
    application,
  } = editorialContent;

  if (published.some(report => report.cover)) {
    return (
      <main className={styles.home}>
        <ResearchHome stories={frontPage(published)} />
        <section className={styles.about}>
          <div>
            <p className={styles.kicker}>{hero.eyebrow}</p>
            <h2>{heroContent.title}</h2>
          </div>
          <div>
            <p>{heroContent.body}</p>
            <Link href={overviewContent.ctaHref}>{overviewContent.ctaLabel}</Link>
            <Link href={application.ctaHref}>{applicationSettings.open ? application.openCtaLabel : application.closedCtaLabel}</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="home-page">
      <section className="home-hero">
        <div className="home-hero__mesh" aria-hidden="true" />
        <div className="site-shell home-hero__grid">
          <div className="home-hero__content">
            <p className="eyebrow eyebrow--light">{hero.eyebrow}</p>
            <h1>{heroContent.title}</h1>
            <p className="home-hero__lede">{heroContent.body}</p>
            <div className="button-row">
              <Link className="button button--light" href={heroContent.ctaHref}>
                {heroContent.ctaLabel} <span aria-hidden="true">→</span>
              </Link>
              <Link className="text-link text-link--light" href={hero.secondaryCtaHref}>
                {hero.secondaryCtaLabel} <span aria-hidden="true">↗</span>
              </Link>
            </div>
            <ul className="home-hero__disciplines" aria-label={hero.disciplinesAriaLabel}>
              {withContentKeys(hero.disciplines, "discipline").map(({ key, value }) => <li key={key}>{value}</li>)}
            </ul>
          </div>

          {leadPublication?.cover ? (
            <Link className="lead-cover" href={getPublicationHref(leadPublication)}
              aria-label={`${hero.readPublicationLabel} — ${leadPublication.title}`}>
              <ReportCover cover={leadPublication.cover} type={leadPublication.type} placement="lead" />
              <span className="lead-cover__caption">
                <span>{hero.featuredLabel}</span>
                <strong>{leadPublication.title}</strong>
              </span>
            </Link>
          ) : (
            <div
              className="deal-note"
              aria-label={leadPublication ? `${hero.featuredLabel}: ${leadPublication.title}` : hero.deskLabel}
            >
              <div className="deal-note__topline">
                <span>{leadPublication ? hero.featuredLabel : hero.deskLabel}</span>
                <span>{leadPublication ? getPublicationTypeLabel(leadPublication.type) : hero.awaitingLabel}</span>
              </div>
              <div className="deal-note__parties">
                {leadParties.length ? leadParties.map((party, index) => (
                  <span key={`${party}-${index}`}>
                    {index > 0 ? <span className="deal-note__arrow" aria-hidden="true">→ </span> : null}
                    {party}
                  </span>
                )) : <span>{hero.emptyMessage}</span>}
              </div>
              <div className="deal-note__chart" aria-hidden="true">
                <span /><span /><span /><span /><span /><span /><span />
              </div>
              <dl className="deal-note__facts">
                <div><dt>{hero.lensLabel}</dt><dd>{leadPublication ? getPublicationTypeLabel(leadPublication.type) : "—"}</dd></div>
                <div><dt>{hero.publishedLabel}</dt><dd>{leadPublication ? leadPublication.publicationDate.slice(0, 4) : "—"}</dd></div>
                <div><dt>{hero.chapterLabel}</dt><dd>{leadPublication?.chapter ?? hero.defaultChapter}</dd></div>
              </dl>
              {leadPublication ? (
                <Link href={getPublicationHref(leadPublication)}>
                  {hero.readPublicationLabel} <span aria-hidden="true">↗</span>
                </Link>
              ) : null}
            </div>
          )}
        </div>
        <BrandWave>
          <DealTicker
            items={tickerPublications.map((publication) => ({
              title: publication.title,
              href: getPublicationHref(publication),
            }))}
          />
        </BrandWave>
      </section>

      <section className="home-intro section-pad">
        <div className="site-shell home-intro__grid">
          <p className="section-index">{purpose.eyebrow}</p>
          <div>
            <p className="display-copy">{overviewContent.title}</p>
            <div className="home-intro__body">
              <p>{overviewContent.body}</p>
              <Link className="text-link" href={overviewContent.ctaHref}>
                {overviewContent.ctaLabel} <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="research-areas section-pad" aria-labelledby="research-areas-title">
        <div className="site-shell">
          <div className="section-heading">
            <div>
              <p className="section-index">{research.eyebrow}</p>
              <h2 id="research-areas-title">{research.title}</h2>
            </div>
            <p>{research.introduction}</p>
          </div>
          <div className="area-grid">
            {research.areas.map((area, index) => (
              <article className={`area-card area-card--0${(index % 3) + 1}`} key={`${area.number}-${area.title}`}>
                <div className="area-card__number">{area.number}</div>
                <p className="area-card__label">{area.label}</p>
                <h3>{area.title}</h3>
                <p>{area.body}</p>
                <Link href={area.href} aria-label={`${area.linkLabel}: ${area.title}`}>
                  {area.linkLabel} <span aria-hidden="true">↗</span>
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <HowWeWork />

      <section className="featured-work section-pad" aria-labelledby="featured-title">
        <div className="site-shell">
          <div className="section-heading section-heading--compact">
            <div>
              <p className="section-index">{latest.eyebrow}</p>
              <h2 id="featured-title">{latest.title}</h2>
            </div>
            <Link className="text-link" href={latest.ctaHref}>
              {latest.ctaLabel} <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="featured-grid">
            {featured.map((publication, index) => (
              <article className={`featured-card featured-card--${publication.type}`} key={publication.id}>
                <Link className="featured-card__visual" href={getPublicationHref(publication)} tabIndex={-1} aria-hidden="true">
                  <ReportCover cover={publication.cover} type={publication.type} slug={publication.slug}
                    edition={`${latest.editionPrefix} / ${String(index + 1).padStart(2, "0")}`} />
                </Link>
                <div className="featured-card__content">
                  <p className="featured-card__meta">
                    <span>{getPublicationTypeLabel(publication.type)}</span>
                    <time dateTime={publication.publicationDate}>{formatPublicationDate(publication.publicationDate)}</time>
                  </p>
                  <h3><Link href={getPublicationHref(publication)}>{publication.title}</Link></h3>
                  <p>{publication.summary}</p>
                  <p className="featured-card__byline">
                    {publication.authors.length ? publication.authors.join(", ") : publication.chapter ?? latest.defaultByline}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="impact-section" aria-labelledby="impact-title">
        <div className="site-shell impact-section__grid">
          <div className="impact-section__copy">
            <p className="section-index section-index--light">{impact.eyebrow}</p>
            <h2 id="impact-title">{impact.title}</h2>
            <p>{impact.body}</p>
            <Link className="text-link text-link--light" href={impact.ctaHref}>
              {impact.ctaLabel} <span aria-hidden="true">→</span>
            </Link>
          </div>
          <dl className="impact-stats">
            {impact.stats.map(({ value, label }) => (
              <div key={`${label}-${value}`}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="home-cta section-pad">
        <svg className="home-cta__lines" viewBox="0 0 1440 520" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path d="M0 470C420 470 900 380 1440 90" />
          <path d="M0 500C460 500 960 420 1440 170" />
          <path d="M0 520C520 520 1020 455 1440 250" />
        </svg>
        <div className="site-shell home-cta__panel">
          <div>
            <p className="eyebrow">{applicationSettings.open ? application.openEyebrow : application.closedEyebrow}</p>
            <h2>{applicationSettings.open ? application.openTitle : application.closedTitle}</h2>
          </div>
          <div>
            <p>{application.body}</p>
            <Link className="button button--dark" href={application.ctaHref}>
              {applicationSettings.open ? application.openCtaLabel : application.closedCtaLabel} <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
