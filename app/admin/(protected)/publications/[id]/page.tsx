import { PublicationEditSession, ReportViews } from "@/components/admin/PublicationEditSession";
import { isWebImport } from "@/lib/publications/web-import";
import { env } from "cloudflare:workers";
import Link from "next/link";
import { ReportCover } from "@/components/publications/ReportCover";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/ActionForm";
import { IndustrySelect, Panel, StatusBadge, adminStyles as styles } from "@/components/admin/AdminUI";
import { PublicationJobStatus } from "@/components/admin/PublicationJobStatus";
import { ReportCredits } from "@/components/admin/ReportCredits";
import { reportCredits } from "@/lib/publications/credits";
import { LiveReportEditor } from "@/components/admin/LiveReportEditor";
import { getDraft, workingCopy } from "@/lib/publications/live-draft";
import { ReportStudio } from "@/components/admin/ReportStudio";
import type { ArticleBlock } from "@/lib/publications/types";
import { validateArticleBlocks } from "@/lib/article-block-validation";
import ui from "@/components/admin/report-studio.module.css";
import { requireAdmin } from "@/lib/admin-auth";
import { formatAdminDate, getPublicationAdmin } from "@/lib/admin-data";
import { advisorInputs } from "@/lib/publications/advisors";
import { publicationCoverFromStored } from "@/lib/managed-images";
import { resolveMalwareProvider } from "@/lib/malware-provider";
import { resolveParserProvider } from "@/lib/parser/provider";
import { jobPublicationSql } from "@/lib/job-payload";
import { database, privateFiles, safeJson } from "@/lib/platform";
import {
  actionablePublicationWarnings,
} from "@/lib/publication-warnings";

export const dynamic = "force-dynamic";

type RevisionRow = { report_details: number | null; source_pdf_key: string | null; id: string; revision_number: number; note: string | null; created_at: number; created_by_name: string | null };
type JobRow = { id: string; type: string; status: string; error: string | null; created_at: number; updated_at: number };

function londonDateTimeValue(value: number | null): string {
  if (!value) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(value)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export default async function PublicationReviewPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{view?:string}> }) {
  const { id } = await params;
  await requireAdmin(`/admin/publications/${encodeURIComponent(id)}`);
  const publication = await getPublicationAdmin(id);
  if (!publication) notFound();
  const [revisions, jobs, object] = await Promise.all([
    database().prepare(
      `SELECT revisions.id, revisions.revision_number, revisions.note, revisions.created_at, revisions.source_pdf_key,
              CASE WHEN revisions.report_details IS NOT NULL THEN 1 END AS report_details,
              users.name AS created_by_name
       FROM publication_revisions revisions LEFT JOIN admin_users users ON users.id = revisions.created_by
       WHERE revisions.publication_id = ? ORDER BY revisions.revision_number DESC LIMIT 30`,
    ).bind(id).all<RevisionRow>(),
    database().prepare(
      `SELECT id, type, status, error, created_at, updated_at FROM background_jobs
       WHERE ${jobPublicationSql()} = ? ORDER BY created_at DESC LIMIT 12`,
    ).bind(id).all<JobRow>(),
    publication.source_pdf_key ? privateFiles().head(publication.source_pdf_key) : Promise.resolve(null),
  ]);
  const warnings = actionablePublicationWarnings(publication.parse_warnings);
  const firms = advisorInputs(publication.advisors);
  const authors = safeJson<string[]>(publication.authors, []);
  const cover = publicationCoverFromStored(publication.cover_image_key, publication.id);
  const scanJob = jobs.results.find((job) => job.type === "file_scan");
  const scanStatus = !object
    ? "missing"
    : scanJob?.status === "succeeded" && object.customMetadata?.scanStatus === "clean"
      ? "succeeded"
      : scanJob?.status === "failed" || object.customMetadata?.scanStatus === "rejected"
        ? "failed"
        : scanJob?.status ?? "queued";
  const runtime = env as Parameters<typeof resolveMalwareProvider>[0] &
    Parameters<typeof resolveParserProvider>[0];
  const malwareScannerConfigured = Boolean(resolveMalwareProvider(runtime));
  const parserConfigured =
    publication.type === "markets" || Boolean(resolveParserProvider(runtime));
  const base = "/admin/publications/" + id;
  const details = (await searchParams).view === "details";
  const { status } = publication;
  const webImport = isWebImport(publication);
  const markets = publication.type === "markets" && !webImport;
  const archived = status === "archived";
  const clean = webImport || scanStatus === "succeeded";
  const blocked = ["held","failed","missing"].includes(scanStatus) || (!malwareScannerConfigured && !clean);
  const processing = status === "uploaded" || status === "parsing";
  const blocks = safeJson<ArticleBlock[] | null>(publication.web_body,null);
  const valid = blocks !== null && validateArticleBlocks(blocks);
  if (status === "published") {
    const draft = await getDraft(id);
    const copy = workingCopy(publication, draft);
    const body = safeJson<unknown>(copy.web_body, null);
    if (!validateArticleBlocks(body) || (draft && draft.base_updated_at !== publication.updated_at)) {
      return <p role="alert">We could not open this draft safely. The live report is unchanged.</p>;
    }
    return <LiveReportEditor key={draft?.version ?? publication.updated_at}
      id={id} base={publication.updated_at} version={draft?.version ?? null}
      liveTitle={publication.title} liveCover={cover?.src} details={details || markets} pdfOnly={markets}
      source={webImport ? null : "/api/files/publications/" + id + "/source"}
      initial={body} cover={publicationCoverFromStored(copy.cover_image_key, id)}
      fields={{ title: copy.title, summary: copy.summary, chapter: copy.chapter ?? "",
        date: new Date(copy.publication_date).toISOString().slice(0,10),
        credits: reportCredits(safeJson<string[]>(copy.authors, []), copy.contributors),
        industry: copy.industry ?? "",
        ...advisorInputs(copy.advisors), featured: Boolean(copy.featured) }}
      revisions={revisions.results.map(revision => ({
        id: revision.id, number: revision.revision_number, date: formatAdminDate(revision.created_at, true),
        full: revision.report_details !== null, compatible: revision.source_pdf_key === publication.source_pdf_key,
      }))} />;
  }
  const label = archived ? "Archived" : status === "scheduled" ? "Scheduled" :
    !webImport && blocked ? "Check PDF" : processing ? "Preparing" : status === "parse_failed" ? "Needs attention" : "Private draft";
  function action(intent:string, text:string, confirmation?:string) {
    return <ActionForm action={"/api"+base} method="PATCH" submitLabel={text} buttonTone={intent==="archive"?"danger":"secondary"} confirmation={confirmation}>
      <input type="hidden" name="intent" value={intent}/>
    </ActionForm>;
  }

  return (
    <div className={ui.workspace}>
      <PublicationEditSession key={id} initial={publication.edit_version}>
      <Link className={ui.back} href="/admin/publications">All publications</Link>
      <div className={ui.heading}><h1>{publication.title}</h1><StatusBadge value={label}/></div>
      <ReportViews base={base} initialDetails={details} details={<>
      <Panel title="Report details">
        <div className={styles.panelBody}>
          <ActionForm action={`/api/admin/publications/${id}`} method="PATCH" submitLabel="Save report details">
            <input type="hidden" name="intent" value="save" />
            <input type="hidden" name="featuredPresent" value="true" />
            <div className={styles.formGrid}>
              <div className={styles.fieldHalf}><label className={styles.label} htmlFor="title">Title</label><input className={styles.input} id="title" name="title" defaultValue={publication.title} required /></div>
              <div className={styles.fieldHalf}><label className={styles.label} htmlFor="slug">URL ending</label><input className={styles.input} id="slug" name="slug" defaultValue={publication.slug} required /></div>
              <div className={styles.fieldWide}><label className={styles.label} htmlFor="summary">Summary</label><textarea className={styles.textarea} id="summary" name="summary" defaultValue={publication.summary} /></div>
              <div className={styles.fieldWide}>
                <ReportCredits initial={reportCredits(authors, publication.contributors)} />
              </div>
              <div className={styles.fieldThird}><label className={styles.label} htmlFor="publicationDate">Publication date</label><input className={styles.input} id="publicationDate" name="publicationDate" type="date" defaultValue={new Date(publication.publication_date).toISOString().slice(0, 10)} required /></div>
              <div className={styles.fieldThird}><label className={styles.label} htmlFor="chapter">Team (optional)</label><input className={styles.input} id="chapter" name="chapter" defaultValue={publication.chapter ?? ""} /></div>
              <div className={styles.fieldThird}><label className={styles.label} htmlFor="industry">Industry</label><IndustrySelect id="industry" defaultValue={publication.industry ?? ""} /></div>
              {(["financialAdvisors", "legalAdvisors", "otherAdvisors"] as const).map(key =>
                key !== "otherAdvisors" || firms[key] ? (
                  <div className={styles.fieldHalf} key={key}>
                    <label className={styles.label} htmlFor={key}>
                      {key === "financialAdvisors" ? "Financial advisors" : key === "legalAdvisors" ? "Legal advisors" : "Other advisors"}
                    </label>
                    <input className={styles.input} id={key} name={key} maxLength={2000}
                      defaultValue={firms[key]} placeholder="Separate firms with commas" />
                  </div>
                ) : null)}
              <div className={styles.fieldWide}><label className={styles.checkboxRow}><input type="checkbox" name="featured" value="true" defaultChecked={Boolean(publication.featured)} /> Feature on the homepage</label><span className={styles.hint}>Each division gets one spot. The newest featured report with a cover wins. If none are featured, we show the latest report with a cover.</span></div>
            </div>
          </ActionForm>
        </div>
      </Panel>

      <Panel title="Cover image" meta="Optional · shown on cards and report pages">
        <div className={styles.panelBody}>
          {cover ? (
            <div className={styles.previewBox}>
              <ReportCover cover={cover} type={publication.type} placement="admin" />
              <p className={styles.hint}>{cover.alt} · {cover.width} × {cover.height}px</p>
            </div>
          ) : <p className={styles.emptyText}>No cover is set. The M&A Watch cover will appear by default.</p>}
          {publication.status !== "archived" ? (
            <ActionForm
              action={`/api/admin/publications/${id}/cover`}
              mode="cover"
              submitLabel={cover ? "Replace cover" : "Upload cover"}
              pendingLabel="Uploading…"
              buttonTone="secondary"
            >
              <div className={styles.formGrid}>
                <div className={styles.fieldWide}><label className={styles.label} htmlFor="cover">JPEG, PNG or WebP cover</label><input className={styles.input} id="cover" name="cover" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" required /></div>
                <div className={styles.fieldWide}><label className={styles.label} htmlFor="coverAlt">Cover description</label><input className={styles.input} id="coverAlt" name="alt" defaultValue={cover?.alt ?? ""} maxLength={300} required /><span className={styles.hint}>Describe what the cover shows for readers who can’t see it.</span></div>
              </div>
            </ActionForm>
          ) : null}
          {cover ? (
            <ActionForm
              action={`/api/admin/publications/${id}/cover`}
              method="DELETE"
              submitLabel="Remove cover"
              buttonTone="danger"
              confirmation="Remove this cover and use the default M&A Watch cover? This can take up to five minutes."
            />
          ) : null}
        </div>
      </Panel>
      </>}>
      {archived ? <div className={ui.empty}>
        <h2>This report is archived</h2><p>Restore it to edit it again.</p>
        {action("restore","Restore draft")}
      </div> : (processing || status==="parse_failed") && blocked ? <div className={ui.empty}>
        <h2>We couldn’t check this PDF</h2><p>{scanStatus==="held"?"This file was put on hold.":"The file did not pass the security check or the scanner is unavailable."} Check the file before uploading a replacement.</p>
        <p>Open More options and select Replace PDF.</p>
      </div> : status==="parse_failed" || (processing && clean && !parserConfigured) ? <div className={ui.empty}>
        <h2>We couldn’t turn this PDF into an article</h2>
        <p>You can write the article here or replace the PDF below.</p>
        {action("manual_draft","Start writing")}
      </div> : processing ? (
        <PublicationJobStatus publicationId={id} initialStatus={status} markets={markets}/>
      ) : valid ? (
        <ReportStudio id={id} initial={blocks}
          title={publication.title} status={status} markets={markets} clean={clean} webImport={webImport} warnings={warnings}
          scheduled={londonDateTimeValue(publication.scheduled_at)} />
      ) : <p role="alert">This version could not be opened safely. Choose a previous version in More options.</p>}
      </ReportViews>
      <details className={ui.options} id="replace-pdf">
        <summary>More options</summary>
        <div className={styles.buttonRow}>
          {!archived && action("archive","Archive report","Archive this report? It will no longer appear publicly. You can restore it later.")}
          {status==="scheduled" && action("unpublish","Cancel schedule and edit","Cancel the scheduled publication and return to draft?")}
          {processing && !markets && !blocked && action("manual_draft","Write manually instead","Stop automatic conversion and edit manually? The scan must still pass before publication.")}
        </div>
      {!webImport && <div>
        <Panel title="Replace PDF" meta="You can still restore earlier versions.">
          <div className={styles.panelBody}>
            <ActionForm action={`/api/admin/publications/${id}`} method="PATCH" mode="form-data" submitLabel="Upload replacement" pendingLabel="Uploading…" buttonTone="secondary" confirmation="Replace this PDF and start a new scan? The current draft will remain in the version history.">
              <input type="hidden" name="confirmReplace" value="true" />
              <div className={styles.fieldWide}><label className={styles.label} htmlFor="sourcePdf">Replacement PDF</label><input className={styles.input} id="sourcePdf" name="sourcePdf" type="file" accept="application/pdf,.pdf" required /></div>
            </ActionForm>
          </div>
        </Panel>

      </div>}

      <Panel title="Previous versions" meta={`${revisions.results.length} retained`}>
        {revisions.results.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Revision</th>
                  <th>Note</th>
                  <th>Editor</th>
                  <th>Created</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {revisions.results.map((revision) => (
                  <tr key={revision.id}>
                    <td>#{revision.revision_number}</td>
                    <td>{revision.note?.match(/parser|extract|adobe/i) ? "PDF conversion or review" : revision.note ?? "Article saved"}</td>
                    <td>{revision.created_by_name ?? "System"}</td>
                    <td>{formatAdminDate(revision.created_at, true)}</td>
                    <td>
                      <ActionForm
                        action={`/api/admin/publications/${id}/revisions/${revision.id}`}
                        method="POST"
                        submitLabel="Restore version"
                        pendingLabel="Applying…"
                        buttonTone="quiet"
                        confirmation={`Restore version #${revision.revision_number} as a private draft? Your current article will be saved. This will take the report offline and cancel any scheduled publication.`}
                      >
                        <input type="hidden" name="confirmApply" value="true" />
                      </ActionForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={styles.empty}>
            <h2 className={styles.emptyTitle}>No revisions yet</h2>
            <p className={styles.emptyText}>Saved article and source revisions will be retained here.</p>
          </div>
        )}
      </Panel>
      </details>
      </PublicationEditSession>
    </div>
  );
}
