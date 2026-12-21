import { matchesPublicationVersion, PUBLICATION_CONFLICT } from "@/lib/publication-edit-version";
import { parseCredits } from "@/lib/publications/credits";
import { scanReady } from "@/lib/publications/scan-ready";
import { isWebImport } from "@/lib/publications/web-import";
import { ensureDatabase } from "@/db/bootstrap";
import {
  apiError,
  authorizeAdminRequest,
  normaliseSlug,
  readJsonObject,
  splitList,
  stringValue,
} from "@/lib/admin-api";
import {
  MAX_ARTICLE_BODY_BYTES,
  validateArticleBlocks,
} from "@/lib/article-block-validation";
import { getPublicationAdmin, type PublicationStatus } from "@/lib/admin-data";
import { writeAudit } from "@/lib/audit";
import { createId, database, privateFiles, safeJson } from "@/lib/platform";
import { publicationSearchText } from "@/lib/publication-search-text";
import {
  actionablePublicationWarnings,
  manualRecoveryWarning,
} from "@/lib/publication-warnings";
import { managedArticleImageKeys } from "@/lib/managed-images";
import { isPublicationAssetReferenced } from "@/lib/publications/asset-references";
import type { ArticleBlock } from "@/lib/publications/types";
import { industryFromStored } from "@/lib/publications/industries";
import { advisorsFromStored, parseAdvisorList } from "@/lib/publications/advisors";
import {
  inspectPdf,
  MAX_PUBLICATION_BYTES,
  MAX_PUBLICATION_MULTIPART_BYTES,
  normalisePublicationPdfFilename,
  readBoundedMultipartForm,
} from "@/lib/security";
import { boundedSearchText, utf8ByteLength } from "@/lib/text-limits";

export const dynamic = "force-dynamic";

const SAVE_COALESCE_MS = 10 * 60 * 1000;

function parseBody(value: unknown): { value?: string; blocks?: ArticleBlock[]; error?: string; missingAlt?: boolean } {
  if (typeof value !== "string") return {};
  try {
    const body: unknown = JSON.parse(value);
    if (!Array.isArray(body)) return { error: "Article blocks must be a JSON array." };
    if (!validateArticleBlocks(body)) return { error: "Check your links, images and tables before saving." };
    const serialised = JSON.stringify(body);
    if (utf8ByteLength(serialised) > MAX_ARTICLE_BODY_BYTES) {
      return { error: "The article body is too large for safe publication storage." };
    }
    const missingAlt = body.some((block) => block.type === "image" && !block.alt.trim());
    return { value: serialised, blocks: body, missingAlt };
  } catch {
    return { error: "Article blocks contain invalid JSON." };
  }
}

function londonLocalToUtc(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const [date, time] = value.split("T");
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const desired = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = desired;
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  for (let pass = 0; pass < 2; pass += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map((part) => [part.type, part.value]));
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    candidate += desired - represented;
  }
  const verification = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map((part) => [part.type, part.value]));
  if (
    Number(verification.year) !== year || Number(verification.month) !== month || Number(verification.day) !== day ||
    Number(verification.hour) !== hour || Number(verification.minute) !== minute
  ) return null;
  return candidate;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const publication = await getPublicationAdmin(id);
  if (!publication) return apiError("Publication not found.", 404);
  return Response.json({ ok: true, publication });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request, { mutation: true });
  if (!auth.ok) return auth.response;
  await ensureDatabase();
  const { id } = await params;
  const existing = await getPublicationAdmin(id);
  if (!existing) return apiError("Publication not found.", 404);

  if (existing.status === "published") {
    return apiError("This report is live. Reopen it to edit a private draft.", 409);
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    if (isWebImport(existing)) return apiError("Create a new report to upload a PDF.", 409);
    return replaceSource(request, existing, auth.actor.id);
  }

  const payload = await readJsonObject(request);
  if (!payload) return apiError("The publication update could not be read.", 400);
  const intent = stringValue(payload.intent, 30) || "save";
  if (!matchesPublicationVersion(payload.expectedVersion, existing.edit_version)) return apiError(PUBLICATION_CONFLICT, 409);

  let title = existing.title;
  let slug = existing.slug;
  let summary = existing.summary;
  let publicationDate = existing.publication_date;
  let authors = existing.authors;
  let contributors = existing.contributors ?? "[]";
  let chapter = existing.chapter;
  let industry = existing.industry ?? null;
  let advisors = JSON.stringify(advisorsFromStored(existing.advisors));
  let featured = existing.featured;
  let webBody = existing.web_body;
  let bodyMissingAlt = false;
  let parseWarnings = JSON.stringify(
    actionablePublicationWarnings(existing.parse_warnings),
  );
  let parseError = existing.parse_error;

  if (payload.title !== undefined) {
    title = stringValue(payload.title, 220);
    if (title.length < 3) return apiError("Enter a publication title.", 422);
  }
  if (payload.slug !== undefined) {
    slug = normaliseSlug(payload.slug);
    if (!slug) return apiError("Use letters or numbers in the URL ending.", 422);
  }
  if (payload.summary !== undefined) summary = stringValue(payload.summary, 1_200);
  if (payload.publicationDate !== undefined) {
    const parsedDate = Date.parse(`${stringValue(payload.publicationDate, 20)}T12:00:00.000Z`);
    if (!Number.isFinite(parsedDate)) return apiError("Choose a valid publication date.", 422);
    publicationDate = parsedDate;
  }
  if (payload.credits !== undefined) {
    const credits = parseCredits(payload.credits);
    if (!credits || payload.authors !== undefined) return apiError("Check the names and roles in Credits.", 422);
    authors = JSON.stringify(credits.authors);
    contributors = JSON.stringify(credits.contributors);
  } else if (payload.authors !== undefined) authors = JSON.stringify(splitList(payload.authors));
  if (payload.chapter !== undefined) chapter = stringValue(payload.chapter, 180) || null;
  if (payload.industry !== undefined) {
    const industryValue = stringValue(payload.industry, 60);
    const nextIndustry = industryFromStored(industryValue);
    if (industryValue && !nextIndustry) return apiError("Choose an industry from the list.", 422);
    industry = nextIndustry ?? null;
  }
  if (payload.advisors !== undefined) {
    advisors = JSON.stringify(parseAdvisorList(stringValue(payload.advisors, 2_000)));
  }
  if (payload.featuredPresent !== undefined) featured = ["on", "true", true].includes(payload.featured as never) ? 1 : 0;

  const parsedBody = parseBody(payload.webBody);
  if (parsedBody.error) return apiError(parsedBody.error, 422);
  if (parsedBody.value !== undefined) webBody = parsedBody.value;
  const storedBody = parseBody(webBody);
  const webImport = isWebImport(existing);
  const needsArticle = existing.type !== "markets" || webImport;
  const requiresValidBody = needsArticle && ["review", "publish", "schedule"].includes(intent);
  if (requiresValidBody && storedBody.error) return apiError(storedBody.error, 422);
  bodyMissingAlt = storedBody.missingAlt ?? false;
  const bodyChanged = webBody !== existing.web_body;
  const previousManagedImages = new Set(
    managedArticleImageKeys(id, parseBody(existing.web_body).blocks ?? []),
  );
  const nextManagedImages = new Set(
    managedArticleImageKeys(id, storedBody.blocks ?? []),
  );
  if (bodyChanged && intent !== "save") {
    return apiError(
      "Save the editorial changes and move the updated report through Review before publishing or scheduling it.",
      409,
    );
  }
  const duplicate = await database()
    .prepare("SELECT id FROM publications WHERE slug = ? AND id != ? LIMIT 1")
    .bind(slug, id)
    .first<{ id: string }>();
  if (duplicate) return apiError("That URL slug is already in use. Choose a different slug.", 409);

  let status: PublicationStatus = existing.status;
  let scheduledAt = existing.scheduled_at;
  let publishedAt = existing.published_at;
  let publishedBy: string | null = null;
  const now = Math.max(Date.now(), existing.updated_at + 1);
  const warningsBeforeAction = actionablePublicationWarnings(
    existing.parse_warnings,
  );
  let acknowledgedWarningCount = 0;
  let parserFailureRecovered = false;
  let automaticParsingBypassed = false;

  if (intent === "manual_draft") {
    if (!["uploaded", "parsing", "parse_failed"].includes(existing.status)) {
      return apiError(
        "Manual parser recovery is available only while processing is incomplete or failed.",
        409,
      );
    }
    status = "draft";
    parserFailureRecovered =
      existing.status === "parse_failed" || Boolean(existing.parse_error);
    automaticParsingBypassed = existing.type !== "markets";
    parseError = null;
    parseWarnings = JSON.stringify(
      automaticParsingBypassed
        ? [...warningsBeforeAction, manualRecoveryWarning()]
        : warningsBeforeAction,
    );
  } else if (intent === "acknowledge_warnings") {
    if (!["draft", "review"].includes(existing.status)) {
      return apiError(
        "Move the publication to a manual Draft before reviewing parser warnings.",
        409,
      );
    }
    if (existing.parse_error) {
      return apiError(
        "Recover the parser failure with a manual Draft before reviewing its warnings.",
        409,
      );
    }
    if (!warningsBeforeAction.length) {
      return apiError("There are no parser warnings awaiting review.", 409);
    }
    if (
      needsArticle &&
      safeJson<unknown[]>(webBody, []).length === 0
    ) {
      return apiError(
        "Write some text in your article before finishing your checks.",
        422,
      );
    }
    acknowledgedWarningCount = warningsBeforeAction.length;
    parseWarnings = "[]";
    parseError = null;
  } else if (intent === "review") {
    if (bodyMissingAlt) return apiError("Every report image needs alternative text before review.", 422);
    if (needsArticle && safeJson<unknown[]>(webBody, []).length === 0) {
      return apiError("Write some text in your article first.", 422);
    }
    if (actionablePublicationWarnings(parseWarnings).length) {
      return apiError(
        "Check the items listed under Review & publish first.",
        409,
      );
    }
    status = "review";
  } else if (intent === "publish" || intent === "schedule") {
    if (
      needsArticle &&
      existing.status !== "review" &&
      existing.status !== "scheduled"
    ) {
      return apiError(
        "Choose Review & publish and finish your checks first.",
        409,
      );
    }
    if (needsArticle && safeJson<unknown[]>(webBody, []).length === 0) {
      return apiError("Write some text in your article first.", 422);
    }
    if (bodyMissingAlt) return apiError("Every report image needs alternative text before publication.", 422);
    if (actionablePublicationWarnings(parseWarnings).length) {
      return apiError(
        "Return to the article and finish the checks under Review & publish.",
        409,
      );
    }
    const security = webImport ? { ok: true } : await scanReady(existing.id, existing.source_pdf_key);
    if (!security.ok) return apiError(security.error ?? "The source file is not ready.", 423);

    if (intent === "schedule") {
      const time = londonLocalToUtc(payload.scheduledAt);
      if (!time || time <= now) return apiError("Choose a future date and time in London.", 422);
      status = "scheduled";
      scheduledAt = time;
      publishedAt = null;
    } else {
      status = "published";
      scheduledAt = null;
      publishedAt = now;
      publishedBy = auth.actor.id;
    }
  } else if (intent === "unpublish") {
    status = "draft";
    scheduledAt = null;
    publishedAt = null;
  } else if (intent === "archive") {
    status = "archived";
    scheduledAt = null;
  } else if (intent === "restore") {
    if (existing.status !== "archived") {
      return apiError("Only an archived publication can be restored.", 409);
    }
    status = "draft";
    scheduledAt = null;
    publishedAt = null;
  } else if (intent !== "save") {
    return apiError("Unsupported publication action.", 400);
  }

  const reviewInvalidated = bodyChanged && ["review", "scheduled"].includes(existing.status);
  if (reviewInvalidated) {
    status = "draft";
    scheduledAt = null;
    publishedAt = null;
  }

  const createsRecoveryRevision =
    intent === "manual_draft" || intent === "acknowledge_warnings";
  // The revision number is computed inside the batch so a parser revision
  // inserted concurrently cannot collide with the unique revision index.
  const revisionNumber = bodyChanged || createsRecoveryRevision;
  // Autosaves arrive every few seconds. Consecutive editorial saves by the same
  // editor within ten minutes of the first one share a single revision, so a
  // session cannot push parser and source snapshots out of the history. Any
  // other recorded action since then (review, publish, unpublish, cover, restore)
  // closes the burst, so a reviewed or published body is never overwritten. A
  // save that removes an image starts a new revision, so the previous one keeps
  // the image available to undo and restore.
  const removedImages = [...previousManagedImages].filter((key) => !nextManagedImages.has(key));
  const coalesceSave = bodyChanged && intent === "save" && !removedImages.length;
  const coalescible = `SELECT 1 FROM publication_revisions latest
    WHERE latest.publication_id = ? AND latest.note = 'Editorial save' AND latest.created_by = ?
      AND latest.source_pdf_key IS ? AND latest.created_at >= ?
      AND latest.revision_number = (SELECT MAX(revision_number) FROM publication_revisions WHERE publication_id = ?)
      AND NOT EXISTS (SELECT 1 FROM audit_log WHERE entity_type = 'publication' AND entity_id = ?
        AND created_at >= latest.created_at AND action <> 'publication.updated')`;
  const coalescibleParams = [id, auth.actor.id, existing.source_pdf_key, now - SAVE_COALESCE_MS, id, id];
  const statements: D1PreparedStatement[] = [];
  if (coalesceSave) {
    statements.push(
      database()
        .prepare(
          `UPDATE publication_revisions SET web_body = ?, parse_warnings = ?
           WHERE id = (SELECT id FROM publication_revisions WHERE publication_id = ? ORDER BY revision_number DESC LIMIT 1)
             AND EXISTS (${coalescible})
             AND EXISTS (SELECT 1 FROM publications
               WHERE id = ? AND source_pdf_key IS ? AND status = ? AND updated_at = ? AND edit_version = ?)`,
        )
        .bind(
          webBody, existing.parse_warnings, id, ...coalescibleParams,
          id, existing.source_pdf_key, existing.status, existing.updated_at, existing.edit_version,
        ),
    );
  }
  if (revisionNumber) {
    statements.push(
      database()
        .prepare(
          `INSERT INTO publication_revisions
           (id, publication_id, revision_number, source_pdf_key, web_body, parse_warnings, note, created_by, created_at)
           SELECT ?, id, (SELECT COALESCE(MAX(revision_number), 0) + 1 FROM publication_revisions WHERE publication_id = publications.id), source_pdf_key, ?, ?, ?, ?, ?
           FROM publications
           WHERE id = ? AND source_pdf_key IS ? AND status = ? AND updated_at = ? AND edit_version = ?${
             coalesceSave ? ` AND NOT EXISTS (${coalescible})` : ""}`,
        )
        .bind(
          createId("revision"),
          webBody,
          existing.parse_warnings,
          intent === "manual_draft"
            ? "Manual recovery from automatic parsing"
            : intent === "acknowledge_warnings"
              ? "Parser warnings reviewed and acknowledged"
              : "Editorial save",
          auth.actor.id,
          now,
          id,
          existing.source_pdf_key,
          existing.status,
          existing.updated_at, existing.edit_version,
          ...(coalesceSave ? coalescibleParams : []),
        ),
    );
  }
  statements.push(
    database()
      .prepare(
        `UPDATE publications SET title = ?, slug = ?, summary = ?, publication_date = ?,
          authors = ?, chapter = ?, featured = ?, web_body = ?, status = ?, scheduled_at = ?,
          published_at = ?, published_by = COALESCE(?, published_by), updated_by = ?, updated_at = ?,
          search_text = ?, parse_warnings = ?, parse_error = ?, industry = ?, advisors = ?, contributors = ?
          WHERE id = ? AND source_pdf_key IS ? AND status = ? AND updated_at = ? AND edit_version = ?`,
      )
      .bind(
        title, slug, summary, publicationDate, authors, chapter, featured, webBody, status,
        scheduledAt, publishedAt, publishedBy, auth.actor.id, now,
        publicationSearchText(
          boundedSearchText([
            title, summary, ...safeJson<string[]>(authors, []), chapter ?? "", ...advisorsFromStored(advisors),
          ]),
          storedBody.blocks ?? [],
        ),
        parseWarnings,
        parseError,
        industry,
        advisors,
        contributors,
        id,
        existing.source_pdf_key,
        existing.status,
        existing.updated_at, existing.edit_version,
      ),
  );
  const mutationResults = await database().batch(statements);
  if ((mutationResults.at(-1)?.meta.changes ?? 0) < 1) {
    return apiError(
      "This publication changed while you were editing it. Refresh and review the latest version before trying again.",
      409,
    );
  }

  const coalesced = coalesceSave && (mutationResults[0]?.meta.changes ?? 0) > 0;
  const action = intent === "save" ? "publication.updated" : `publication.${intent}`;
  // The burst's first save already recorded this update.
  if (!coalesced || status !== existing.status) await writeAudit({
    actorId: auth.actor.id,
    action,
    entityType: "publication",
    entityId: id,
    metadata: {
      reviewInvalidated,
      fromStatus: existing.status,
      toStatus: status,
      revisionCreated: Boolean(revisionNumber) && !coalesced,
      acknowledgedWarningCount,
      parserFailureRecovered,
      automaticParsingBypassed,
    },
  });
  if (bodyChanged) {
    await deleteUnreferencedManagedImages(id, removedImages);
  }
  const message =
    intent === "save"
      ? reviewInvalidated ? "Changes saved as a draft. Review the article again before publishing." : "Publication saved."
      : intent === "manual_draft"
        ? "Your draft is ready to edit."
        : intent === "acknowledge_warnings"
          ? `${acknowledgedWarningCount} parser warning${acknowledgedWarningCount === 1 ? "" : "s"} marked reviewed.`
          : intent === "restore"
            ? "Publication restored to draft."
            : `Publication moved to ${status.replace(/_/g, " ")}.`;
  return Response.json({ ok: true, message, updatedAt: now, status, version: existing.edit_version + 1 });
}

async function deleteUnreferencedManagedImages(publicationId: string, keys: readonly string[]): Promise<void> {
  for (const key of new Set(keys)) {
    const assetId = key.split("/").at(-1);
    if (!assetId) continue;
    try {
      if (!(await isPublicationAssetReferenced(publicationId, assetId))) await privateFiles().delete(key);
    } catch {
      console.error("Unable to clean up an unreferenced publication image.");
    }
  }
}

async function replaceSource(
  request: Request,
  existing: NonNullable<Awaited<ReturnType<typeof getPublicationAdmin>>>,
  actorId: string,
): Promise<Response> {
  if (existing.status === "published" || existing.status === "scheduled") {
    // Replacing the source restarts scanning and parsing, which would take a
    // live report offline (or leave a stale schedule) without warning.
    return apiError(
      "Move this report back to Draft before replacing its source PDF.",
      409,
    );
  }
  const upload = await readBoundedMultipartForm(request, {
    maxBytes: MAX_PUBLICATION_MULTIPART_BYTES,
    invalidMessage: "The replacement upload could not be read.",
    tooLargeMessage: "The replacement upload is too large. PDFs may be up to 30 MB.",
  });
  if (!upload.ok) return apiError(upload.error, upload.status);
  const form = upload.form;
  if (!matchesPublicationVersion(form.get("expectedVersion"), existing.edit_version)) return apiError(PUBLICATION_CONFLICT, 409);
  if (form.get("confirmReplace") !== "true") return apiError("Confirm that the source replacement should create a new revision.", 422);
  const source = form.get("sourcePdf");
  if (!(source instanceof File)) return apiError("Choose a replacement PDF.", 422);
  const inspected = await inspectPdf(source, MAX_PUBLICATION_BYTES);
  if (!inspected.ok) return apiError(inspected.error, 422);

  const safeFilename = normalisePublicationPdfFilename(source.name);
  const key = `private/publications/${existing.id}/${crypto.randomUUID()}-${safeFilename}`;
  await privateFiles().put(key, inspected.bytes, {
    httpMetadata: { contentType: "application/pdf" },
    customMetadata: { publicationId: existing.id, scanStatus: "quarantined", basicInspection: "passed", originalFilename: safeFilename },
  });

  const now = Math.max(Date.now(), existing.updated_at + 1);
  const warning: unknown[] = [];
  try {
    const scanJobId = createId("job");
    const replacementResults = await database().batch([
      database().prepare(
        `INSERT INTO publication_revisions
         (id, publication_id, revision_number, source_pdf_key, web_body, parse_warnings, note, created_by, created_at)
         SELECT ?, id, (SELECT COALESCE(MAX(revision_number), 0) + 1 FROM publication_revisions WHERE publication_id = publications.id), source_pdf_key, web_body, parse_warnings,
           'Source replaced; prior approved content preserved', ?, ?
         FROM publications
         WHERE id = ? AND source_pdf_key IS ? AND status = ? AND updated_at = ? AND edit_version = ?`,
      ).bind(
        createId("revision"),
        actorId,
        now,
        existing.id,
        existing.source_pdf_key,
        existing.status,
        existing.updated_at, existing.edit_version,
      ),
      database().prepare(
        `UPDATE publications SET source_pdf_key = ?, status = 'uploaded', parse_warnings = ?,
          parse_error = NULL, scheduled_at = NULL, published_at = NULL, published_by = NULL, updated_by = ?, updated_at = ?
          WHERE id = ? AND source_pdf_key IS ? AND status = ? AND updated_at = ? AND edit_version = ?`,
      ).bind(
        key,
        JSON.stringify(warning),
        actorId,
        now,
        existing.id,
        existing.source_pdf_key,
        existing.status,
        existing.updated_at, existing.edit_version,
      ),
      database().prepare(
        `INSERT INTO background_jobs
         (id, type, status, payload, attempts, run_after, created_at, updated_at)
         SELECT ?, 'file_scan', 'queued', ?, 0, ?, ?, ?
         FROM publications
         WHERE id = ? AND source_pdf_key = ? AND status = 'uploaded' AND updated_at = ?`,
      ).bind(
        scanJobId,
        JSON.stringify({ publicationId: existing.id, key, parseAfterScan: existing.type !== "markets", replacement: true }),
        now,
        now,
        now,
        existing.id,
        key,
        now,
      ),
    ]);
    if (
      (replacementResults[1]?.meta.changes ?? 0) < 1 ||
      (replacementResults[2]?.meta.changes ?? 0) !== 1
    ) {
      await privateFiles().delete(key);
      return apiError(
        "This publication changed while the replacement was uploading. Refresh before trying again.",
        409,
      );
    }
  } catch (cause) {
    await privateFiles().delete(key);
    throw cause;
  }
  await writeAudit({
    actorId,
    action: "publication.source_replaced",
    entityType: "publication",
    entityId: existing.id,
    metadata: { scanStatus: "quarantined" },
  });
  return Response.json({ ok: true, version: existing.edit_version + 1, message: "Replacement stored. Security scan queued; prior editorial content was preserved." });
}
