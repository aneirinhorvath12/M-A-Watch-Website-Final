// An operator can quarantine specific pre-existing scans without changing the
// publication, its revisions, or the private file. Held jobs are never eligible
// for normal claims or stale-lease recovery, even after a deployment rollback.
export function publicationScanHold(raw: string | undefined, now: number) {
  if (!raw?.trim()) return null;
  const ids = [...new Set(raw.split(",").map((id) => id.trim()))];
  const jobId = /^job_[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  if (ids.length > 50 || ids.some((id) => !jobId.test(id))) {
    throw new Error("Invalid publication scan hold configuration.");
  }
  return {
    sql: `UPDATE background_jobs SET status = 'held', updated_at = ?
          WHERE id IN (${ids.map(() => "?").join(", ")})
            AND type = 'file_scan' AND status = 'queued'
            AND claim_token IS NULL
            AND json_extract(payload, '$.publicationId') IS NOT NULL
            AND json_extract(payload, '$.key') GLOB 'private/publications/*'`,
    params: [now, ...ids],
  };
}
