import Link from "next/link";
import { ReportHeader } from "./ReportHeader";
import {
  getLiveAdjacentPublications,
  getPublicationHref,
  getLiveRelatedPublications,
  type MarketsPublication,
} from "@/lib/publications";
import { ArticlePublicationPage } from "./ArticlePublicationPage";
import { PdfViewer } from "./PdfViewer";
import { RelatedPublications } from "./RelatedPublications";
import styles from "./publications.module.css";

export async function MarketsPublicationPage({
  publication,
  privatePreview = false,
}: {
  publication: MarketsPublication;
  privatePreview?: boolean;
}) {
  if (publication.body) {
    return <ArticlePublicationPage publication={{ ...publication, body: publication.body }} privatePreview={privatePreview} />;
  }
  const [related, adjacent] = await Promise.all([
    getLiveRelatedPublications(publication, 3),
    getLiveAdjacentPublications(publication),
  ]);

  return (
    <main className={styles.detailPage}>
      <ReportHeader publication={publication} />

      {publication.placeholderContent ? (
        <div className={styles.demoNotice} role="note">
          <div className={styles.pageContainer}>
            <strong>Demonstration issue</strong>
            <span>A representative report is standing in until a Markets PDF is supplied.</span>
          </div>
        </div>
      ) : null}

      <div className={styles.pageContainer}>
        <PdfViewer
          filename={publication.pdfFilename}
          pdfUrl={publication.pdfUrl}
          publicationType={publication.type}
          title={publication.title}
        />
      </div>

      <nav className={styles.adjacentNavigation} aria-label="Adjacent Markets issues">
        <div className={styles.pageContainer}>
          {adjacent.newer ? (
            <Link href={getPublicationHref(adjacent.newer)}>
              <span>Newer issue</span>
              <strong>← {adjacent.newer.title}</strong>
            </Link>
          ) : (
            <span />
          )}
          {adjacent.older ? (
            <Link href={getPublicationHref(adjacent.older)}>
              <span>Older issue</span>
              <strong>{adjacent.older.title} →</strong>
            </Link>
          ) : (
            <span />
          )}
        </div>
      </nav>
      <RelatedPublications publications={related} title="More from Markets" />
    </main>
  );
}
