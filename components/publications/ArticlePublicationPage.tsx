import Link from "next/link";
import { ReportHeader } from "./ReportHeader";
import { Reader } from "./Reader";
import { storyFor } from "@/lib/publications/front-page";
import reader from "./reader.module.css";
import {
  getLiveAdjacentPublications,
  getPublicationHref,
  getLiveRelatedPublications,
  type ArticlePublication, type ArticleBlock, type MarketsPublication,
} from "@/lib/publications";
import { absoluteSiteUrl, publicationSocialImagePath } from "@/lib/seo";
import { ArticleBody } from "./ArticleBody";
import { reportContents } from "@/lib/publications/contents";
import { RelatedPublications } from "./RelatedPublications";
import styles from "./publications.module.css";

export async function ArticlePublicationPage({
  publication,
  privatePreview = false,
}: {
  publication: ArticlePublication | (MarketsPublication & {body: ArticleBlock[]});
  privatePreview?: boolean;
}) {
  const [related, adjacent] = await Promise.all([
    getLiveRelatedPublications(publication, 3),
    getLiveAdjacentPublications(publication),
  ]);
  const headings = reportContents(publication.body);
  const story = storyFor(publication);
  const structured = publication.type === "markets" ? {} : publication.structured;
  const structuredItems = [
    ["Deal value", structured.dealValue],
    ["Sector", structured.sector],
    ["Geography", structured.geography],
    ["Deal status", structured.dealStatus],
  ].filter((item): item is [string, string] => Boolean(item[1]));
  const facts = structuredItems.length ? structuredItems : story.facts ?? [];
  const canonicalUrl = absoluteSiteUrl(getPublicationHref(publication));

  const articleSchema = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: publication.title,
    datePublished: publication.publishedAt ?? publication.publicationDate,
    dateModified: publication.updatedAt,
    author: publication.authors.map((name) => ({ "@type": "Person", name })),
    publisher: {
      "@type": "Organization",
      name: "M&A Watch",
      logo: { "@type": "ImageObject", url: absoluteSiteUrl("/brand/logo-black-mark.png") },
    },
    description: publication.summary,
    image: absoluteSiteUrl(publication.cover?.src ?? publicationSocialImagePath(publication)),
    url: canonicalUrl,
    mainEntityOfPage: { "@type": "WebPage", "@id": canonicalUrl },
  };

  return (
    <main className={styles.detailPage}>
      <script
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema).replace(/</g, "\\u003c") }}
        type="application/ld+json"
      />
      <ReportHeader publication={publication} />

      {publication.placeholderContent ? (
        <div className={styles.demoNotice} role="note">
          <div className={styles.pageContainer}>
            <strong>Demonstration article</strong>
            <span>
              The web layout is ready; the editorial team should approve parsed copy against the
              original PDF before launch.
            </span>
          </div>
        </div>
      ) : null}

      <Reader key={publication.id} items={headings} facts={
        facts.length || publication.advisors?.length || publication.pdfUrl ? (
          <aside className={reader.facts} aria-label="Report details">
            <details open>
              <summary>{publication.type === "markets" ? "Issue details" : "Deal at a glance"}</summary>
              <dl>
                {facts.map(([label, value]) => (
                  <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                ))}
                {([
                  ["Financial advisors", "financialAdvisor", publication.financialAdvisors],
                  ["Legal advisors", "legalAdvisor", publication.legalAdvisors],
                  ["Other advisors", "advisor", publication.otherAdvisors],
                ] as const).map(([label, key, firms]) => firms?.length ? (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>
                      {firms.map(firm => (
                        <Link key={firm} href={`/reports?${key}=${encodeURIComponent(firm)}`}>{firm}</Link>
                      ))}
                    </dd>
                  </div>
                ) : null)}
              </dl>
              {publication.pdfUrl && (
                <a data-analytics-event="report_pdf_view" data-analytics-value={publication.type}
                  href={publication.pdfUrl} rel="noreferrer" target="_blank">
                  Open source report <span aria-hidden="true">↗</span>
                </a>
              )}
            </details>
          </aside>
        ) : null
      }>
        <ArticleBody blocks={publication.body} privatePreview={privatePreview} />
      </Reader>

      <nav className={styles.adjacentNavigation} aria-label="Adjacent reports">
        <div className={styles.pageContainer}>
          {adjacent.newer ? (
            <Link href={getPublicationHref(adjacent.newer)}>
              <span>Newer report</span>
              <strong>← {adjacent.newer.title}</strong>
            </Link>
          ) : (
            <span />
          )}
          {adjacent.older ? (
            <Link href={getPublicationHref(adjacent.older)}>
              <span>Older report</span>
              <strong>{adjacent.older.title} →</strong>
            </Link>
          ) : (
            <span />
          )}
        </div>
      </nav>
      <RelatedPublications publications={related} title="Related reports" />
    </main>
  );
}
