import Link from "next/link";
import type { Publication } from "@/lib/publications";
import { storyFor } from "@/lib/publications/front-page";
import { ResearchTile } from "@/components/site/research-dialog";
import research from "@/components/site/research.module.css";
import styles from "./publications.module.css";

export function RelatedPublications({
  publications,
  title = "Continue reading",
}: {
  publications: Publication[];
  title?: string;
}) {
  if (!publications.length) return null;
  return (
    <section className={`${styles.relatedSection} ${research.home}`} aria-labelledby="related-publications-title">
      <div className={styles.pageContainer}>
        <div className={styles.relatedHeader}>
          <h2 id="related-publications-title">{title}</h2>
          <Link prefetch={false}
            href={publications[0]?.type === "markets" ? "/markets" : `/reports/${publications[0]?.type}`}
          >
            View all <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div className={styles.publicationGrid}>
          {publications.map((publication) => (
            <ResearchTile key={publication.id} story={storyFor(publication)} />
          ))}
        </div>
      </div>
    </section>
  );
}
