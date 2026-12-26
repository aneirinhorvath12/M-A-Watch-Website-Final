import Link from "next/link";
import { CoverPreviews } from "@/components/admin/CoverPreviews";
import { CARD_WIDTH } from "@/lib/cover-thumbnail";
import { parsePublicationCoverReference, publicationCoverPath } from "@/lib/managed-images";
import { EmptyState, PageHeader, StatusBadge, adminStyles as styles } from "@/components/admin/AdminUI";
import { d1LikePattern } from "@/lib/d1-query";
import { PUBLICATION_STATUSES, formatAdminDate, titleCaseStatus, type PublicationStatus } from "@/lib/admin-data";
import { requireAdmin } from "@/lib/admin-auth";
import { jobPublicationSql } from "@/lib/job-payload";
import { database } from "@/lib/platform";
import { actionablePublicationWarnings } from "@/lib/publication-warnings";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  title: string;
  type: string;
  status: string;
  publication_date: number;
  updated_at: number;
  parse_warnings: string;
  parse_error: string | null;
  scan_status: string | null;
  has_draft: number;
};

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.slice(0, 160) ?? "";
}

async function MissingCoverPreviews() {
  const { results } = await database().prepare(
    `SELECT id, cover_image_key FROM publications
     WHERE status = 'published' AND cover_image_key IS NOT NULL
       AND json_extract(CASE WHEN json_valid(cover_image_key) THEN cover_image_key END, '$.cardId') IS NULL
     ORDER BY publication_date DESC LIMIT 200`,
  ).all<{ id: string; cover_image_key: string }>();
  const covers = results.flatMap(({ id, cover_image_key }) => {
    const cover = parsePublicationCoverReference(cover_image_key);
    if (!cover || cover.width <= CARD_WIDTH || cover.cardId) return [];
    const src = publicationCoverPath(id, cover.assetId);
    return src ? [{ id, assetId: cover.assetId, src }] : [];
  });
  return <CoverPreviews covers={covers} />;
}

export default async function PublicationsAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireAdmin("/admin/publications");
  const params = await searchParams;
  const page = Math.max(1, Math.min(100_000, Number.parseInt(one(params.page), 10) || 1));
  const q = one(params.q).trim();
  const type = one(params.type);
  const status = one(params.status);
  const conditions: string[] = [];
  const bindings: string[] = [];
  if (["strategic", "legal", "markets"].includes(type)) { conditions.push("type = ?"); bindings.push(type); }
  if (PUBLICATION_STATUSES.includes(status as PublicationStatus)) { conditions.push("status = ?"); bindings.push(status); }
  if (q) {
    conditions.push("(title LIKE ? ESCAPE '\\' OR slug LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\')");
    const like = d1LikePattern(q);
    bindings.push(like, like, like);
  }
  // The unary + drops the column's TEXT affinity. Without it SQLite cannot use
  // the expression index and scans every background job for each report.
  const statement = database().prepare(
    `SELECT id, title, type, status, publication_date, updated_at, parse_warnings, parse_error,
       EXISTS(SELECT 1 FROM publication_drafts WHERE publication_id = publications.id) AS has_draft,
       (SELECT jobs.status FROM background_jobs jobs
        WHERE jobs.type = 'file_scan'
          AND ${jobPublicationSql("jobs")} = +publications.id
        ORDER BY jobs.created_at DESC LIMIT 1) AS scan_status
     FROM publications ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
     ORDER BY updated_at DESC, id ASC LIMIT 201 OFFSET ${(page - 1) * 200}`,
  );
  const result = bindings.length ? await statement.bind(...bindings).all<Row>() : await statement.all<Row>();

  function pageHref(next: number) {
    return "/admin/publications?" + new URLSearchParams({ q, type, status, page: String(next) });
  }
  return (
    <>
      <PageHeader
        eyebrow="Publishing"
        title="Publications"
        description="Upload a PDF or open a report to edit and publish it."
        actions={<div className={styles.buttonRow}>
          {actor.role === "super_user" && <Link className={styles.buttonSecondary} href="/admin/publications/import">Import Squarespace reports</Link>}
          <Link className={styles.button} href="/admin/publications/new">New publication</Link>
        </div>}
      />
      <form className={styles.filters} method="get" aria-label="Filter publications">
        <div className={styles.fieldHalf}>
          <label className={styles.label} htmlFor="publication-search">Search</label>
          <input className={styles.input} id="publication-search" name="q" defaultValue={q} placeholder="Title, summary or slug" />
        </div>
        <div className={styles.fieldQuarter}>
          <label className={styles.label} htmlFor="publication-type">Type</label>
          <select className={styles.select} id="publication-type" name="type" defaultValue={type}>
            <option value="">All types</option><option value="strategic">Strategic</option><option value="legal">Legal</option><option value="markets">Markets</option>
          </select>
        </div>
        <div className={styles.fieldQuarter}>
          <label className={styles.label} htmlFor="publication-status">Status</label>
          <select className={styles.select} id="publication-status" name="status" defaultValue={status}>
            <option value="">All statuses</option>
            {PUBLICATION_STATUSES.map((item) => <option key={item} value={item}>{titleCaseStatus(item)}</option>)}
          </select>
        </div>
        <div className={`${styles.fieldWide} ${styles.inlineActions}`}>
          <button className={styles.buttonSecondary} type="submit">Apply filters</button>
          <Link className={styles.buttonQuiet} href="/admin/publications">Clear</Link>
        </div>
      </form>

      <section className={styles.panel} aria-label="Publication records">
        {result.results.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Publication</th><th>Type</th><th>Status</th><th>Publication date</th><th>Updated</th><th>Attention</th><th>Action</th></tr></thead>
              <tbody>
                {result.results.slice(0, 200).map((item) => {
                  const warningCount = actionablePublicationWarnings(
                    item.parse_warnings,
                  ).length;
                  const attention = item.parse_error
                    ? "Check PDF"
                    : warningCount
                      ? "Check draft"
                      : ["uploaded", "parsing"].includes(item.status) && item.scan_status
                        ? `Security scan ${item.scan_status}`
                        : null;
                  return (
                    <tr key={item.id}>
                      <td><Link className={styles.primaryCell} href={`/admin/publications/${item.id}`}>{item.title}</Link></td>
                      <td>{titleCaseStatus(item.type)}</td>
                      <td><StatusBadge value={item.status==="parsing"?"Preparing article":item.status==="uploaded"?"Checking PDF":titleCaseStatus(item.status)} /></td>
                      <td>{formatAdminDate(item.publication_date)}</td>
                      <td>{formatAdminDate(item.updated_at, true)}</td>
                      <td>{attention ? <StatusBadge value={titleCaseStatus(attention)} /> : "—"}</td>
                      <td><Link className={styles.buttonQuiet} href={`/admin/publications/${item.id}`}>{item.status === "published" ? (item.has_draft ? "Resume draft" : "Edit report") : item.status === "draft" ? "Edit" : "Open"}</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={q || type || status ? "No publications match" : "No publications yet"}>
            {q || type || status ? <>Change or clear the current filters.</> : <>Choose New publication to upload a PDF.</>}
          </EmptyState>
        )}
      </section>
      {(page > 1 || result.results.length > 200) && <nav className={styles.buttonRow} aria-label="Publication pages">
        {page > 1 && <Link className={styles.buttonSecondary} href={pageHref(page - 1)}>Previous page</Link>}
        <span>Page {page}</span>
        {result.results.length > 200 && <Link className={styles.buttonSecondary} href={pageHref(page + 1)}>Next page</Link>}
      </nav>}
      {actor.role === "super_user" && <MissingCoverPreviews />}
    </>
  );
}
