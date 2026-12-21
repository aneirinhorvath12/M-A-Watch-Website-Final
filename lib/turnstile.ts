// Cloudflare Turnstile for the public application form. Shared by the server
// route and the client form, so this module must not read runtime bindings.

export const TURNSTILE_SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
export const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const TURNSTILE_ACTION = "application";
export const TURNSTILE_RESPONSE_FIELD = "cf-turnstile-response";
export const TURNSTILE_VERIFY_TIMEOUT_MS = 5_000;
const MAX_TOKEN_LENGTH = 2_048;

export type TurnstileEnv = {
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
};

export type TurnstileConfig = { siteKey: string; secretKey: string };

/** Turnstile is enforced only when both keys are set; otherwise it is off. */
export function resolveTurnstile(runtime: TurnstileEnv): TurnstileConfig | null {
  const siteKey = runtime.TURNSTILE_SITE_KEY?.trim();
  const secretKey = runtime.TURNSTILE_SECRET_KEY?.trim();
  return siteKey && secretKey ? { siteKey, secretKey } : null;
}

/**
 * `invalid`: the applicant must solve a new challenge (missing, expired,
 * reused or rejected token). `unavailable`: Siteverify could not answer or
 * our secret was rejected; fail closed and ask the applicant to retry later.
 */
export type TurnstileVerification =
  | { ok: true }
  | { ok: false; reason: "invalid" | "unavailable" };

export async function verifyTurnstileToken(
  input: {
    secretKey: string;
    token: unknown;
    remoteIp?: string | null;
    expectedHostname?: string;
  },
  fetchImplementation: typeof fetch = fetch,
  timeoutMs = TURNSTILE_VERIFY_TIMEOUT_MS,
): Promise<TurnstileVerification> {
  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (!token || token.length > MAX_TOKEN_LENGTH) {
    return { ok: false, reason: "invalid" };
  }
  const body = new URLSearchParams({ secret: input.secretKey, response: token });
  if (input.remoteIp) body.set("remoteip", input.remoteIp);

  let result: unknown;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImplementation(TURNSTILE_VERIFY_URL, {
      method: "POST",
      body,
      redirect: "manual",
      signal: controller.signal,
    });
    if (!response.ok) return { ok: false, reason: "unavailable" };
    result = await response.json();
  } catch {
    // Timeouts, network failures and malformed JSON all fail closed.
    return { ok: false, reason: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
  if (!result || typeof result !== "object" || typeof (result as { success?: unknown }).success !== "boolean") {
    return { ok: false, reason: "unavailable" };
  }
  const outcome = result as {
    success: boolean;
    hostname?: unknown;
    action?: unknown;
    "error-codes"?: unknown;
  };
  if (outcome.success !== true) {
    const codes = Array.isArray(outcome["error-codes"]) ? outcome["error-codes"] : [];
    if (codes.some((code) => code === "internal-error" || code === "missing-input-secret" || code === "invalid-input-secret")) {
      // Never log the secret or token; the code alone identifies the fault.
      console.error("Turnstile verification unavailable", {
        codes: codes.filter((code) => typeof code === "string").slice(0, 5),
      });
      return { ok: false, reason: "unavailable" };
    }
    return { ok: false, reason: "invalid" };
  }
  // A token issued for another form or another site is not accepted here.
  if (typeof outcome.action === "string" && outcome.action && outcome.action !== TURNSTILE_ACTION) {
    return { ok: false, reason: "invalid" };
  }
  if (
    input.expectedHostname &&
    typeof outcome.hostname === "string" &&
    outcome.hostname &&
    outcome.hostname.toLowerCase() !== input.expectedHostname.toLowerCase()
  ) {
    return { ok: false, reason: "invalid" };
  }
  return { ok: true };
}
