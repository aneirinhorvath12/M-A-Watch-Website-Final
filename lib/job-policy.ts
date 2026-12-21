export const JOB_MAX_ATTEMPTS = 5;
export const JOB_LEASE_MS = 5 * 60 * 1000;
export const JOB_REQUEST_TIMEOUT_MS = 30 * 1000;
/**
 * Jobs claimed by one maintenance run. D1, R2 and provider calls all count
 * towards the platform's per-request subrequest limit: a ten-job run makes 60
 * to 80 of them and a five-job run stays under 50, the lowest platform limit.
 * So the default is five, and MAINTENANCE_JOB_LIMIT raises it (to at most ten)
 * once the hosting plan is known to allow it.
 */
export const MAINTENANCE_JOB_LIMIT_DEFAULT = 5;
export const MAINTENANCE_JOB_LIMIT_MAX = 10;

export function maintenanceJobLimit(configured: string | undefined): number {
  const value = Number((configured ?? "").trim() || MAINTENANCE_JOB_LIMIT_DEFAULT);
  if (!Number.isInteger(value) || value < 1) return MAINTENANCE_JOB_LIMIT_DEFAULT;
  return Math.min(value, MAINTENANCE_JOB_LIMIT_MAX);
}

/** Administrators receive at most one application summary per interval. */
export const APPLICATIONS_SUMMARY_INTERVAL_MS = 60 * 60 * 1000;
/** Delay after a window closes, so every application in it has committed. */
export const APPLICATIONS_SUMMARY_SETTLE_MS = 2 * 60 * 1000;
export const APPLICATIONS_SUMMARY_MAX_LISTED = 25;

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/**
 * Delay before retrying an email after a provider rate-limit or quota answer.
 * Honours Retry-After (seconds or HTTP date); without one, a daily quota waits
 * for the next UTC day (Resend resets at midnight UTC), a monthly quota six
 * hours and a plain rate limit five minutes. Always between 1 minute and 1 day.
 */
export function emailRateLimitDelayMs(
  retryAfter: string | null,
  quota: "daily" | "monthly" | null,
  now = Date.now(),
): number {
  let delay = Number.NaN;
  const value = retryAfter?.trim();
  if (value && /^\d+$/.test(value)) delay = Number(value) * 1000;
  else if (value) delay = Date.parse(value) - now;
  if (!Number.isFinite(delay)) {
    delay =
      quota === "daily"
        ? DAY_MS - (now % DAY_MS) + MINUTE_MS
        : quota === "monthly"
          ? 6 * 60 * MINUTE_MS
          : 5 * MINUTE_MS;
  }
  return Math.max(MINUTE_MS, Math.min(DAY_MS, Math.ceil(delay)));
}

export function jobRetryDelayMs(attempts: number): number {
  const boundedAttempts = Math.max(1, Math.min(Math.floor(attempts), 16));
  return Math.min(60 * 60 * 1000, 2 ** boundedAttempts * 30_000);
}

export function jobIdempotencyKey(job: { id: string; type: string }): string {
  return `ma-watch:${job.type}:${job.id}`;
}
