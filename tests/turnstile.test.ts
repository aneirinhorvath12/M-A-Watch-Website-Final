import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveTurnstile,
  TURNSTILE_VERIFY_URL,
  verifyTurnstileToken,
} from "../lib/turnstile";

const input = {
  secretKey: "turnstile-secret",
  token: "token-value",
  remoteIp: "203.0.113.7",
  expectedHostname: "mawatch.example",
};

function answering(body: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchStub = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return typeof body === "string"
      ? new Response(body, { status })
      : Response.json(body, { status });
  }) as unknown as typeof fetch;
  return { calls, fetchStub };
}

test("Turnstile is enabled only when both keys are set", () => {
  assert.equal(resolveTurnstile({}), null);
  assert.equal(resolveTurnstile({ TURNSTILE_SITE_KEY: "site" }), null);
  assert.equal(resolveTurnstile({ TURNSTILE_SECRET_KEY: "secret", TURNSTILE_SITE_KEY: " " }), null);
  assert.deepEqual(
    resolveTurnstile({ TURNSTILE_SITE_KEY: " site ", TURNSTILE_SECRET_KEY: "secret" }),
    { siteKey: "site", secretKey: "secret" },
  );
});

test("a successful Siteverify answer is accepted and sends secret, token and IP", async () => {
  const { calls, fetchStub } = answering({ success: true, hostname: "mawatch.example", action: "application" });
  assert.deepEqual(await verifyTurnstileToken(input, fetchStub), { ok: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, TURNSTILE_VERIFY_URL);
  assert.equal(calls[0].init.method, "POST");
  const body = calls[0].init.body as URLSearchParams;
  assert.equal(body.get("secret"), "turnstile-secret");
  assert.equal(body.get("response"), "token-value");
  assert.equal(body.get("remoteip"), "203.0.113.7");
});

test("rejected, expired, foreign or missing tokens are invalid", async () => {
  for (const body of [
    { success: false, "error-codes": ["timeout-or-duplicate"] },
    { success: false, "error-codes": ["invalid-input-response"] },
    { success: false },
    { success: true, hostname: "attacker.example", action: "application" },
    { success: true, hostname: "mawatch.example", action: "newsletter" },
  ]) {
    const { fetchStub } = answering(body);
    assert.deepEqual(await verifyTurnstileToken(input, fetchStub), { ok: false, reason: "invalid" }, JSON.stringify(body));
  }
  for (const token of [undefined, "", "   ", "x".repeat(2_049), 42]) {
    const { calls, fetchStub } = answering({ success: true });
    assert.deepEqual(await verifyTurnstileToken({ ...input, token }, fetchStub), { ok: false, reason: "invalid" });
    assert.equal(calls.length, 0, "no Siteverify call without a plausible token");
  }
});

test("outages, malformed answers and our own secret faults fail closed as unavailable", async () => {
  const cases: Array<[unknown, number]> = [
    ["not json", 200],
    [[], 200],
    [{ hostname: "mawatch.example" }, 200],
    [{ success: true }, 500],
    [{ success: false, "error-codes": ["internal-error"] }, 200],
    [{ success: false, "error-codes": ["invalid-input-secret"] }, 200],
  ];
  for (const [body, status] of cases) {
    const { fetchStub } = answering(body, status);
    assert.deepEqual(await verifyTurnstileToken(input, fetchStub), { ok: false, reason: "unavailable" }, JSON.stringify(body));
  }
  const networkFailure = (async () => { throw new TypeError("network"); }) as unknown as typeof fetch;
  assert.deepEqual(await verifyTurnstileToken(input, networkFailure), { ok: false, reason: "unavailable" });
});

test("a slow Siteverify answer times out as unavailable", async () => {
  const hanging = ((_url: string, init: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    })) as unknown as typeof fetch;
  const started = Date.now();
  assert.deepEqual(await verifyTurnstileToken(input, hanging, 50), { ok: false, reason: "unavailable" });
  assert.ok(Date.now() - started < 2_000);
});
