import { jobApplicantSql, jobPublicationSql } from "@/lib/job-payload";
import { database } from "@/lib/platform";

/**
 * Applies the published retention policy to administrative audit history,
 * report autosaves and finished document jobs. It only counts what is due
 * unless RETENTION_CLEANUP_ENABLED is exactly "true".
 *
 * Applicants, email jobs, analytics and rate limits have their own rules in
 * job-runner.ts, which do not depend on this switch.
 */

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
export const AUDIT_RETENTION_YEARS = 2;
export const AUTOSAVES_KEPT_PER_REPORT = 50;
export const SUCCEEDED_JOB_RETENTION_MS = 30 * DAY_MS;
export const FAILED_JOB_RETENTION_MS = 90 * DAY_MS;

type RetentionCounts = { auditRecords: number; autosaves: number; documentJobs: number };
/** Counts rows due for removal, or rows this run removed when deletion is enabled. */
export type RetentionSummary = RetentionCounts & { deletionEnabled: boolean };

type RetentionRule = {
  summaryKey: keyof RetentionCounts;
  table: "audit_log" | "publication_revisions" | "background_jobs";
  /** Selects the `id` of every row due for removal: the only definition of it. */
  due: string;
  params: number[];
  /** Most rows removed by one run. Autosaves are fewer because each holds an article. */
  limit: number;
};

/**
 * Runs in the first quarter of each hour: many chances with the one-minute
 * scheduler, a few with the five-minute fallback (which GitHub often starts
 * late), and no stored state.
 */
export function isRetentionWindow(now: number): boolean {
  return now % (60 * MINUTE_MS) < 15 * MINUTE_MS;
}

function auditCutoff(now: number): number {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - AUDIT_RETENTION_YEARS);
  return cutoff.getTime();
}

function retentionRules(now: number): RetentionRule[] {
  // Readers trust the newest job of a type for a record, whatever its outcome.
  // In particular the newest scan is one of the two signals that let a report be
  // published or a CV be downloaded. Removing it would lock the file, or let an
  // older result answer instead, so it stays for as long as the record exists.
  const isNewestFor = (recordTable: string, recordSql: (table?: string) => string) =>
    `EXISTS (SELECT 1 FROM ${recordTable} WHERE ${recordTable}.id = ${recordSql("job")})
     AND NOT EXISTS (
       SELECT 1 FROM background_jobs newer
       WHERE ${recordSql("newer")} = ${recordSql("job")}
         AND newer.type = job.type AND newer.created_at > job.created_at
     )`;
  return [
    {
      summaryKey: "auditRecords",
      table: "audit_log",
      due: "SELECT id FROM audit_log WHERE created_at < ?",
      params: [auditCutoff(now)],
      limit: 200,
    },
    {
      summaryKey: "autosaves",
      // Every other note marks an upload, conversion, restore, published version
      // or similar milestone. Keeping the newest saves also keeps the newest
      // revision of every report, because that is one of them or a milestone.
      table: "publication_revisions",
      due: `SELECT id FROM (
              SELECT id, ROW_NUMBER() OVER (
                PARTITION BY publication_id ORDER BY revision_number DESC
              ) AS position
              FROM publication_revisions WHERE note = 'Editorial save'
            ) WHERE position > ?`,
      params: [AUTOSAVES_KEPT_PER_REPORT],
      limit: 20,
    },
    {
      // Only listed types are ever removed. An applicant deletion leaves a job
      // behind only when it failed, and that must stay visible until resolved.
      summaryKey: "documentJobs",
      table: "background_jobs",
      due: `SELECT id FROM background_jobs job
            WHERE job.type IN ('file_scan', 'publication_parse')
              AND ((job.status = 'succeeded' AND job.updated_at <= ?)
                OR (job.status = 'failed' AND job.updated_at <= ?))
              AND NOT (${isNewestFor("publications", jobPublicationSql)})
              AND NOT (${isNewestFor("applicants", jobApplicantSql)})`,
      params: [now - SUCCEEDED_JOB_RETENTION_MS, now - FAILED_JOB_RETENTION_MS],
      limit: 100,
    },
  ];
}

/** One D1 round trip in either mode. */
export async function runRetentionCleanup(
  now: number,
  enabled: string | undefined,
): Promise<RetentionSummary> {
  const db = database();
  const rules = retentionRules(now);
  if (enabled !== "true") {
    const counts = rules.map(({ summaryKey, due }) => `(SELECT COUNT(*) FROM (${due})) AS ${summaryKey}`);
    const row = await db
      .prepare(`SELECT ${counts.join(", ")}`)
      .bind(...rules.flatMap((rule) => rule.params))
      .first<RetentionCounts>();
    if (!row) throw new Error("The retention report returned no counts.");
    return { deletionEnabled: false, ...row };
  }
  const results = await db.batch(
    rules.map(({ table, due, params, limit }) =>
      db.prepare(`DELETE FROM ${table} WHERE id IN (${due} LIMIT ${limit})`).bind(...params),
    ),
  );
  const removed = rules.map(({ summaryKey }, index) => [summaryKey, results[index].meta.changes ?? 0]);
  return { deletionEnabled: true, ...(Object.fromEntries(removed) as RetentionCounts) };
}
