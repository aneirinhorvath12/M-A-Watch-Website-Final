import { effectiveApplicantRetentionSql } from "@/lib/applicant-retention";
import { formatDivisions, storedDivisions } from "@/lib/application-options";
import type { EmailJob } from "@/lib/email-queue";
import {
  APPLICATIONS_SUMMARY_INTERVAL_MS,
  APPLICATIONS_SUMMARY_MAX_LISTED,
  APPLICATIONS_SUMMARY_SETTLE_MS,
} from "@/lib/job-policy";
import { database } from "@/lib/platform";
import { canonicalHttpsSiteUrl } from "@/lib/recruitment-policy";

/**
 * Administrators get one summary per fixed UTC window instead of one email per
 * application. The submission that opens a window inserts the window's job in
 * the same batch as the applicant (INSERT OR IGNORE on a deterministic ID), so
 * every application belongs to exactly one summary and concurrent submissions
 * cannot queue a duplicate. The job is due only after the window closes. Its
 * payload holds the window and recipients only: names are read at send time,
 * so a deleted applicant is never emailed and no applicant data lingers in the
 * job outbox.
 */
export function applicationsSummaryJob(
  submittedAt: number,
  recipients: string[],
): { id: string; runAfter: number; job: EmailJob } {
  const since = submittedAt - (submittedAt % APPLICATIONS_SUMMARY_INTERVAL_MS);
  const until = since + APPLICATIONS_SUMMARY_INTERVAL_MS;
  return {
    id: `job_applications_summary_${since}`,
    runAfter: until + APPLICATIONS_SUMMARY_SETTLE_MS,
    job: {
      template: "applications-summary",
      to: recipients,
      data: { since: String(since), until: String(until) },
    },
  };
}

/** A summary that can never be sent as stored (not worth retrying). */
export class ApplicationsSummaryConfigurationError extends Error {}

type SummaryApplicant = {
  id: string;
  name: string;
  university: string;
  division: string;
  divisions: string | null;
};

/** Null when every application in the window has since been deleted. */
export async function renderApplicationsSummary(
  data: Record<string, string>,
  canonicalSiteUrl: string | undefined,
  now = Date.now(),
): Promise<{ subject: string; text: string } | null> {
  const since = Number(data.since);
  const until = Number(data.until);
  const origin = canonicalHttpsSiteUrl(canonicalSiteUrl);
  if (!Number.isSafeInteger(since) || !Number.isSafeInteger(until) || until <= since) {
    throw new ApplicationsSummaryConfigurationError("The application summary window is invalid.");
  }
  if (!origin) {
    throw new ApplicationsSummaryConfigurationError(
      "The administrator application link is not securely configured.",
    );
  }
  const filter = `submitted_at >= ? AND submitted_at < ?
    AND deletion_requested_at IS NULL
    AND ${effectiveApplicantRetentionSql("applicants")} > ?`;
  const [count, listed] = await Promise.all([
    database()
      .prepare(`SELECT COUNT(*) AS count FROM applicants WHERE ${filter}`)
      .bind(since, until, now)
      .first<{ count: number }>(),
    database()
      .prepare(
        `SELECT id, name, university, division, divisions FROM applicants
         WHERE ${filter} ORDER BY submitted_at ASC, id ASC LIMIT ?`,
      )
      .bind(since, until, now, APPLICATIONS_SUMMARY_MAX_LISTED)
      .all<SummaryApplicant>(),
  ]);
  const total = count?.count ?? 0;
  if (!total) return null;
  const lines = listed.results.map((applicant) => {
    const divisions = formatDivisions(storedDivisions(applicant.divisions, applicant.division));
    const link = new URL(`/admin/applicants/${applicant.id}`, origin).toString();
    return `- ${applicant.name}, ${applicant.university} (${divisions}): ${link}`;
  });
  const more = total - listed.results.length;
  if (more > 0) {
    lines.push(`- and ${more} more: ${new URL("/admin/applicants", origin).toString()}`);
  }
  const window = `${new Date(since).toISOString().slice(0, 16).replace("T", " ")} to ${new Date(until).toISOString().slice(11, 16)} UTC`;
  return {
    subject: `${total} new M&A Watch application${total === 1 ? "" : "s"}`,
    text: `${total} application${total === 1 ? " was" : "s were"} submitted between ${window}.\n\n${lines.join("\n")}\n\nThe links open the secure applicant records and require an administrator sign-in.`,
  };
}
