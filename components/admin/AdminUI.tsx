import Link from "next/link";
import { INDUSTRIES } from "@/lib/publications/industries";
import styles from "./admin.module.css";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className={styles.pageHeader}>
      <div>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1 className={styles.pageTitle}>{title}</h1>
        {description ? <p className={styles.pageDescription}>{description}</p> : null}
      </div>
      {actions ? <div className={styles.headerActions}>{actions}</div> : null}
    </header>
  );
}

export function directoryPage<T>(matches: T[], requested?: string) {
  const size = 25;
  const pages = Math.max(1, Math.ceil(matches.length / size));
  const number = Number(requested);
  const page = Number.isSafeInteger(number) && number > 1 ? Math.min(number, pages) : 1;
  return { page, pages, shown: matches.slice((page - 1) * size, page * size) };
}

export function DirectoryPager({ page, pages, url }: {
  page: number; pages: number; url: (page: number) => string;
}) {
  if (pages <= 1) return null;
  return (
    <nav className={styles.panelHeader} aria-label="Directory pages">
      <span className={styles.panelMeta}>Page {page} of {pages}</span>
      <div className={styles.inlineActions}>
        {page > 1 && <Link className={styles.buttonSecondary} prefetch={false} href={url(page - 1)}>Previous</Link>}
        {page < pages && <Link className={styles.buttonSecondary} prefetch={false} href={url(page + 1)}>Next</Link>}
      </div>
    </nav>
  );
}

export function StatusBadge({ value }: { value: string }) {
  const normalised = value.toLowerCase().replace(/\s+/g, "_");
  const good = ["active", "published", "accepted", "open", "succeeded", "live"].includes(normalised);
  const danger = ["disabled", "rejected", "parse_failed", "failed", "closed"].includes(normalised);
  const warning = ["invited", "review", "scheduled", "parsing", "uploaded", "new", "queued", "awaiting_consent"].includes(normalised);
  const tone = good ? styles.statusGood : danger ? styles.statusDanger : warning ? styles.statusWarning : "";
  return <span className={`${styles.status} ${tone}`}>{value.replace(/_/g, " ")}</span>;
}

export function EmptyState({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={styles.empty}>
      <h2 className={styles.emptyTitle}>{title}</h2>
      <div className={styles.emptyText}>{children}</div>
    </div>
  );
}

export function Panel({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>{title}</h2>
        {meta ? <div className={styles.panelMeta}>{meta}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function StatCard({
  label,
  value,
  note,
  href,
  tone,
}: {
  label: string;
  value: string | number;
  note?: string;
  /** Makes the whole card a link to the matching list. */
  href?: string;
  /** Highlights the figure when it represents work that needs action. */
  tone?: "attention";
}) {
  const className = `${styles.statCard} ${tone === "attention" ? styles.statCardAttention : ""} ${href ? styles.statCardLink : ""}`;
  const body = (
    <>
      <div className={styles.statLabel}>{label}</div>
      <div className={styles.statValue}>{value}</div>
      {note ? <div className={styles.statNote}>{note}</div> : null}
    </>
  );
  return href ? <Link className={className} href={href}>{body}</Link> : <div className={className}>{body}</div>;
}

export { styles as adminStyles };

/** Industry Watch classification picker shared by the publication forms. */
export function IndustrySelect({ id, defaultValue = "" }: { id: string; defaultValue?: string }) {
  return (
    <select className={styles.select} id={id} name="industry" defaultValue={defaultValue}>
      <option value="">Not classified</option>
      {INDUSTRIES.map((industry) => (
        <option key={industry.slug} value={industry.slug}>{industry.label}</option>
      ))}
    </select>
  );
}
