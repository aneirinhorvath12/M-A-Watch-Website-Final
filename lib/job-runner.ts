import { env } from "cloudflare:workers";
import { ensureDatabase } from "@/db/bootstrap";
import { pruneExpiredAnalytics } from "@/lib/analytics";
import {
  MAX_ARTICLE_BODY_BYTES,
  validateArticleBlocks,
} from "@/lib/article-block-validation";
import type { EmailJob } from "@/lib/email-queue";
import {
  emailProviderRequestBody,
  resolveEmailProvider,
  type EmailProviderConfig,
  type EmailProviderSecrets,
} from "@/lib/email-provider";
import {
  interpretMalwareScanResult,
  resolveMalwareProvider,
  type MalwareProviderConfig,
  type MalwareProviderSecrets,
} from "@/lib/malware-provider";
import { validatedIntegrationUrl } from "@/lib/integration-security";
import {
  JOB_LEASE_MS,
  JOB_MAX_ATTEMPTS,
  JOB_REQUEST_TIMEOUT_MS,
  maintenanceJobLimit,
  emailRateLimitDelayMs,
  jobIdempotencyKey,
  jobRetryDelayMs,
} from "@/lib/job-policy";
import {
  ApplicationsSummaryConfigurationError,
  renderApplicationsSummary,
} from "@/lib/applications-summary";
import { createId, database, privateFiles, safeJson } from "@/lib/platform";
import { publicationScanHold } from "@/lib/publication-scan-holds";
import { claimScopedImageId } from "@/lib/job-assets";
import { jobApplicantSql } from "@/lib/job-payload";
import { MAX_PARSE_WARNINGS_BYTES } from "@/lib/publication-revision-validation";
import { publicationSearchText } from "@/lib/publication-search-text";
import {
  AdobeParserAdapterError,
  AdobeStructuredDataError,
  adobeCompletionToParserResult,
  mapAdobeStructuredData,
  pollAdobeExtractJob,
  startAdobeExtractJob,
  type AdobeExtractJobState,
  type AdobeParserConfig,
  type AdobeParserEnv,
} from "@/lib/parser/adobe";
import { resolveParserProvider } from "@/lib/parser/provider";
import {
  applicantDeletionJobId,
  canonicalHttpsSiteUrl,
  isApplicantCvKey,
  isApplicantDeletionReason,
  secureAdminApplicationUrl,
  type ApplicantDeletionReason,
} from "@/lib/recruitment-policy";
import type { ArticleBlock } from "@/lib/publications/types";
import { utf8ByteLength } from "@/lib/text-limits";
import {
  effectiveApplicantRetentionDeadline,
  effectiveApplicantRetentionSql,
} from "@/lib/applicant-retention";
import { recordMaintenanceSuccess } from "@/lib/maintenance-state";
import { sweepOrphanedPrivateObjects } from "@/lib/orphan-sweep";
import {
  FAILED_JOB_RETENTION_MS,
  isRetentionWindow,
  runRetentionCleanup,
  SUCCEEDED_JOB_RETENTION_MS,
  type RetentionSummary,
} from "@/lib/retention-cleanup";
import { isPublicationAssetReferenced } from "@/lib/publications/asset-references";

const INTEGRATION_JOB_TYPES = [
  "email",
  "file_scan",
  "publication_parse",
] as const;
const INTEGRATION_JSON_RESPONSE_LIMIT = 2 * 1024 * 1024;
type IntegrationJobType = (typeof INTEGRATION_JOB_TYPES)[number];
type RuntimeSecrets = EmailProviderSecrets & MalwareProviderSecrets & AdobeParserEnv & {
  PUBLICATION_SCAN_HOLD_IDS?: string;
  MAINTENANCE_JOB_LIMIT?: string;
  RETENTION_CLEANUP_ENABLED?: string;
  NEXT_PUBLIC_SITE_URL?: string;
  PARSER_WEBHOOK_URL?: string;
  PARSER_WEBHOOK_TOKEN?: string;
};

type JobRow = {
  id: string;
  type: string;
  payload: string;
  attempts: number;
};

type StoredFilePayload = {
  key?: unknown;
  applicationId?: unknown;
  publicationId?: unknown;
  reason?: unknown;
  replacement?: unknown;
  expectedPublicationUpdatedAt?: unknown;
  adobeState?: unknown;
};

type ParserWebhookResult = {
  status: "draft" | "parse-failed";
  publicationId: string;
  parserVersion: string;
  blocks: ArticleBlock[];
  warnings: unknown[];
  metadata: Record<string, unknown>;
  error?: string;
};

type InvocationResult =
  | { kind: "email" }
  | { kind: "email_rate_limited"; delayMs: number }
  | { kind: "file_scan"; payload: StoredFilePayload }
  | {
      kind: "publication_parse_pending";
      payload: StoredFilePayload;
      state: AdobeExtractJobState;
      retryAfterMs: number;
    }
  | {
      kind: "publication_parse";
      payload: StoredFilePayload;
      result: ParserWebhookResult;
      managedAssetKeys?: string[];
    };
type CompletedInvocationResult = Exclude<
  InvocationResult,
  { kind: "publication_parse_pending" } | { kind: "email_rate_limited" }
>;

type IntegrationConfig = {
  endpoint: string;
  token?: string;
  emailProvider?: EmailProviderConfig;
  malwareProvider?: MalwareProviderConfig;
  adobeParser?: AdobeParserConfig;
  canonicalSiteUrl?: string;
};

export type JobRunSummary = {
  scheduledPublished: number;
  staleRecovered: number;
  processed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  /** Emails postponed because the provider reported a rate limit or quota. */
  deferred: number;
  awaitingConfiguration: number;
  retentionQueued: number;
  rateLimitsPruned: number;
  analyticsRowsPruned: number;
  jobsPruned: number;
  orphanedObjectsDeleted: number;
  /** Null when the retention clean-up was not due or had no spare capacity. */
  retention: RetentionSummary | null;
};

class PermanentJobError extends Error {}
class JobClaimLostError extends Error {}

const MAX_PARSE_METADATA_BYTES = 64_000;

export async function runMaintenance(): Promise<JobRunSummary> {
  await ensureDatabase();
  const now = Date.now();
  const secrets = env as unknown as RuntimeSecrets;
  const boundedLimit = maintenanceJobLimit(secrets.MAINTENANCE_JOB_LIMIT);
  const staleRecovered = await recoverStaleJobs(now);
  // Apply holds before selecting any work, even when no scanner is connected.
  const hold = publicationScanHold(secrets.PUBLICATION_SCAN_HOLD_IDS, now);
  if (hold) await database().prepare(hold.sql).bind(...hold.params).run();
  const scheduledPublished = await publishDueItems(now, boundedLimit);
  const retention = await queueExpiredApplicantDeletions(
    now,
    boundedLimit,
  );
  const rateLimitsPruned = await pruneExpiredRateLimits(now);
  const analyticsRowsPruned = await pruneExpiredAnalytics(now);
  const jobsPruned = await pruneFinishedJobs(now);
  const orphanedObjectsDeleted = await sweepOrphanedPrivateObjects(now)
    .then((sweep) => sweep.deleted)
    .catch((error: unknown) => {
      console.error("Unable to sweep orphaned private objects", error);
      return 0;
    });
  const configuredTypes = INTEGRATION_JOB_TYPES.filter((type) =>
    Boolean(integrationFor(type, secrets)?.endpoint),
  );
  const awaitingConfiguration = await countAwaitingConfiguration(
    now,
    configuredTypes,
  );
  const rows = await processableJobs(now, boundedLimit, configuredTypes);

  const summary: JobRunSummary = {
    scheduledPublished,
    staleRecovered,
    processed: 0,
    succeeded: 0,
    failed: retention.failed,
    skipped: 0,
    deferred: 0,
    awaitingConfiguration,
    retentionQueued: retention.queued,
    rateLimitsPruned,
    analyticsRowsPruned,
    jobsPruned,
    orphanedObjectsDeleted,
    retention: null,
  };

  for (const job of rows) {
    let result: "succeeded" | "failed" | "skipped" | { deferred: number };
    try {
      result = await processJob(job, secrets);
    } catch (error) {
      // A D1 error while recording one job's outcome must not abort the rest
      // of the run or skip the heartbeat. The job stays leased and is picked
      // up by stale-lease recovery.
      console.error("Unable to record a background job outcome", error);
      summary.processed += 1;
      summary.failed += 1;
      continue;
    }
    if (result === "skipped") {
      summary.skipped += 1;
      continue;
    }
    if (typeof result === "object") {
      // Not an attempt: the claim and the attempt it consumed are returned.
      summary.deferred += result.deferred;
      continue;
    }
    summary.processed += 1;
    if (result === "succeeded") summary.succeeded += 1;
    else summary.failed += 1;
  }
  // A run that claimed its full quota of jobs is close to the subrequest limit;
  // the clean-up is never urgent, so it waits for a quieter run.
  if (isRetentionWindow(now) && rows.length < boundedLimit) {
    try {
      summary.retention = await runRetentionCleanup(now, secrets.RETENTION_CLEANUP_ENABLED);
    } catch (error) {
      console.error("Unable to run the retention clean-up", error);
    }
  }
  await recordMaintenanceSuccess();
  return summary;
}

async function queueExpiredApplicantDeletions(
  now: number,
  limit: number,
): Promise<{ queued: number; failed: number }> {
  const due = await database()
    .prepare(
      `SELECT id, cv_key, submitted_at, retention_expires_at
       FROM applicants
       WHERE ${effectiveApplicantRetentionSql("applicants")} <= ?
         AND deletion_requested_at IS NULL
       ORDER BY ${effectiveApplicantRetentionSql("applicants")} ASC
       LIMIT ?`,
    )
    .bind(now, limit)
    .all<{
      id: string;
      cv_key: string;
      submitted_at: number;
      retention_expires_at: number | null;
    }>();

  let queued = 0;
  let failed = 0;
  for (const applicant of due.results) {
    const effectiveRetentionExpiresAt = effectiveApplicantRetentionDeadline(
      applicant.retention_expires_at,
      applicant.submitted_at,
    );
    if (!isApplicantCvKey(applicant.id, applicant.cv_key)) {
      console.error(
        "Applicant retention could not queue because the private object reference is invalid",
      );
      const jobId = applicantDeletionJobId(applicant.id);
      const db = database();
      await db.batch([
        db.prepare(
          `UPDATE applicants
           SET deletion_requested_at = ?, deletion_requested_by = NULL,
               updated_at = ?
           WHERE id = ? AND ${effectiveApplicantRetentionSql("applicants")} <= ?
             AND deletion_requested_at IS NULL`,
        ).bind(now, now, applicant.id, now),
        db.prepare(
          `INSERT INTO background_jobs
           (id, type, status, payload, attempts, error, run_after, created_at, updated_at)
           VALUES (?, 'applicant_delete', 'failed', ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET status = 'failed', error = excluded.error,
             updated_at = excluded.updated_at`,
        ).bind(
          jobId,
          JSON.stringify({
            applicationId: applicant.id,
            reason: "retention_expired",
          }),
          JOB_MAX_ATTEMPTS,
          "Applicant deletion requires an administrator to repair its private file reference.",
          now,
          now,
          now,
        ),
        db.prepare(
          `INSERT INTO audit_log
           (id, actor_id, action, entity_type, entity_id, metadata, created_at)
           SELECT ?, NULL, 'applicant.retention_deletion_blocked',
                  'applicant', ?, ?, ?
           WHERE NOT EXISTS (
             SELECT 1 FROM audit_log
             WHERE action = 'applicant.retention_deletion_blocked'
               AND entity_type = 'applicant' AND entity_id = ?
           )`,
        ).bind(
          createId("audit"),
          applicant.id,
          JSON.stringify({ retentionExpiresAt: effectiveRetentionExpiresAt }),
          now,
          applicant.id,
        ),
      ]);
      failed += 1;
      continue;
    }
    const jobId = applicantDeletionJobId(applicant.id);
    const payload = JSON.stringify({
      applicationId: applicant.id,
      key: applicant.cv_key,
      reason: "retention_expired" satisfies ApplicantDeletionReason,
    });
    const db = database();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE applicants
           SET deletion_requested_at = ?, deletion_requested_by = NULL,
               updated_at = ?
           WHERE id = ? AND ${effectiveApplicantRetentionSql("applicants")} <= ?
             AND deletion_requested_at IS NULL`,
        )
        .bind(now, now, applicant.id, now),
      db
        .prepare(
          `INSERT OR IGNORE INTO background_jobs
           (id, type, status, payload, attempts, run_after, created_at, updated_at)
           SELECT ?, 'applicant_delete', 'queued', ?, 0, ?, ?, ?
           FROM applicants
           WHERE id = ? AND deletion_requested_at = ?`,
        )
        .bind(jobId, payload, now, now, now, applicant.id, now),
      db
        .prepare(
          `INSERT INTO audit_log
           (id, actor_id, action, entity_type, entity_id, metadata, created_at)
           SELECT ?, NULL, 'applicant.retention_deletion_queued',
                  'applicant', id, ?, ?
           FROM applicants
           WHERE id = ? AND deletion_requested_at = ?`,
        )
        .bind(
          createId("audit"),
          JSON.stringify({
            retentionExpiresAt: effectiveRetentionExpiresAt,
          }),
          now,
          applicant.id,
          now,
        ),
    ]);
    if ((results[0].meta.changes ?? 0) === 1) queued += 1;
  }
  return { queued, failed };
}

async function pruneExpiredRateLimits(now: number): Promise<number> {
  const result = await database()
    .prepare("DELETE FROM rate_limits WHERE expires_at <= ?")
    .bind(now)
    .run();
  return result.meta.changes ?? 0;
}

// Finished email jobs keep recipient addresses and message data; they are
// only needed briefly for idempotency and troubleshooting. Other job types can
// gate CV downloads and publishing, so lib/retention-cleanup.ts handles them.

async function pruneFinishedJobs(now: number): Promise<number> {
  const result = await database()
    .prepare(
      `DELETE FROM background_jobs
       WHERE type = 'email'
         AND ((status = 'succeeded' AND updated_at <= ?)
           OR (status = 'failed' AND updated_at <= ?))`,
    )
    .bind(now - SUCCEEDED_JOB_RETENTION_MS, now - FAILED_JOB_RETENTION_MS)
    .run();
  return result.meta.changes ?? 0;
}

async function recoverStaleJobs(now: number): Promise<number> {
  // A job whose worker died (memory, CPU or wall-clock limit) never reaches
  // finishFailedJob, so its attempt budget must be enforced here too.
  // Otherwise a job that reliably kills its isolate would loop forever.
  const stale = await database()
    .prepare(
      `SELECT id, type, payload, attempts, claim_token FROM background_jobs
       WHERE status = 'running' AND updated_at <= ?
       ORDER BY updated_at ASC LIMIT 50`,
    )
    .bind(now - JOB_LEASE_MS)
    .all<JobRow & { claim_token: string | null }>();

  let recovered = 0;
  for (const row of stale.results) {
    const { claim_token: claimToken, ...job } = row;
    try {
      if (claimToken && job.attempts >= JOB_MAX_ATTEMPTS) {
        const recorded = await finishFailedJob(
          job,
          job.attempts,
          new PermanentJobError(
            "The worker stopped repeatedly before this job could finish.",
          ),
          claimToken,
        );
        if (recorded) recovered += 1;
        continue;
      }
      const result = await database()
        .prepare(
          `UPDATE background_jobs
           SET status = 'queued', error = 'The previous worker lease expired; retrying.',
               claim_token = NULL, run_after = ?, updated_at = ?
           WHERE id = ? AND status = 'running' AND updated_at <= ?
             AND claim_token IS ?`,
        )
        .bind(
          now + jobRetryDelayMs(Math.max(1, job.attempts)),
          now,
          job.id,
          now - JOB_LEASE_MS,
          claimToken,
        )
        .run();
      recovered += result.meta.changes ?? 0;
    } catch (error) {
      console.error("Unable to recover a stale background job", error);
    }
  }
  return recovered;
}

async function publishDueItems(now: number, limit: number): Promise<number> {
  const due = await database()
    .prepare(
      `SELECT id FROM publications
       WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ?
       ORDER BY scheduled_at ASC LIMIT ?`,
    )
    .bind(now, limit)
    .all<{ id: string }>();

  let published = 0;
  for (const row of due.results) {
    const auditId = createId("audit");
    const results = await database().batch([
      database()
        .prepare(
          `UPDATE publications
           SET status = 'published', published_at = ?, updated_at = ?
           WHERE id = ? AND status = 'scheduled' AND scheduled_at <= ?`,
        )
        .bind(now, now, row.id, now),
      database()
        .prepare(
          `INSERT INTO audit_log
           (id, actor_id, action, entity_type, entity_id, metadata, created_at)
           SELECT ?, NULL, 'publication.scheduled_publish', 'publication', id,
                  '{"source":"maintenance"}', ?
           FROM publications
           WHERE id = ? AND status = 'published' AND published_at = ?
             AND NOT EXISTS (
               SELECT 1 FROM audit_log
               WHERE action = 'publication.scheduled_publish'
                 AND entity_type = 'publication' AND entity_id = ? AND created_at = ?
             )`,
        )
        .bind(auditId, now, row.id, now, row.id, now),
    ]);
    if ((results[0].meta.changes ?? 0) > 0) published += 1;
  }
  return published;
}

async function countAwaitingConfiguration(
  now: number,
  configuredTypes: readonly IntegrationJobType[],
): Promise<number> {
  const missingTypes = INTEGRATION_JOB_TYPES.filter(
    (type) => !configuredTypes.includes(type),
  );
  if (!missingTypes.length) return 0;
  const placeholders = missingTypes.map(() => "?").join(", ");
  const row = await database()
    .prepare(
      `SELECT COUNT(*) AS count FROM background_jobs
       WHERE status = 'queued' AND run_after <= ? AND type IN (${placeholders})`,
    )
    .bind(now, ...missingTypes)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

export async function processableJobs(
  now: number,
  limit: number,
  configuredTypes: readonly IntegrationJobType[],
): Promise<JobRow[]> {
  const knownTypes = INTEGRATION_JOB_TYPES.map((type) => `'${type}'`).join(", ");
  const configuredPredicates = configuredTypes.map(() => "type = ?");
  const typePredicate = [
    `type NOT IN (${knownTypes})`,
    ...configuredPredicates,
  ].join(" OR ");
  const rows = await database()
    .prepare(
      `SELECT id, type, payload, attempts FROM background_jobs
       WHERE status = 'queued' AND run_after <= ? AND (${typePredicate})
       -- Deletion first, then applicant confirmations and CV scans, then the
       -- rest. Only due rows (idx_jobs_queue) are classified, and json_extract
       -- runs only for email and file-scan payloads, which are under 1 KB.
       -- Within a class, least recently touched first: a deferred or retried
       -- job goes to the back, so pending extractions cannot starve newer work.
       ORDER BY CASE
                  WHEN type = 'applicant_delete' THEN 0
                  WHEN CASE WHEN type IN ('email', 'file_scan') AND json_valid(payload) THEN
                    CASE type
                      WHEN 'email' THEN json_extract(payload, '$.template') = 'applicant-confirmation'
                      ELSE json_extract(payload, '$.applicationId') IS NOT NULL
                    END
                  ELSE 0 END THEN 1
                  ELSE 2
                END,
                updated_at ASC, created_at ASC LIMIT ?`,
    )
    .bind(now, ...configuredTypes, limit)
    .all<JobRow>();
  return rows.results;
}

async function processJob(
  job: JobRow,
  secrets: RuntimeSecrets,
): Promise<"succeeded" | "failed" | "skipped" | { deferred: number }> {
  const claimedAt = Date.now();
  const claimToken = crypto.randomUUID();
  const claim = await database()
    .prepare(
      `UPDATE background_jobs
       SET status = 'running', attempts = attempts + 1, error = NULL,
           claim_token = ?, updated_at = ?
       WHERE id = ? AND status = 'queued' AND run_after <= ?`,
    )
    .bind(claimToken, claimedAt, job.id, claimedAt)
    .run();
  if ((claim.meta.changes ?? 0) !== 1) return "skipped";

  const attempt = job.attempts + 1;
  let managedAssetKeys: string[] = [];
  try {
    if (job.type === "applicant_delete") {
      await deleteApplicantData(job, claimToken);
      return "succeeded";
    }
    if (!isIntegrationJobType(job.type)) {
      throw new PermanentJobError("Unsupported background job type.");
    }
    const integration = integrationFor(job.type, secrets);
    if (!integration?.endpoint) {
      throw new Error("The integration is not configured.");
    }
    const result = await invokeIntegration(job, integration, claimToken);
    if (result.kind === "publication_parse_pending") {
      await deferPublicationParse(job, result, claimToken);
      return "skipped";
    }
    if (result.kind === "email_rate_limited") {
      return { deferred: await deferRateLimitedEmail(job, result.delayMs, claimToken) };
    }
    if (result.kind === "publication_parse") {
      managedAssetKeys = result.managedAssetKeys ?? [];
    }
    await finishSuccessfulJob(job, result, claimToken);
    return "succeeded";
  } catch (error) {
    if (managedAssetKeys.length) {
      await deleteUnreferencedPublicationAssets(managedAssetKeys);
    }
    if (error instanceof JobClaimLostError) return "skipped";
    const recorded = await finishFailedJob(job, attempt, error, claimToken);
    return recorded ? "failed" : "skipped";
  }
}

async function deferPublicationParse(
  job: JobRow,
  result: Extract<InvocationResult, { kind: "publication_parse_pending" }>,
  claimToken: string,
): Promise<void> {
  const now = Date.now();
  const retryAfterMs = Math.max(
    2_000,
    Math.min(60_000, Math.floor(result.retryAfterMs)),
  );
  const payload = JSON.stringify({
    ...result.payload,
    adobeState: result.state,
  });
  const deferred = await database()
    .prepare(
      `UPDATE background_jobs
       SET status = 'queued', payload = ?,
           attempts = CASE WHEN attempts > 0 THEN attempts - 1 ELSE 0 END,
           error = NULL, claim_token = NULL, run_after = ?, updated_at = ?
       WHERE id = ? AND status = 'running' AND claim_token = ?`,
    )
    .bind(payload, now + retryAfterMs, now, job.id, claimToken)
    .run();
  if ((deferred.meta.changes ?? 0) !== 1) {
    throw new JobClaimLostError(
      "The pending Adobe extraction lease was replaced before it could be deferred.",
    );
  }
}

/**
 * A provider rate-limit or quota answer is not a failed attempt: requeue the
 * job without consuming its attempt budget and postpone every other due email
 * to the same time, so the run does not keep calling an exhausted provider.
 * Other job types are unaffected. Returns the number of emails postponed.
 */
async function deferRateLimitedEmail(
  job: JobRow,
  delayMs: number,
  claimToken: string,
): Promise<number> {
  const now = Date.now();
  const runAfter = now + delayMs;
  const message = "The email provider reported a rate limit or sending quota; delivery is postponed.";
  const db = database();
  const [own, others] = await db.batch([
    db
      .prepare(
        `UPDATE background_jobs
         SET status = 'queued',
             attempts = CASE WHEN attempts > 0 THEN attempts - 1 ELSE 0 END,
             error = ?, claim_token = NULL, run_after = ?, updated_at = ?
         WHERE id = ? AND status = 'running' AND claim_token = ?`,
      )
      .bind(message, runAfter, now, job.id, claimToken),
    db
      .prepare(
        `UPDATE background_jobs SET run_after = ?, updated_at = ?
         WHERE type = 'email' AND status = 'queued' AND run_after < ? AND id <> ?`,
      )
      .bind(runAfter, now, runAfter, job.id),
  ]);
  if ((own.meta.changes ?? 0) !== 1) {
    throw new JobClaimLostError("The email lease was replaced before it could be deferred.");
  }
  return 1 + (others.meta.changes ?? 0);
}

async function deleteApplicantData(job: JobRow, claimToken: string): Promise<void> {
  const payload = safeJson<StoredFilePayload | null>(job.payload, null);
  const applicantId = stringField(payload?.applicationId);
  const key = stringField(payload?.key);
  const rawReason = payload?.reason;
  if (
    !applicantId ||
    !key ||
    !isApplicantDeletionReason(rawReason) ||
    !isApplicantCvKey(applicantId, key)
  ) {
    throw new PermanentJobError("The applicant deletion job payload is invalid.");
  }

  const applicant = await database()
    .prepare(
      `SELECT cv_key, submitted_at, retention_expires_at, deletion_requested_at,
              deletion_requested_by
       FROM applicants WHERE id = ? LIMIT 1`,
    )
    .bind(applicantId)
    .first<{
      cv_key: string;
      submitted_at: number;
      retention_expires_at: number | null;
      deletion_requested_at: number | null;
      deletion_requested_by: string | null;
  }>();
  if (!applicant) {
    await privateFiles().delete(key);
    const db = database();
    const cleanup = await db.batch([
      db
        .prepare(
          `DELETE FROM background_jobs
           WHERE id <> ?
             AND EXISTS (
               SELECT 1 FROM background_jobs AS claimed_job
               WHERE claimed_job.id = ? AND claimed_job.status = 'running'
                 AND claimed_job.claim_token = ?
             )
             AND ${jobApplicantSql()} = ?`,
        )
        .bind(job.id, job.id, claimToken, applicantId),
      db
        .prepare(
          `DELETE FROM audit_log
           WHERE entity_type = 'applicant' AND entity_id = ?
             AND EXISTS (
               SELECT 1 FROM background_jobs
               WHERE id = ? AND status = 'running' AND claim_token = ?
             )`,
        )
        .bind(applicantId, job.id, claimToken),
      db
        .prepare(
          `DELETE FROM background_jobs
           WHERE id = ? AND status = 'running' AND claim_token = ?`,
        )
        .bind(job.id, claimToken),
    ]);
    if ((cleanup.at(-1)?.meta.changes ?? 0) !== 1) {
      throw new JobClaimLostError("The applicant deletion lease was replaced.");
    }
    return;
  }
  if (applicant.cv_key !== key || !applicant.deletion_requested_at) {
    throw new PermanentJobError(
      "The applicant deletion request no longer matches the stored record.",
    );
  }
  if (
    rawReason === "retention_expired" &&
    effectiveApplicantRetentionDeadline(
      applicant.retention_expires_at,
      applicant.submitted_at,
    ) > Date.now()
  ) {
    throw new PermanentJobError(
      "The applicant has not reached the recorded retention date.",
    );
  }
  if (
    rawReason !== "retention_expired" &&
    !applicant.deletion_requested_by
  ) {
    throw new PermanentJobError(
      "The applicant deletion does not have an authorised requester.",
    );
  }

  // R2 and D1 cannot share a transaction. Removing the private object first is
  // intentionally idempotent: if the following D1 batch fails, the job retries
  // and no CV becomes reachable while a deletion is pending.
  await assertActiveJobClaim(job.id, claimToken);
  await privateFiles().delete(key);
  const db = database();
  const results = await db.batch([
    db
      .prepare(
        `DELETE FROM background_jobs
         WHERE id <> ?
           AND EXISTS (
             SELECT 1 FROM background_jobs AS claimed_job
             WHERE claimed_job.id = ? AND claimed_job.status = 'running'
               AND claimed_job.claim_token = ?
           )
           AND ${jobApplicantSql()} = ?`,
      )
      .bind(job.id, job.id, claimToken, applicantId),
    db
      .prepare(
        `DELETE FROM applicant_notes
         WHERE applicant_id = ? AND EXISTS (
           SELECT 1 FROM background_jobs
           WHERE id = ? AND status = 'running' AND claim_token = ?
         )`,
      )
      .bind(applicantId, job.id, claimToken),
    db
      .prepare(
        `DELETE FROM applicant_status_history
         WHERE applicant_id = ? AND EXISTS (
           SELECT 1 FROM background_jobs
           WHERE id = ? AND status = 'running' AND claim_token = ?
         )`,
      )
      .bind(applicantId, job.id, claimToken),
    db
      .prepare(
        `DELETE FROM audit_log
         WHERE entity_type = 'applicant' AND entity_id = ?
           AND EXISTS (
             SELECT 1 FROM background_jobs
             WHERE id = ? AND status = 'running' AND claim_token = ?
           )`,
      )
      .bind(applicantId, job.id, claimToken),
    db
      .prepare(
        `DELETE FROM applicants
         WHERE id = ? AND cv_key = ? AND deletion_requested_at IS NOT NULL
           AND EXISTS (
             SELECT 1 FROM background_jobs
             WHERE id = ? AND status = 'running' AND claim_token = ?
           )`,
      )
      .bind(applicantId, key, job.id, claimToken),
    db
      .prepare(
        `DELETE FROM background_jobs
         WHERE id = ? AND status = 'running' AND claim_token = ?`,
      )
      .bind(job.id, claimToken),
  ]);
  if ((results.at(-1)?.meta.changes ?? 0) !== 1) {
    throw new JobClaimLostError("The applicant deletion lease was replaced.");
  }
}

async function assertActiveJobClaim(id: string, claimToken: string): Promise<void> {
  const claimed = await database()
    .prepare(
      `SELECT 1 AS present FROM background_jobs
       WHERE id = ? AND status = 'running' AND claim_token = ? LIMIT 1`,
    )
    .bind(id, claimToken)
    .first<{ present: number }>();
  if (!claimed) throw new JobClaimLostError("The background job lease was replaced.");
}

function isIntegrationJobType(value: string): value is IntegrationJobType {
  return (INTEGRATION_JOB_TYPES as readonly string[]).includes(value);
}

function integrationFor(
  type: IntegrationJobType,
  secrets: RuntimeSecrets,
): IntegrationConfig | null {
  if (type === "email") {
    const emailProvider = resolveEmailProvider(secrets, {
      allowLoopbackHttp: process.env.NODE_ENV === "development",
    });
    return emailProvider
      ? {
          endpoint: emailProvider.endpoint,
          token: emailProvider.token,
          emailProvider,
          canonicalSiteUrl:
            canonicalHttpsSiteUrl(secrets.NEXT_PUBLIC_SITE_URL) ?? undefined,
        }
      : null;
  }
  if (type === "file_scan") {
    const malwareProvider = resolveMalwareProvider(secrets, {
      allowLoopbackHttp: process.env.NODE_ENV === "development",
    });
    return malwareProvider
      ? {
          endpoint: malwareProvider.endpoint,
          token:
            malwareProvider.kind === "webhook"
              ? malwareProvider.bearerToken
              : undefined,
          malwareProvider,
        }
      : null;
  }
  const parserProvider = resolveParserProvider(secrets, {
    allowLoopbackHttp: process.env.NODE_ENV === "development",
  });
  if (parserProvider?.kind === "webhook") {
    return {
      endpoint: parserProvider.endpoint,
      token: parserProvider.token,
    };
  }
  return parserProvider?.kind === "adobe"
    ? { endpoint: parserProvider.config.baseUrl, adobeParser: parserProvider.config }
    : null;
}

async function invokeIntegration(
  job: JobRow,
  integration: IntegrationConfig,
  claimToken: string,
): Promise<InvocationResult> {
  const endpoint = validatedIntegrationUrl(integration.endpoint, {
    allowLoopbackHttp: process.env.NODE_ENV === "development",
  });
  if (!endpoint) {
    throw new PermanentJobError(
      "The integration URL must use HTTPS (loopback HTTP is allowed only in development).",
    );
  }
  const baseHeaders: Record<string, string> = {
    "idempotency-key": jobIdempotencyKey(job),
    "x-ma-watch-job-id": job.id,
    "x-ma-watch-job-type": job.type,
    ...(integration.token
      ? { authorization: `Bearer ${integration.token}` }
      : {}),
  };

  if (job.type === "email") {
    const emailJob = safeJson<EmailJob | null>(job.payload, null);
    if (!emailJob) throw new PermanentJobError("The email job payload is invalid.");
    if (!integration.emailProvider) {
      throw new PermanentJobError("The email integration is invalid.");
    }
    let summary: { subject: string; text: string } | undefined;
    if (emailJob.template === "applications-summary") {
      try {
        const rendered = await renderApplicationsSummary(emailJob.data ?? {}, integration.canonicalSiteUrl);
        // Every application in the window was deleted: nothing to send.
        if (!rendered) return { kind: "email" };
        summary = rendered;
      } catch (error) {
        if (error instanceof ApplicationsSummaryConfigurationError) {
          throw new PermanentJobError(error.message);
        }
        throw error;
      }
    }
    const body = buildEmailPayload(
      emailJob,
      integration.canonicalSiteUrl,
      integration.emailProvider.kind === "resend" ? integration.emailProvider.replyTo : undefined,
      summary,
    );
    const response = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers: { ...baseHeaders, "content-type": "application/json" },
      body: JSON.stringify(
        emailProviderRequestBody(integration.emailProvider, body),
      ),
    });
    if (response.status === 429) {
      // Resend names its quota errors in the body; a short read is enough.
      const detail = new TextDecoder().decode(
        await readBoundedIntegrationResponse(response).catch(() => new Uint8Array()),
      ).slice(0, 2_000);
      const quota = /daily_quota/.test(detail) ? "daily" : /monthly_quota/.test(detail) ? "monthly" : null;
      return {
        kind: "email_rate_limited",
        delayMs: emailRateLimitDelayMs(response.headers.get("retry-after"), quota),
      };
    }
    assertSuccessfulResponse(response);
    return { kind: "email" };
  }

  if (job.type !== "file_scan" && job.type !== "publication_parse") {
    throw new PermanentJobError("Unsupported background job type.");
  }

  const payload = safeJson<StoredFilePayload | null>(job.payload, null);
  if (!payload) throw new PermanentJobError("The stored-file job payload is invalid.");
  const key = storedFileKey(payload, job.type);
  if (job.type === "publication_parse" && integration.adobeParser) {
    return invokeAdobeParser(
      job,
      payload,
      key,
      integration.adobeParser,
      claimToken,
    );
  }
  const object = await privateFiles().get(key);
  if (!object) throw new PermanentJobError("The stored PDF is unavailable.");
  if (
    job.type === "publication_parse" &&
    object.customMetadata?.scanStatus !== "clean"
  ) {
    throw new PermanentJobError(
      "The stored PDF has not passed the required malware scan.",
    );
  }
  // Avoid buffering the PDF into an ArrayBuffer (and copying it again into a
  // Blob): stream the R2 body directly, or hand FormData the object's Blob.
  const resourceId =
    stringField(payload.publicationId) ?? stringField(payload.applicationId);
  const contentType = object.httpMetadata?.contentType ?? "application/pdf";
  const request: { headers: Record<string, string>; body: BodyInit } =
    job.type === "file_scan" && integration.malwareProvider?.kind === "cloudmersive"
      ? cloudmersiveScanRequest(
          integration.malwareProvider,
          await object.blob(),
          contentType,
        )
      : {
          headers: {
            "content-type": contentType,
            "content-length": String(object.size),
          },
          body: object.body,
        };
  const response = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: {
      ...baseHeaders,
      ...request.headers,
      ...(resourceId ? { "x-ma-watch-resource-id": resourceId } : {}),
    },
    body: request.body,
    // Never forward a private file or provider credential to a redirect target.
    redirect: "manual",
  });
  assertSuccessfulResponse(response);

  if (job.type === "file_scan") {
    if (!integration.malwareProvider) {
      throw new PermanentJobError("The malware integration is invalid.");
    }
    const result = await readJsonObject(response);
    const decision = interpretMalwareScanResult(
      integration.malwareProvider,
      result,
    );
    if (decision === "rejected") {
      throw new PermanentJobError("The malware scanner rejected the PDF.");
    }
    if (decision !== "clean") {
      throw new Error("The malware scanner did not return an explicit clean result.");
    }
    return { kind: "file_scan", payload };
  }

  const result = normaliseParserResult(await readJsonObject(response), payload);
  return { kind: "publication_parse", payload, result };
}

async function invokeAdobeParser(
  job: JobRow,
  payload: StoredFilePayload,
  key: string,
  config: AdobeParserConfig,
  claimToken: string,
): Promise<InvocationResult> {
  const publicationId = stringField(payload.publicationId);
  if (!publicationId) {
    throw new PermanentJobError("The Adobe parser job is not linked to a publication.");
  }
  const publication = await database()
    .prepare(
      `SELECT type FROM publications
       WHERE id = ? AND source_pdf_key = ? AND type IN ('strategic', 'legal')
       LIMIT 1`,
    )
    .bind(publicationId, key)
    .first<{ type: "strategic" | "legal" }>();

  // A source replacement can make a queued parser job stale. Do not spend a
  // provider transaction in that case; finishPublicationParse will mark this
  // obsolete job succeeded without attaching output to the new source.
  if (!publication) {
    return {
      kind: "publication_parse",
      payload,
      result: {
        status: "parse-failed",
        publicationId,
        parserVersion: "adobe-pdf-extract-stale-source",
        blocks: [],
        warnings: [],
        metadata: {},
        error: "The parser job was superseded by a newer source PDF.",
      },
    };
  }

  let managedAssetKeys: string[] = [];
  try {
    const state = adobeStateFromPayload(payload.adobeState);
    const outcome = state
      ? await pollAdobeExtractJob(config, state)
      : await startAdobeParserForStoredFile(config, key);

    if (outcome.kind === "pending") {
      return {
        kind: "publication_parse_pending",
        payload,
        state: outcome.state,
        retryAfterMs: outcome.retryAfterMs,
      };
    }
    if (outcome.kind === "failed") {
      return {
        kind: "publication_parse",
        payload,
        result: {
          status: "parse-failed",
          publicationId,
          parserVersion: "adobe-pdf-extract",
          blocks: [],
          warnings: [
            {
              code: outcome.code,
              severity: "error",
              message: outcome.message,
              requiresEditorialReview: true,
            },
          ],
          metadata: { provider: "adobe-pdf-services" },
          error: outcome.message,
        },
      };
    }

    // Completion only needs immutable object metadata plus the PDF signature.
    // A bounded range avoids re-buffering a source that may be up to 50 MB
    // while the Adobe JSON and figure archive are already resident.
    const object = await privateFiles().get(key, {
      range: { offset: 0, length: 8 },
    });
    if (!object) throw new PermanentJobError("The stored PDF is unavailable.");
    if (object.customMetadata?.scanStatus !== "clean") {
      throw new PermanentJobError(
        "The stored PDF has not passed the required malware scan.",
      );
    }
    const signatureBytes = new Uint8Array(await object.arrayBuffer());
    // Asset ids are deterministic per claim, so figure URLs can be planned
    // before any bytes are written. Only figures that survive validation are
    // then stored, avoiding writes (and cleanup queries) for unused figures.
    const storedFigures = await planAdobeFigureAssets(
      publicationId,
      job.id,
      claimToken,
      outcome.figureRenditions,
    );
    const extraction = mapAdobeStructuredData(outcome.structuredData, {
      figureAssets: storedFigures.assets,
    });
    const parserResult = adobeCompletionToParserResult(
      {
        jobId: job.id,
        publicationId,
        publicationType: publication.type,
        filename:
          object.customMetadata?.originalFilename ??
          key.split("/").at(-1) ??
          "source.pdf",
        mimeType: object.httpMetadata?.contentType ?? "application/pdf",
        size: object.size,
        bytes: signatureBytes,
        requestedAt: new Date().toISOString(),
      },
      { ...outcome, extraction },
    );
    // Retain only images that survive final parser validation. Mapping can
    // produce image candidates which are intentionally removed when the
    // completed parser result fails its safety checks.
    const referencedFigureSources = new Set(
      parserResult.blocks.flatMap(({ block }) =>
        block.type === "image" ? [block.src] : [],
      ),
    );
    const retainedRenditions =
      parserResult.status === "draft"
        ? outcome.figureRenditions.filter((rendition) => {
            const source = storedFigures.assets.get(rendition.path)?.src;
            return Boolean(source && referencedFigureSources.has(source));
          })
        : [];
    const retainedKeys = await storePlannedFigureRenditions(
      storedFigures.keysByPath,
      retainedRenditions,
    );
    managedAssetKeys = retainedKeys;
    return {
      kind: "publication_parse",
      payload,
      managedAssetKeys,
      result: {
        status: parserResult.status,
        publicationId,
        parserVersion: parserResult.parserVersion,
        blocks: parserResult.blocks.map((item) => item.block),
        warnings: parserResult.warnings,
        metadata: {
          ...parserResult.metadata,
          managedFigureCount: retainedKeys.length,
        },
        error:
          parserResult.status === "parse-failed"
            ? "Adobe extraction output did not pass the parser safety checks."
            : undefined,
      },
    };
  } catch (error) {
    if (managedAssetKeys.length) {
      await deleteUnreferencedPublicationAssets(managedAssetKeys);
    }
    if (
      error instanceof AdobeStructuredDataError ||
      (error instanceof AdobeParserAdapterError && !error.retryable)
    ) {
      throw new PermanentJobError(error.message);
    }
    throw error;
  }
}

async function planAdobeFigureAssets(
  publicationId: string,
  jobId: string,
  claimToken: string,
  renditions: readonly {
    path: string;
    bytes: Uint8Array;
    width: number;
    height: number;
  }[],
): Promise<{
  assets: Map<string, { src: string; width: number; height: number }>;
  keysByPath: Map<string, string>;
}> {
  const assets = new Map<
    string,
    { src: string; width: number; height: number }
  >();
  const keysByPath = new Map<string, string>();
  for (const rendition of renditions) {
    const assetId = `${await claimScopedImageId(jobId, claimToken, rendition.bytes)}.png`;
    assets.set(rendition.path, {
      src: `/api/publications/${encodeURIComponent(publicationId)}/images/${assetId}`,
      width: rendition.width,
      height: rendition.height,
    });
    keysByPath.set(
      rendition.path,
      `private/publication-assets/${publicationId}/${assetId}`,
    );
  }
  return { assets, keysByPath };
}

async function storePlannedFigureRenditions(
  keysByPath: ReadonlyMap<string, string>,
  renditions: readonly {
    path: string;
    bytes: Uint8Array;
    width: number;
    height: number;
  }[],
): Promise<string[]> {
  const keys: string[] = [];
  try {
    for (const rendition of renditions) {
      const key = keysByPath.get(rendition.path);
      if (!key) continue;
      const publicationId = key.split("/")[2] ?? "";
      await privateFiles().put(key, rendition.bytes, {
        httpMetadata: { contentType: "image/png" },
        customMetadata: {
          publicationId,
          originalFilename: rendition.path.split("/").at(-1) ?? "figure.png",
          width: String(rendition.width),
          height: String(rendition.height),
          source: "adobe-pdf-extract",
        },
      });
      keys.push(key);
    }
  } catch (error) {
    await deleteUnreferencedPublicationAssets(keys);
    throw error;
  }
  return keys;
}

async function deleteUnreferencedPublicationAssets(
  keys: readonly string[],
): Promise<void> {
  for (const key of new Set(keys)) {
    try {
      const match = key.match(
        /^private\/publication-assets\/(publication_[0-9a-f-]{36})\/([0-9a-f-]{36}\.png)$/i,
      );
      if (!match) continue;
      const [, publicationId, assetId] = match;
      if (!(await isPublicationAssetReferenced(publicationId, assetId))) await privateFiles().delete(key);
    } catch {
      // Cleanup must never replace the parser result or retry decision. The
      // orphan is safe and private; monitoring can surface repeated failures.
      console.error("Unable to clean up an unreferenced parser image.");
    }
  }
}

async function startAdobeParserForStoredFile(
  config: AdobeParserConfig,
  key: string,
) {
  const object = await privateFiles().get(key);
  if (!object) throw new PermanentJobError("The stored PDF is unavailable.");
  if (object.customMetadata?.scanStatus !== "clean") {
    throw new PermanentJobError(
      "The stored PDF has not passed the required malware scan.",
    );
  }
  return startAdobeExtractJob(config, await object.arrayBuffer());
}

function adobeStateFromPayload(value: unknown): AdobeExtractJobState | null {
  if (value === undefined) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new PermanentJobError("The persisted Adobe parser state is invalid.");
  }
  return value as AdobeExtractJobState;
}

function cloudmersiveScanRequest(
  provider: Extract<MalwareProviderConfig, { kind: "cloudmersive" }>,
  file: Blob,
  contentType: string,
): { headers: Record<string, string>; body: FormData } {
  const form = new FormData();
  form.append(
    "inputFile",
    file.type === contentType ? file : new Blob([file], { type: contentType }),
    "upload.pdf",
  );
  return {
    headers: {
      apikey: provider.apiKey,
      restrictfiletypes: ".pdf",
    },
    body: form,
  };
}

async function fetchWithTimeout(
  endpoint: string,
  init: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), JOB_REQUEST_TIMEOUT_MS);
  try {
    return await fetch(endpoint, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function assertSuccessfulResponse(response: Response): void {
  if (!response.ok) {
    throw new Error(`The integration returned HTTP ${response.status}.`);
  }
}

async function readJsonObject(response: Response): Promise<Record<string, unknown>> {
  try {
    const bytes = await readBoundedIntegrationResponse(response);
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new Error("The integration returned an invalid JSON response.");
  }
}

async function readBoundedIntegrationResponse(
  response: Response,
): Promise<Uint8Array> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > INTEGRATION_JSON_RESPONSE_LIMIT
  ) {
    throw new Error("Integration response too large");
  }
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      void reader.cancel().catch(() => undefined);
      reject(new Error("Integration response timed out"));
    }, JOB_REQUEST_TIMEOUT_MS);
  });
  const read = async () => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > INTEGRATION_JSON_RESPONSE_LIMIT) {
          void reader.cancel().catch(() => undefined);
          throw new Error("Integration response too large");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  };
  try {
    return await Promise.race([read(), deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function storedFileKey(
  payload: StoredFilePayload | null,
  type: "file_scan" | "publication_parse",
): string {
  const key = stringField(payload?.key);
  const allowed =
    type === "publication_parse"
      ? key?.startsWith("private/publications/")
      : key?.startsWith("private/publications/") ||
        key?.startsWith("private/applicants/");
  if (!key || !allowed) throw new PermanentJobError("The stored-file job payload is invalid.");
  return key;
}

function normaliseParserResult(
  value: Record<string, unknown>,
  payload: StoredFilePayload,
): ParserWebhookResult {
  const publicationId = stringField(payload.publicationId);
  const responsePublicationId = stringField(value.publicationId);
  const status = stringField(value.status);
  const parserVersion = stringField(value.parserVersion);
  if (
    !publicationId ||
    responsePublicationId !== publicationId ||
    (status !== "draft" && status !== "parse-failed") ||
    !parserVersion
  ) {
    throw new Error("The parser response does not match the requested publication.");
  }

  const rawBlocks = Array.isArray(value.blocks) ? value.blocks : [];
  const blocks: unknown[] = rawBlocks.map((entry) => {
    const candidate =
      entry && typeof entry === "object" && !Array.isArray(entry) && "block" in entry
        ? (entry as { block: unknown }).block
        : entry;
    return candidate;
  });
  const serialisedBlocks = JSON.stringify(blocks);
  if (utf8ByteLength(serialisedBlocks) > MAX_ARTICLE_BODY_BYTES) {
    throw new PermanentJobError("The parser output exceeds the article size limit.");
  }
  if (!validateArticleBlocks(blocks)) {
    throw new Error("The parser returned an unsafe or malformed article block.");
  }

  const warnings = Array.isArray(value.warnings) ? value.warnings : [];
  const metadata =
    value.metadata && typeof value.metadata === "object" && !Array.isArray(value.metadata)
      ? (value.metadata as Record<string, unknown>)
      : {};
  jsonWithinByteLimit(warnings, MAX_PARSE_WARNINGS_BYTES, "parser warnings");
  jsonWithinByteLimit(metadata, MAX_PARSE_METADATA_BYTES, "parser metadata");
  return {
    status,
    publicationId,
    parserVersion: parserVersion.slice(0, 120),
    blocks,
    warnings,
    metadata,
    error: stringField(value.error)?.slice(0, 500),
  };
}

function stringField(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function numberField(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function jsonWithinByteLimit(
  value: unknown,
  maxBytes: number,
  label: string,
): string {
  const serialised = JSON.stringify(value);
  if (utf8ByteLength(serialised) > maxBytes) {
    throw new PermanentJobError(`The ${label} exceeds its storage limit.`);
  }
  return serialised;
}

async function finishSuccessfulJob(
  job: JobRow,
  result: CompletedInvocationResult,
  claimToken: string,
): Promise<void> {
  if (result.kind === "email") {
    await markJobSucceeded(job.id, claimToken);
    return;
  }
  if (result.kind === "file_scan") {
    await finishFileScan(job, result.payload, claimToken);
    return;
  }
  const retained = await finishPublicationParse(
    job,
    result.payload,
    result.result,
    claimToken,
  );
  if (!retained && result.managedAssetKeys?.length) {
    await deleteUnreferencedPublicationAssets(result.managedAssetKeys);
  }
}

async function markJobSucceeded(id: string, claimToken: string): Promise<void> {
  const completed = await database()
    .prepare(
      `UPDATE background_jobs
       SET status = 'succeeded', error = NULL, claim_token = NULL, updated_at = ?
       WHERE id = ? AND status = 'running' AND claim_token = ?`,
    )
    .bind(Date.now(), id, claimToken)
    .run();
  if ((completed.meta.changes ?? 0) !== 1) {
    throw new JobClaimLostError("The background job lease was replaced.");
  }
}

async function finishFileScan(
  job: JobRow,
  payload: StoredFilePayload,
  claimToken: string,
): Promise<void> {
  const key = storedFileKey(payload, "file_scan");
  await assertActiveJobClaim(job.id, claimToken);
  await setStoredFileScanStatus(key, "clean");
  const now = Date.now();
  const publicationId = stringField(payload.publicationId);
  const applicationId = stringField(payload.applicationId);
  const db = database();
  const statements: D1PreparedStatement[] = [];

  if (publicationId) {
    const parseJobId = `job_parse_${job.id}`;
    const parsePayload = JSON.stringify({
      publicationId,
      key,
      replacement: payload.replacement === true,
      sourceScanJobId: job.id,
      expectedPublicationUpdatedAt: now,
    });
    statements.push(
      database()
        .prepare(
          `UPDATE publications
           SET status = CASE WHEN type = 'markets' THEN 'draft' ELSE 'parsing' END,
               parse_error = NULL, updated_at = ?
           WHERE id = ? AND source_pdf_key = ? AND status = 'uploaded'
             AND EXISTS (
               SELECT 1 FROM background_jobs
               WHERE id = ? AND status = 'running' AND claim_token = ?
             )`,
        )
        .bind(now, publicationId, key, job.id, claimToken),
      database()
        .prepare(
          `INSERT OR IGNORE INTO background_jobs
           (id, type, status, payload, attempts, run_after, created_at, updated_at)
           SELECT ?, 'publication_parse', 'queued', ?, 0, ?, ?, ?
           FROM publications
           WHERE id = ? AND source_pdf_key = ? AND type IN ('strategic', 'legal')
             -- Only queue parsing when the preceding statement in this batch
             -- moved the publication to parsing; an archived or manually
             -- drafted report must not consume a parser transaction.
             AND status = 'parsing' AND updated_at = ?
             AND EXISTS (
               SELECT 1 FROM background_jobs
               WHERE id = ? AND status = 'running' AND claim_token = ?
             )`,
        )
        .bind(
          parseJobId,
          parsePayload,
          now,
          now,
          now,
          publicationId,
          key,
          now,
          job.id,
          claimToken,
        ),
      database()
        .prepare(
          `INSERT INTO audit_log
           (id, actor_id, action, entity_type, entity_id, metadata, created_at)
           SELECT ?, NULL, 'publication.file_scan_succeeded', 'publication', id, ?, ?
           FROM publications WHERE id = ? AND source_pdf_key = ?
             AND EXISTS (
               SELECT 1 FROM background_jobs
               WHERE id = ? AND status = 'running' AND claim_token = ?
             )`,
        )
        .bind(
          createId("audit"),
          JSON.stringify({ jobId: job.id }),
          now,
          publicationId,
          key,
          job.id,
          claimToken,
        ),
    );
  } else if (applicationId) {
    statements.push(
      database()
        .prepare(
          `UPDATE applicants SET updated_at = ? WHERE id = ? AND cv_key = ?
           AND EXISTS (
             SELECT 1 FROM background_jobs
             WHERE id = ? AND status = 'running' AND claim_token = ?
           )`,
        )
        .bind(now, applicationId, key, job.id, claimToken),
      database()
        .prepare(
          `INSERT INTO audit_log
           (id, actor_id, action, entity_type, entity_id, metadata, created_at)
           SELECT ?, NULL, 'application.file_scan_succeeded', 'applicant', id, ?, ?
           FROM applicants WHERE id = ? AND cv_key = ?
             AND EXISTS (
               SELECT 1 FROM background_jobs
               WHERE id = ? AND status = 'running' AND claim_token = ?
             )`,
        )
        .bind(
          createId("audit"),
          JSON.stringify({ jobId: job.id }),
          now,
          applicationId,
          key,
          job.id,
          claimToken,
        ),
    );
  } else {
    throw new PermanentJobError("The file scan is not linked to a record.");
  }
  statements.push(
    db
      .prepare(
        `UPDATE background_jobs
         SET status = 'succeeded', error = NULL, claim_token = NULL, updated_at = ?
         WHERE id = ? AND status = 'running' AND claim_token = ?`,
      )
      .bind(now, job.id, claimToken),
  );
  const results = await db.batch(statements);
  if ((results.at(-1)?.meta.changes ?? 0) !== 1) {
    throw new JobClaimLostError("The file-scan lease was replaced.");
  }
}

async function setStoredFileScanStatus(
  key: string,
  status: "clean" | "rejected",
): Promise<void> {
  const bucket = privateFiles();
  const current = await bucket.get(key);
  if (!current) throw new PermanentJobError("The stored PDF is unavailable.");
  if (current.customMetadata?.scanStatus === status) return;

  // R2 metadata can only change by rewriting the object. Pipe the existing
  // known-length body back rather than buffering the whole PDF in memory.
  const written = await bucket.put(key, current.body, {
    httpMetadata: current.httpMetadata,
    customMetadata: {
      ...current.customMetadata,
      scanStatus: status,
      scanCheckedAt: new Date().toISOString(),
    },
    onlyIf: { etagMatches: current.etag },
  });
  if (written) return;
  const latest = await bucket.head(key);
  if (latest?.customMetadata?.scanStatus !== status) {
    throw new Error("The stored PDF changed while its scan result was recorded.");
  }
}

async function finishPublicationParse(
  job: JobRow,
  payload: StoredFilePayload,
  result: ParserWebhookResult,
  claimToken: string,
): Promise<boolean> {
  const key = storedFileKey(payload, "publication_parse");
  const now = Date.now();
  const blocks = jsonWithinByteLimit(
    result.blocks,
    MAX_ARTICLE_BODY_BYTES,
    "parser article body",
  );
  const warnings = jsonWithinByteLimit(
    result.warnings,
    MAX_PARSE_WARNINGS_BYTES,
    "parser warnings",
  );
  const metadata = jsonWithinByteLimit(
    result.metadata,
    MAX_PARSE_METADATA_BYTES,
    "parser metadata",
  );
  const parseError =
    result.status === "parse-failed"
      ? result.error ?? "The parser could not produce a reliable draft."
      : null;
  const current = await database()
    .prepare(
      `SELECT status, web_body, parser_version, parse_error, search_text, updated_at
       FROM publications
       WHERE id = ? AND source_pdf_key = ? AND type IN ('strategic', 'legal')
         AND EXISTS (
           SELECT 1 FROM background_jobs
           WHERE id = ? AND status = 'running' AND claim_token = ?
         )`,
    )
    .bind(result.publicationId, key, job.id, claimToken)
    .first<{
      status: string;
      web_body: string;
      parser_version: string | null;
      parse_error: string | null;
      search_text: string;
      updated_at: number;
    }>();

  if (!current) {
    // A replacement won the race. Complete the stale job without allowing its
    // output to attach to the current publication or revision history.
    await markJobSucceeded(job.id, claimToken);
    return false;
  }

  const expectedUpdatedAt = numberField(payload.expectedPublicationUpdatedAt);
  let appliedToCurrentDraft =
    result.status === "draft"
      ? current.status === "draft" &&
        current.web_body === blocks &&
        current.parser_version === result.parserVersion
      : current.status === "parse_failed" && current.parse_error === parseError;

  if (!appliedToCurrentDraft && expectedUpdatedAt !== null) {
    const update =
      result.status === "draft"
        ? await database()
            .prepare(
              `UPDATE publications
               SET status = 'draft', web_body = ?, parser_version = ?,
                   parse_warnings = ?, parse_error = NULL, structured_metadata = ?,
                   search_text = ?, updated_at = ?
               WHERE id = ? AND source_pdf_key = ? AND type IN ('strategic', 'legal')
                 AND status = 'parsing' AND updated_at = ? AND web_body = '[]'
                 AND EXISTS (
                   SELECT 1 FROM background_jobs
                   WHERE id = ? AND status = 'running' AND claim_token = ?
                 )`,
            )
            .bind(
              blocks,
              result.parserVersion,
              warnings,
              metadata,
              publicationSearchText(current.search_text, result.blocks),
              now,
              result.publicationId,
              key,
              expectedUpdatedAt,
              job.id,
              claimToken,
            )
            .run()
        : await database()
            .prepare(
              `UPDATE publications
               SET status = 'parse_failed', parser_version = ?, parse_warnings = ?,
                   parse_error = ?, structured_metadata = ?, updated_at = ?
               WHERE id = ? AND source_pdf_key = ? AND type IN ('strategic', 'legal')
                 AND status = 'parsing' AND updated_at = ?
                 AND EXISTS (
                   SELECT 1 FROM background_jobs
                   WHERE id = ? AND status = 'running' AND claim_token = ?
                 )`,
            )
            .bind(
              result.parserVersion,
              warnings,
              parseError,
              metadata,
              now,
              result.publicationId,
              key,
              expectedUpdatedAt,
              job.id,
              claimToken,
            )
            .run();
    appliedToCurrentDraft = (update.meta.changes ?? 0) > 0;
  }

  let workflowStateUpdated = appliedToCurrentDraft;
  if (!appliedToCurrentDraft) {
    const retainedCandidateWarning = {
      code:
        result.status === "draft"
          ? "PARSER_CANDIDATE_RETAINED"
          : "PARSER_FAILED_BODY_PRESERVED",
      severity: "warning",
      message:
        result.status === "draft"
          ? "A parser candidate was retained in revision history because editorial content changed while parsing. The current article body was preserved."
          : "Parsing failed after the source changed. Existing editorial content was preserved.",
      requiresEditorialReview: true,
    };
    let workflowWarnings: string;
    try {
      workflowWarnings = jsonWithinByteLimit(
        [...result.warnings, retainedCandidateWarning],
        MAX_PARSE_WARNINGS_BYTES,
        "parser warnings",
      );
    } catch {
      // The candidate revision retains the provider warnings. The current row
      // still gets the actionable race/failure warning without exceeding D1.
      workflowWarnings = JSON.stringify([retainedCandidateWarning]);
    }
    const workflowUpdate = await database()
      .prepare(
        `UPDATE publications
         SET status = ?, parser_version = ?, parse_warnings = ?, parse_error = ?,
             structured_metadata = ?, updated_at = ?
         WHERE id = ? AND source_pdf_key = ? AND type IN ('strategic', 'legal')
           AND status = 'parsing'
           AND EXISTS (
             SELECT 1 FROM background_jobs
             WHERE id = ? AND status = 'running' AND claim_token = ?
           )`,
      )
      .bind(
        result.status === "draft" ? "draft" : "parse_failed",
        result.parserVersion,
        workflowWarnings,
        parseError,
        metadata,
        now,
        result.publicationId,
        key,
        job.id,
        claimToken,
      )
      .run();
    workflowStateUpdated = (workflowUpdate.meta.changes ?? 0) > 0;
  }

  const revisionId = `revision_parse_${job.id}`;
  const db = database();
  const statements: D1PreparedStatement[] = [];

  if (result.status === "draft") {
    statements.push(
      database()
        .prepare(
          `INSERT OR IGNORE INTO publication_revisions
           (id, publication_id, revision_number, source_pdf_key, web_body,
            parse_warnings, note, created_by, created_at)
           SELECT ?, id,
             (SELECT COALESCE(MAX(revision_number), 0) + 1
              FROM publication_revisions WHERE publication_id = publications.id),
             ?, ?, ?, ?, NULL, ?
           FROM publications WHERE id = ? AND source_pdf_key = ?
             AND EXISTS (
               SELECT 1 FROM background_jobs
               WHERE id = ? AND status = 'running' AND claim_token = ?
             )`,
        )
        .bind(
          revisionId,
          key,
          blocks,
          warnings,
          appliedToCurrentDraft
            ? "Parser candidate applied to the empty draft"
            : "Parser candidate retained; current editorial body preserved",
          now,
          result.publicationId,
          key,
          job.id,
          claimToken,
        ),
    );
  }

  statements.push(
    database()
      .prepare(
        `INSERT INTO audit_log
         (id, actor_id, action, entity_type, entity_id, metadata, created_at)
         SELECT ?, NULL, ?, 'publication', id, ?, ?
         FROM publications WHERE id = ? AND source_pdf_key = ?
           AND EXISTS (
             SELECT 1 FROM background_jobs
             WHERE id = ? AND status = 'running' AND claim_token = ?
           )`,
      )
      .bind(
        createId("audit"),
        result.status === "draft"
          ? "publication.parse_completed"
          : "publication.parse_failed",
        JSON.stringify({
          jobId: job.id,
          parserVersion: result.parserVersion,
          appliedToCurrentDraft,
          workflowStateUpdated,
          candidateRevisionId: result.status === "draft" ? revisionId : null,
        }),
        now,
        result.publicationId,
        key,
        job.id,
        claimToken,
      ),
  );
  statements.push(
    db
      .prepare(
        `UPDATE background_jobs
         SET status = 'succeeded', error = NULL, claim_token = NULL, updated_at = ?
         WHERE id = ? AND status = 'running' AND claim_token = ?`,
      )
      .bind(now, job.id, claimToken),
  );
  const completed = await db.batch(statements);
  if ((completed.at(-1)?.meta.changes ?? 0) !== 1) {
    throw new JobClaimLostError("The publication-parser lease was replaced.");
  }
  return true;
}

async function finishFailedJob(
  job: JobRow,
  attempts: number,
  error: unknown,
  claimToken: string,
): Promise<boolean> {
  const terminal = error instanceof PermanentJobError || attempts >= JOB_MAX_ATTEMPTS;
  const now = Date.now();
  const message = safeJobError(error);
  const payload = safeJson<StoredFilePayload | null>(job.payload, null);
  const rawKey = stringField(payload?.key);
  const key =
    rawKey?.startsWith("private/publications/") ||
    rawKey?.startsWith("private/applicants/")
      ? rawKey
      : null;

  if (terminal && job.type === "file_scan" && key) {
    try {
      await assertActiveJobClaim(job.id, claimToken);
      await setStoredFileScanStatus(key, "rejected");
    } catch (metadataError) {
      if (metadataError instanceof JobClaimLostError) return false;
      console.error("Unable to record the rejected file scan metadata", metadataError);
    }
  }

  const db = database();
  const statements: D1PreparedStatement[] = [];

  const publicationId = stringField(payload?.publicationId);
  if (terminal && publicationId && key) {
    const publicationTypePredicate =
      job.type === "file_scan" ? "" : "AND type IN ('strategic', 'legal')";
    // An editor may take over a parser job while its worker still owns a
    // lease. Keep this guard in the mutation itself so a late terminal result
    // cannot move that recovered Draft back to parse_failed.
    const publicationStatusPredicate =
      job.type === "publication_parse" ? "AND status = 'parsing'" : "";
    statements.push(
      // Insert the audit row before the guarded state transition. D1 batches
      // execute in order, so the pre-transition `status = 'parsing'` predicate
      // still distinguishes a genuine parser failure from a recovered Draft.
      database()
        .prepare(
          `INSERT INTO audit_log
           (id, actor_id, action, entity_type, entity_id, metadata, created_at)
           SELECT ?, NULL, ?, 'publication', id, ?, ?
           FROM publications WHERE id = ? AND source_pdf_key = ?
             ${publicationStatusPredicate}
             AND EXISTS (
               SELECT 1 FROM background_jobs
               WHERE id = ? AND status = 'running' AND claim_token = ?
             )`,
        )
        .bind(
          createId("audit"),
          job.type === "file_scan"
            ? "publication.file_scan_failed"
            : "publication.parse_failed",
          JSON.stringify({ jobId: job.id, attempts }),
          now,
          publicationId,
          key,
          job.id,
          claimToken,
        ),
      database()
        .prepare(
          `UPDATE publications
           SET status = 'parse_failed', parse_error = ?, updated_at = ?
           WHERE id = ? AND source_pdf_key = ? ${publicationTypePredicate}
             ${publicationStatusPredicate}
             AND EXISTS (
               SELECT 1 FROM background_jobs
               WHERE id = ? AND status = 'running' AND claim_token = ?
             )`,
        )
        .bind(
          job.type === "file_scan"
            ? "The source PDF did not pass the required security scan."
            : "The parser could not produce a draft after repeated attempts.",
          now,
          publicationId,
          key,
          job.id,
          claimToken,
        ),
    );
  }

  const applicationId = stringField(payload?.applicationId);
  if (terminal && job.type === "file_scan" && applicationId && key) {
    statements.push(
      database()
        .prepare(
          `INSERT INTO audit_log
           (id, actor_id, action, entity_type, entity_id, metadata, created_at)
           SELECT ?, NULL, 'application.file_scan_failed', 'applicant', id, ?, ?
           FROM applicants WHERE id = ? AND cv_key = ?
             AND EXISTS (
               SELECT 1 FROM background_jobs
               WHERE id = ? AND status = 'running' AND claim_token = ?
             )`,
        )
        .bind(
          createId("audit"),
          JSON.stringify({ jobId: job.id, attempts }),
          now,
          applicationId,
          key,
          job.id,
          claimToken,
        ),
    );
  }
  statements.push(
    db
      .prepare(
        `UPDATE background_jobs
         SET status = ?, error = ?, claim_token = NULL, run_after = ?, updated_at = ?
         WHERE id = ? AND status = 'running' AND claim_token = ?`,
      )
      .bind(
        terminal ? "failed" : "queued",
        message,
        now + jobRetryDelayMs(attempts),
        now,
        job.id,
        claimToken,
      ),
  );
  const results = await db.batch(statements);
  return (results.at(-1)?.meta.changes ?? 0) === 1;
}

function safeJobError(error: unknown): string {
  if (error instanceof DOMException && error.name === "AbortError") {
    return "The integration request timed out.";
  }
  const message = error instanceof Error ? error.message : "The background job failed.";
  return message.replace(/[\r\n]+/g, " ").slice(0, 500);
}

function buildEmailPayload(
  job: EmailJob,
  canonicalSiteUrl?: string,
  replyTo?: string,
  summary?: { subject: string; text: string },
) {
  const division = titleCase(job.data.division ?? "");
  const adminApplicationUrl =
    job.template === "new-application-admin"
      ? secureAdminApplicationUrl(
          canonicalSiteUrl,
          job.data.applicationPath,
        )
      : null;
  if (job.template === "new-application-admin" && !adminApplicationUrl) {
    throw new PermanentJobError(
      "The administrator application link is not securely configured.",
    );
  }
  const contact = replyTo || job.data.contactEmail;
  const help = contact ? `Questions? Contact ${contact}.` : "Questions? Contact the M&A Watch team.";
  const templates = {
    "applicant-confirmation": {
      subject: "We received your M&A Watch application",
      text: `Hello ${job.data.name},\n\nThank you for applying to M&A Watch's ${division} ${job.data.divisionNoun === "divisions" ? "divisions" : "division"}. We have received your application. This confirmation does not imply acceptance.\n\n${help}`,
    },
    "new-application-admin": {
      subject: `New ${division} application — ${job.data.name}`,
      text: `${job.data.name} from ${job.data.university} submitted an application to ${division} at ${job.data.submittedAt ?? "the recorded submission time"}. Open the secure applicant record: ${adminApplicationUrl}`,
    },
    "applications-summary": summary ?? { subject: "", text: "" },
    "account-invitation": {
      subject: "You have been invited to administer M&A Watch",
      text: `You have been invited to the M&A Watch administration system. ${job.data.invitationUrl ?? "Sign in through the administration area."}`,
    },
    "member-invitation": {
      subject: "Set up your M&A Watch team profile",
      text: `Welcome to M&A Watch${job.data.name ? `, ${job.data.name}` : ""}. A team profile has been prepared for you. It is not public: nothing about you appears on the website until you choose to show it. Sign in with this email address to add your photograph, biography and LinkedIn, and to decide whether you appear on the Team page: ${job.data.invitationUrl ?? "open the account page on the M&A Watch website."}`,
    },
    "account-disabled": {
      subject: "Your M&A Watch administration access changed",
      text: "Your M&A Watch administration access has been disabled. Contact a Super User if you believe this was unexpected.",
    },
  } as const;
  const template = templates[job.template];
  if (!template?.text || !Array.isArray(job.to) || !job.to.length) {
    throw new PermanentJobError("The email job payload is invalid.");
  }
  return { ...template, to: job.to, template: job.template, data: job.data };
}

function titleCase(value: string): string {
  return value ? `${value[0].toUpperCase()}${value.slice(1)}` : value;
}
