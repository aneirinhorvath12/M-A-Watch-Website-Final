import { apiError, authorizeAdminRequest, readJsonObject, splitList, stringValue } from "@/lib/admin-api";
import { getPublicationAdmin, type PublicationAdminRow } from "@/lib/admin-data";
import { createId, database, safeJson } from "@/lib/platform";
import { meaningfulImageAlt, parsePublicationCoverReference } from "@/lib/managed-images";
import { validatePublicationRevision } from "@/lib/publication-revision-validation";
import { publicationSearchText } from "@/lib/publication-search-text";
import { boundedSearchText } from "@/lib/text-limits";
import { advisorError, advisorFields, advisorsFromStored, updateAdvisors } from "@/lib/publications/advisors";
import { industryFromStored } from "@/lib/publications/industries";
import { scanReady } from "@/lib/publications/scan-ready";
import { parseCredits } from "@/lib/publications/credits";
import { isWebImport } from "@/lib/publications/web-import";
import {
  changedFields, conflict, getDraft, releaseUnusedCover, reportFields, saveDraft, workingCopy,
  type Draft, type ReportCopy,
} from "@/lib/publications/live-draft";

export const dynamic = "force-dynamic";

function applyEdits(copy: ReportCopy, edits: Record<string, unknown>, pdfOnly: boolean) {
  const advisors = updateAdvisors(copy.advisors ?? "[]", edits);
  if (advisors === null) return advisorError;
  copy.advisors = advisors;
  // Never accept a new slug, file key, publication status or scan result from the browser.
  for (const [key, value] of Object.entries(edits)) {
    if (key === "advisors" || advisorFields.some(field => field === key)) continue;
    if (key === "credits") {
      const credits = parseCredits(value);
      if (!credits || edits.authors !== undefined) return "Check the names and roles in Credits.";
      copy.authors = JSON.stringify(credits.authors);
      copy.contributors = JSON.stringify(credits.contributors);
    } else if (key === "featured" && typeof value === "boolean") {
      copy.featured = Number(value);
    } else if (key === "removeCover" && value === true) {
      copy.cover_image_key = null;
    } else if (key === "body" && !pdfOnly) {
      const checked = validatePublicationRevision(JSON.stringify(value), "[]");
      if (!checked.ok) return checked.error;
      copy.web_body = checked.value.webBody;
    } else if (typeof value !== "string") return "Check the report details.";
    else if (key === "title" && value.length <= 220) copy.title = stringValue(value, 220);
    else if (key === "summary" && value.length <= 1200) copy.summary = stringValue(value, 1200);
    else if (key === "chapter" && value.length <= 180) copy.chapter = stringValue(value, 180) || null;
    else if (key === "authors" && value.length <= 5100) copy.authors = JSON.stringify(splitList(value));
    else if (key === "industry") {
      const industry = industryFromStored(value);
      if (value && !industry) return "Choose an industry from the list.";
      copy.industry = industry ?? null;
    } else if (key === "date") {
      const date = Date.parse(value + "T12:00:00.000Z");
      if (!Number.isFinite(date) || new Date(date).toISOString().slice(0, 10) !== value) return "Choose a valid date.";
      copy.publication_date = date;
    } else if (key === "coverAlt") {
      const ref = parsePublicationCoverReference(copy.cover_image_key);
      const alt = meaningfulImageAlt(value);
      if (!ref || !alt) return "Describe the cover image.";
      copy.cover_image_key = JSON.stringify({ ...ref, alt });
    } else return "Check the length and format of your changes.";
  }
}

type Revision = { id: string; report_details: string | null; web_body: string; source_pdf_key: string | null };

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request, { mutation: true });
  if (!auth.ok) return auth.response;
  const actor = auth.actor.id;
  const { id } = await params;
  const payload = await readJsonObject(request);
  if (!payload) return apiError("Could not read these edits.", 400);
  const live = await getPublicationAdmin(id);
  if (!live) return apiError("Report not found.", 404);
  if (live.status !== "published" || live.updated_at !== payload.base) return apiError(conflict, 409);
  const draft = await getDraft(id);
  if ((draft?.version ?? null) !== payload.version || (draft && draft.base_updated_at !== live.updated_at)) {
    return apiError(conflict, 409);
  }

  const db = database();
  const copy = workingCopy(live, draft);
  const { action } = payload;
  const pdfOnly = live.type === "markets" && !isWebImport(live);
  const now = Math.max(Date.now(), live.updated_at + 1);
  if (action === "discard" || action === "withdraw") {
    if (action === "discard" && !draft) return apiError(conflict, 409);
    if (action === "withdraw" && draft) return apiError("Publish or discard your edits before taking this report offline.", 409);
    // Taking a report offline keeps the version that was public in its history.
    const revision = createId("revision");
    const change = action === "discard"
      ? db.prepare("DELETE FROM publication_drafts WHERE publication_id=? AND version=?").bind(id, draft!.version)
      : db.prepare(`UPDATE publications SET status='draft', published_at=NULL, updated_at=?, updated_by=?
          WHERE id=? AND EXISTS (SELECT 1 FROM publication_revisions WHERE id=?)`).bind(now, actor, id, revision);
    const results = await db.batch([
      ...(action === "withdraw" ? [snapshotLive(revision, live, null, actor, now)] : []),
      change,
      db.prepare(`INSERT INTO audit_log
      (id,actor_id,action,entity_type,entity_id,metadata,created_at)
      SELECT ?,?,?,'publication',?,'{}',? WHERE changes()=1`)
        .bind(createId("audit"), actor, "publication." + action, id, now),
    ]);
    if (!results.at(-1)?.meta.changes) return apiError(conflict, 409);
    if (draft) await releaseUnusedCover(id, copy.cover_image_key);
    return Response.json({ ok: true });
  }

  if (action === "publish") {
    if (!draft) return apiError("There are no saved changes.", 409);
    return publish(live, draft, copy, actor, now);
  }
  const oldCover = copy.cover_image_key;
  if (action === "restore" || action === "undo") {
    if (typeof payload.revision !== "string") return apiError("Choose a previous version.");
    const revision = await db.prepare(`SELECT id, report_details, web_body, source_pdf_key
      FROM publication_revisions WHERE publication_id=? AND id=?`).bind(id, payload.revision).first<Revision>();
    if (!revision) return apiError("This version is unavailable.", 404);
    if (revision.source_pdf_key !== live.source_pdf_key) return apiError("This version used a different source PDF.", 409);
    const body = validatePublicationRevision(revision.web_body, "[]");
    if (!body.ok) return apiError(body.error, 422);
    if (revision.report_details) Object.assign(copy, reportFields(JSON.parse(revision.report_details)));
    copy.web_body = body.value.webBody;
    if (action === "undo") {
      const last = await db.prepare(`SELECT id FROM publication_revisions WHERE publication_id=?
        AND created_at=? AND report_details IS NOT NULL ORDER BY revision_number DESC LIMIT 1`)
        .bind(id, live.updated_at).first<{ id: string }>();
      if (draft || last?.id !== revision.id) return apiError(conflict, 409);
      return publish(live, null, copy, actor, now);
    }
  } else if (action === "save" && payload.edits && typeof payload.edits === "object" && !Array.isArray(payload.edits)) {
    const error = applyEdits(copy, payload.edits as Record<string, unknown>, pdfOnly);
    if (error) return apiError(error, 422);
  } else return apiError("Unknown editing action.");
  const version = await saveDraft(live, draft, copy, actor);
  if (!version) return apiError(conflict, 409);
  if (oldCover !== copy.cover_image_key) await releaseUnusedCover(id, oldCover);
  return Response.json({ ok: true, version });
}

// The snapshot doubles as the transaction guard. If the live report or its draft
// changed, no snapshot is inserted, so every following statement is a no-op.
function snapshotLive(revision: string, live: PublicationAdminRow, draft: Draft | null, actor: string, now: number) {
  const { id } = live;
  return database().prepare(`INSERT INTO publication_revisions
      (id,publication_id,revision_number,source_pdf_key,web_body,parse_warnings,note,created_by,created_at,report_details)
      SELECT ?,id,(SELECT COALESCE(MAX(revision_number),0)+1 FROM publication_revisions WHERE publication_id=?),
        source_pdf_key,web_body,parse_warnings,'Previous live report',?,?,?
      FROM publications WHERE id=? AND status='published' AND updated_at=? AND source_pdf_key IS ?
        AND cover_image_key IS ? AND (SELECT version FROM publication_drafts WHERE publication_id=?) IS ?`)
    .bind(revision, id, actor, now, JSON.stringify(reportFields(live)), id, live.updated_at, live.source_pdf_key,
      live.cover_image_key, id, draft?.version ?? null);
}

async function publish(live: PublicationAdminRow, draft: Draft | null, copy: ReportCopy, actor: string, now: number) {
  if (!changedFields(live, copy).length) return apiError("This draft matches the live report.", 409);
  if (copy.title.trim().length < 3) return apiError("Add a report title before publishing.", 422);
  const checked = validatePublicationRevision(copy.web_body, "[]");
  if (!checked.ok) return apiError(checked.error, 422);
  const { blocks } = checked.value;
  if (!blocks.length && (live.type !== "markets" || isWebImport(live))) return apiError("Add some article text first.", 422);
  if (blocks.some(b => b.type === "image" && !b.alt.trim())) return apiError("Add a description for each article image.", 422);
  if (!isWebImport(live)) {
    const scan = await scanReady(live.id, live.source_pdf_key);
    if (!scan.ok) return apiError(scan.error ?? "Check the original PDF.", 423);
  }
  const search = publicationSearchText(boundedSearchText([
    copy.title, copy.summary, ...safeJson<string[]>(copy.authors, []), copy.chapter ?? "", ...advisorsFromStored(copy.advisors),
  ]), blocks);
  const db = database();
  const revision = createId("revision");
  const id = live.id;
  const statements = [
    snapshotLive(revision, live, draft, actor, now),
    db.prepare(`UPDATE publications SET title=?,summary=?,authors=?,contributors=?,chapter=?,industry=?,advisors=?,publication_date=?,
        featured=?,cover_image_key=?,web_body=?,search_text=?,updated_at=?,updated_by=?,published_by=?
      WHERE id=? AND EXISTS (SELECT 1 FROM publication_revisions WHERE id=?)`)
      .bind(copy.title, copy.summary, copy.authors, copy.contributors, copy.chapter, copy.industry, copy.advisors, copy.publication_date,
        copy.featured, copy.cover_image_key, copy.web_body, search, now, actor, actor, id, revision),
    db.prepare(`DELETE FROM publication_drafts WHERE publication_id=?
      AND EXISTS (SELECT 1 FROM publication_revisions WHERE id=?)`).bind(id, revision),
    db.prepare(`INSERT INTO audit_log (id,actor_id,action,entity_type,entity_id,metadata,created_at)
      SELECT ?,?,?,'publication',?,?,? WHERE EXISTS (SELECT 1 FROM publication_revisions WHERE id=?)`)
      .bind(createId("audit"), actor, draft ? "publication.updated_live" : "publication.undo_update",
        id, JSON.stringify({ revision }), now, revision),
  ];
  try {
    const [snapshot] = await db.batch(statements);
    if (!snapshot.meta.changes) return apiError(conflict, 409);
  } catch {
    return apiError("We couldn’t confirm the update. Reopen this report to check the live version.", 503);
  }
  return Response.json({ ok: true, revision, base: now });
}
