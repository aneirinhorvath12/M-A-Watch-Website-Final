import { creditSlugs } from "@/lib/team-directory";
import { Byline } from "@/components/site/profile-link";
import Link from "next/link";
import { ResearchLink } from "@/components/site/research-dialog";
import { storyFor } from "@/lib/publications/front-page";
import { ReportCover } from "./ReportCover";
import {
  formatPublicationDate,
  getPublicationHref,
  getPublicationTypeLabel,
  type Publication,
} from "@/lib/publications";
import styles from "./publications.module.css";

export async function PublicationCard({
  publication,
  headingLevel = 2,
}: {
  publication: Publication;
  /** Use 3 when cards sit beneath a section heading. */
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  const story = storyFor(publication);
  const href = getPublicationHref(publication);
  const attribution = publication.authors.length
    ? <Byline names={publication.authors} profiles={await creditSlugs(publication.authors)} />
    : publication.chapter;

  return (
    <article className={styles.publicationCard} data-publication-type={publication.type}>
      <ResearchLink
        label={`Preview ${publication.title}`}
        className={styles.cardArtwork}
        story={story}
      >
        <ReportCover cover={publication.cover} type={publication.type} slug={publication.slug} />
      </ResearchLink>
      <div className={styles.cardContent}>
        <div className={styles.cardMeta}>
          <span>{getPublicationTypeLabel(publication.type)}</span>
          <time dateTime={publication.publicationDate}>
            {formatPublicationDate(publication.publicationDate)}
          </time>
        </div>
        <Heading className={styles.cardTitle}>
          <ResearchLink story={story}>{publication.title}</ResearchLink>
        </Heading>
        {publication.summary && <p className={styles.cardSummary}>{publication.summary}</p>}
        {attribution ? (
          <p className={styles.cardAttribution}>
            <span>By</span> {attribution}
          </p>
        ) : null}
        <Link prefetch={false} className={styles.cardLink} href={href}>
          {publication.type === "markets" ? "View issue" : "Read report"}
          <span aria-hidden="true">↗</span>
        </Link>
      </div>
    </article>
  );
}
