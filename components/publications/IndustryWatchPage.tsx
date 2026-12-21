import Link from "next/link";
import type { IndustryGroup, PublicationType } from "@/lib/publications";
import { PublicationCard } from "./PublicationCard";
import { PublicationCollectionTabs } from "./PublicationCollectionPage";
import styles from "./publications.module.css";

const TYPE_FILTERS: { type?: PublicationType; label: string }[] = [
  { label: "All research" },
  { type: "strategic", label: "Strategic" },
  { type: "legal", label: "Legal" },
  { type: "markets", label: "Markets" },
];

function countLabel(count: number): string {
  return `${count} ${count === 1 ? "publication" : "publications"}`;
}

export function IndustryWatchPage({
  groups,
  activeType,
}: {
  groups: IndustryGroup[];
  activeType?: PublicationType;
}) {
  const total = groups.reduce((sum, group) => sum + group.publications.length, 0);

  return (
    <main className={styles.collectionPage}>
      <section className={styles.collectionHero}>
        <div className={styles.pageContainer}>
          <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
            <Link prefetch={false} href="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link prefetch={false} href="/reports">Reports</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Industry Watch</span>
          </nav>
          <div className={styles.collectionHeroGrid}>
            <div>
              <p className={styles.eyebrow}>Industry Watch</p>
              <h1>Reports grouped by industry</h1>
            </div>
            <p className={styles.collectionIntro}>
              All of our strategic, legal and markets reports, sorted by industry, so you can follow one sector at a
              time.
            </p>
          </div>
          <PublicationCollectionTabs active="industry" />
        </div>
      </section>

      <section className={styles.collectionContent} aria-labelledby="industry-index-title">
        <div className={styles.pageContainer}>
          <nav className={styles.industryTypeFilter} aria-label="Filter by research type">
            {TYPE_FILTERS.map((filter) => (
              <Link prefetch={false}
                aria-current={filter.type === activeType ? "page" : undefined}
                href={filter.type ? `/reports/industry?type=${filter.type}` : "/reports/industry"}
                key={filter.label}
              >
                {filter.label}
              </Link>
            ))}
          </nav>

          <div className={styles.resultsHeader}>
            <h2 id="industry-index-title">Browse industries</h2>
            <p>{countLabel(total)}</p>
          </div>

          {groups.length ? (
            <>
              <nav aria-labelledby="industry-index-title">
                <ul className={styles.industryIndex}>
                  {groups.map((group) => (
                    <li key={group.slug}>
                      <a href={`#industry-${group.slug}`}>
                        <span>{group.label}</span>
                        <small>{group.publications.length}</small>
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>

              {groups.map((group) => (
                <section
                  aria-labelledby={`industry-${group.slug}-title`}
                  className={styles.industrySection}
                  id={`industry-${group.slug}`}
                  key={group.slug}
                >
                  <header className={styles.industryHeader}>
                    <div>
                      <h2 id={`industry-${group.slug}-title`}>{group.label}</h2>
                      <p>{group.description}</p>
                    </div>
                    <p className={styles.industryCount}>{countLabel(group.publications.length)}</p>
                  </header>
                  <div className={styles.publicationGrid}>
                    {group.publications.map((publication) => (
                      <PublicationCard headingLevel={3} key={publication.id} publication={publication} />
                    ))}
                  </div>
                </section>
              ))}
            </>
          ) : (
            <div className={styles.emptyState}>
              <span aria-hidden="true">⌁</span>
              <h2>No publications yet</h2>
              <p>New research appears here by industry as soon as it is published.</p>
              <Link prefetch={false} href="/reports">View all reports</Link>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
