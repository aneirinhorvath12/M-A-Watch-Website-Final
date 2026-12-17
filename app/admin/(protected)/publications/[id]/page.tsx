import { env } from "cloudflare:workers";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/ActionForm";
import { IndustrySelect, Panel, StatusBadge, adminStyles as styles } from "@/components/admin/AdminUI";
import { PublicationJobStatus } from "@/components/admin/PublicationJobStatus";
import { ReportStudio } from "@/components/admin/ReportStudio";
import type { ArticleBlock } from "@/lib/publications/types";
import { validateArticleBlocks } from "@/lib/article-block-validation";
import ui from "@/components/admin/report-studio.module.css";
import { requireAdmin } from "@/lib/admin-auth";
import { formatAdminDate, getPublicationAdmin, titleCaseStatus } from "@/lib/admin-data";
import { advisorsFromStored } from "@/lib/publications/advisors";
import { publicationCoverFromStored } from "@/lib/managed-images";
import { resolveMalwareProvider } from "@/lib/malware-provider";
import { resolveParserProvider } from "@/lib/parser/provider";
import { database, privateFiles, safeJson } from "@/lib/platform";
import {
  actionablePublicationWarnings,
} from "@/lib/publication-warnings";

export const dynamic = "force-dynamic";

type RevisionRow = { id: string; revision_number: number; note: string | null; created_at: number; created_by_name: string | null };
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
      `SELECT revisions.id, revisions.revision_number, revisions.note, revisions.created_at,
              users.name AS created_by_name
       FROM publication_revisions revisions LEFT JOIN admin_users users ON users.id = revisions.created_by
       WHERE revisions.publication_id = ? ORDER BY revisions.revision_number DESC LIMIT 30`,
    ).bind(id).all<RevisionRow>(),
    database().prepare(
      `SELECT id, type, status, error, created_at, updated_at FROM background_jobs
       WHERE json_extract(payload, '$.publicationId') = ? ORDER BY created_at DESC LIMIT 12`,
    ).bind(id).all<JobRow>(),
    publication.source_pdf_key ? privateFiles().head(publication.source_pdf_key) : Promise.resolve(null),
  ]);
  const warnings = actionablePublicationWarnings(publication.parse_warnings);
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
  const markets = publication.type === "markets";
  const archived = status === "archived";
  const clean = scanStatus === "succeeded";
  const blocked = ["held","failed","missing"].includes(scanStatus) || (!malwareScannerConfigured && !clean);
  const processing = status === "uploaded" || status === "parsing";
  const blocks = safeJson<ArticleBlock[] | null>(publication.web_body,null);
  const valid = blocks !== null && validateArticleBlocks(blocks);
  const label = archived ? "Archived" : status === "published" ? "Published" : status === "scheduled" ? "Scheduled" :
    blocked ? "Check PDF" : processing ? "Preparing" : status === "parse_failed" ? "Needs attention" : "Private draft";
  function action(intent:string, text:string, confirmation?:string) {
    return <ActionForm action={"/api"+base} method="PATCH" submitLabel={text} buttonTone={intent==="archive"?"danger":"secondary"} confirmation={confirmation}>
      <input type="hidden" name="intent" value={intent}/>
    </ActionForm>;
  }

  return (
    <div className={ui.workspace}>
      <Link className={ui.back} href="/admin/publications">All publications</Link>
      <div className={ui.heading}><h1>{publication.title}</h1><StatusBadge value={label}/></div>
      <nav className={ui.tabs} aria-label="Report views">
        <Link href={base} aria-current={!details?"page":undefined}>Publishing</Link>
        <Link href={base+"?view=details"} aria-current={details?"page":undefined}>Report details</Link>
      </nav>
      {details ? <>
      <Panel title="Report details">
        <div className={styles.panelBody}>
          <ActionForm action={`/api/admin/publications/${id}`} method="PATCH" submitLabel="Save report details">
            <input type="hidden" name="intent" value="save" />
            <input type="hidden" name="expectedUpdatedAt" value={publication.updated_at} />
            <input type="hidden" name="featuredPresent" value="true" />
            <div className={styles.formGrid}>
              <div className={styles.fieldHalf}><label className={styles.label} htmlFor="title">Title</label><input className={styles.input} id="title" name="title" defaultValue={publication.title} required /></div>
              <div className={styles.fieldHalf}><label className={styles.label} htmlFor="slug">URL ending</label><input className={styles.input} id="slug" name="slug" defaultValue={publication.slug} required /></div>
              <div className={styles.fieldWide}><label className={styles.label} htmlFor="summary">Summary</label><textarea className={styles.textarea} id="summary" name="summary" defaultValue={publication.summary} /></div>
              <div className={styles.fieldThird}><label className={styles.label} htmlFor="publicationDate">Publication date</label><input className={styles.input} id="publicationDate" name="publicationDate" type="date" defaultValue={new Date(publication.publication_date).toISOString().slice(0, 10)} required /></div>
              <div className={styles.fieldThird}><label className={styles.label} htmlFor="authors">Authors</label><input className={styles.input} id="authors" name="authors" defaultValue={authors.join(", ")} /></div>
              <div className={styles.fieldThird}><label className={styles.label} htmlFor="chapter">Team</label><input className={styles.input} id="chapter" name="chapter" defaultValue={publication.chapter ?? ""} /></div>
              <div className={styles.fieldThird}><label className={styles.label} htmlFor="industry">Industry</label><IndustrySelect id="industry" defaultValue={publication.industry ?? ""} /><span className={styles.hint}>Groups the report on Industry Watch.</span></div>
              <div className={styles.fieldWide}><label className={styles.label} htmlFor="advisors">Advisors</label><input className={styles.input} id="advisors" name="advisors" maxLength={2000} defaultValue={advisorsFromStored(publication.advisors).join(", ")} placeholder="Separate firms with commas" /><span className={styles.hint}>Banks, law firms and other advisers on the deal. Use the same spelling each time so the Advisor filter groups reports together.</span></div>
              <div className={styles.fieldWide}><label className={styles.checkboxRow}><input type="checkbox" name="featured" value="true" defaultChecked={Boolean(publication.featured)} /> Feature when published</label></div>
            </div>
          </ActionForm>
        </div>
      </Panel>

      <Panel title="Cover image" meta="Optional · shown on cards and report pages">
        <div className={styles.panelBody}>
          {cover ? (
            <div className={styles.previewBox}>
              <Image
                src={cover.src}
                alt={cover.alt}
                width={cover.width}
                height={cover.height}
                sizes="(max-width: 800px) 100vw, 520px"
                unoptimized
              />
              <p className={styles.hint}>{cover.alt} · {cover.width} × {cover.height}px</p>
            </div>
          ) : <p className={styles.emptyText}>No cover is set. The M&A Watch cover will appear by default.</p>}
          {publication.status !== "archived" ? (
            <ActionForm
              action={`/api/admin/publications/${id}/cover`}
              mode="form-data"
              submitLabel={cover ? "Replace cover" : "Upload cover"}
              pendingLabel="Uploading…"
              buttonTone="secondary"
            >
              <div className={styles.formGrid}>
                <div className={styles.fieldWide}><label className={styles.label} htmlFor="cover">JPEG, PNG or WebP cover</label><input className={styles.input} id="cover" name="cover" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" required /></div>
                <div className={styles.fieldWide}><label className={styles.label} htmlFor="coverAlt">Alternative text</label><input className={styles.input} id="coverAlt" name="alt" defaultValue={cover?.alt ?? ""} maxLength={300} required /><span className={styles.hint}>Describe the cover&apos;s meaningful visual content; do not repeat “image of”.</span></div>
              </div>
            </ActionForm>
          ) : null}
          {cover ? (
            <ActionForm
              action={`/api/admin/publications/${id}/cover`}
              method="DELETE"
              submitLabel="Remove cover"
              buttonTone="danger"
              confirmation="Remove this cover? Public pages will return to the branded fallback artwork; an already loaded image may remain cached for up to five minutes."
            />
          ) : null}
        </div>
      </Panel>


      </> : archived ? <div className={ui.empty}>
        <h2>This report is archived</h2><p>Restore it to edit it again.</p>
        {action("restore","Restore draft")}
      </div> : status==="published" ? <div className={ui.empty}>
        <h2>Your report is live</h2><Link href={"/preview/publications/"+id} target="_blank">View report</Link>
        <p>To change the article, take it offline and return it to drafts.</p>
        {action("unpublish","Return to draft","Remove this report from the public site and return it to drafts?")}
      </div> : processing && blocked ? <div className={ui.empty}>
        <h2>We couldn’t check this PDF</h2><p>{scanStatus==="held"?"This file was put on hold.":"The file did not pass the security check or the scanner is unavailable."} Check the file before uploading a replacement.</p>
        <p>Open More options and select Replace PDF.</p>
      </div> : status==="parse_failed" || (processing && clean && !parserConfigured) ? <div className={ui.empty}>
        <h2>We couldn’t turn this PDF into an article</h2>
        <p>You can write the article here or replace the PDF below.</p>
        {action("manual_draft","Start writing")}
      </div> : processing ? (
        <PublicationJobStatus publicationId={id} initialStatus={status} markets={markets}/>
      ) : valid ? (
        <ReportStudio key={id+"-"+publication.updated_at} id={id} initial={blocks} updatedAt={publication.updated_at}
          title={publication.title} status={status} markets={markets} clean={clean} warnings={warnings}
          scheduled={londonDateTimeValue(publication.scheduled_at)} />
      ) : <p role="alert">This version could not be opened safely. Choose a previous version in More options.</p>}
      <details className={ui.options} id="replace-pdf">
        <summary>More options</summary>
        <div className={styles.buttonRow}>
          {!archived && action("archive","Archive report","Archive this report? It will no longer appear publicly. You can restore it later.")}
          {status==="scheduled" && action("unpublish","Cancel schedule and edit","Cancel the scheduled publication and return to draft?")}
          {processing && !markets && !blocked && action("manual_draft","Write manually instead","Stop automatic conversion and edit manually? The scan must still pass before publication.")}
        </div>
      <div className={styles.gridTwo}>
        <Panel title="Replace PDF" meta="Prior revisions remain available">
          <div className={styles.panelBody}>
            <ActionForm action={`/api/admin/publications/${id}`} method="PATCH" mode="form-data" submitLabel="Upload replacement" pendingLabel="Uploading…" buttonTone="secondary" confirmation="Replace this PDF and start a new scan? The current draft will remain in the version history.">
              <input type="hidden" name="confirmReplace" value="true" />
              <div className={styles.fieldWide}><label className={styles.label} htmlFor="sourcePdf">Replacement PDF</label><input className={styles.input} id="sourcePdf" name="sourcePdf" type="file" accept="application/pdf,.pdf" required /></div>
            </ActionForm>
          </div>
        </Panel>
        <Panel title="Processing history" meta={`${jobs.results.length} recent job${jobs.results.length === 1 ? "" : "s"}`}>
          <div className={styles.panelBody}>
            {jobs.results.length ? <ul className={styles.timeline}>{jobs.results.map((job) => <li className={styles.timelineItem} key={job.id}><div className={styles.timelineTitle}>{titleCaseStatus(job.type)} · <StatusBadge value={titleCaseStatus(job.status)} /></div><div className={styles.timelineMeta}>{formatAdminDate(job.updated_at, true)}</div>{job.error ? <p className={styles.noteBody}>{job.error}</p> : null}</li>)}</ul> : <p className={styles.emptyText}>No background work has been recorded.</p>}
          </div>
        </Panel>
      </div>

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
                    <td>{revision.note ?? "Editorial revision"}</td>
                    <td>{revision.created_by_name ?? "System"}</td>
                    <td>{formatAdminDate(revision.created_at, true)}</td>
                    <td>
                      <ActionForm
                        action={`/api/admin/publications/${id}/revisions/${revision.id}`}
                        method="POST"
                        submitLabel="Restore version"
                        pendingLabel="Applying…"
                        buttonTone="quiet"
                        confirmation={`Apply revision #${revision.revision_number}? The current body will be retained as a snapshot and this publication will move to Draft, removing it from the public website or schedule.`}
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
    </div>
  );
}
