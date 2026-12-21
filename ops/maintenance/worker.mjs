// A separate scheduler. No HTTP handler, D1 binding, email credentials or file permissions.
// The default is a read-only health check. Opt in with a separate activation switch.
const origin = "https://ma-watch-research.aneirin12.chatgpt.site";
export async function run(env, request = fetch) {
  const active = env.RUN_MAINTENANCE === "true";
  if (active && !env.MAINTENANCE_TOKEN?.trim()) throw new Error("Missing maintenance credential");
  const headers = { accept: "application/json", "cache-control": "no-store" };
  if (active) {
    headers.authorization = "Bearer " + env.MAINTENANCE_TOKEN;
    headers["content-type"] = "application/json";
  }
  const res = await request(origin + (active ? "/api/maintenance" : "/api/health"), {
    // Workers at this compatibility date support manual redirects. Never
    // forward a credential to another URL. The status check rejects all 3xx.
    method: active ? "POST" : "GET", headers, redirect: "manual",
    ...(active ? { body: "{}" } : {}),
    signal: AbortSignal.timeout(active ? 225000 : 15000),
  });
  if (res.status !== 200) throw new Error("Site responded HTTP " + res.status);
  if (!res.headers.get("content-type")?.includes("application/json")) throw new Error("Expected JSON");
  const data = await res.json().catch(() => null);
  if (!active) {
    if (data?.status !== "ready" || data.checks?.database !== "ok" || data.checks?.privateStorage !== "ok")
      throw new Error("Site health check failed");
    return { mode: "health-only" };
  }
  if (data?.ok !== true || !data.summary) throw new Error("Missing maintenance result");
  const output = { mode: "maintenance" };
  for (const field of ["processed", "succeeded", "failed", "skipped", "awaitingConfiguration"]) {
    const count = data.summary[field];
    if (!Number.isSafeInteger(count) || count < 0) throw new Error("Unexpected maintenance counts");
    output[field] = count;
  }
  // Optional so this scheduler also accepts a site build from before the field existed.
  if (data.summary.deferred !== undefined) {
    if (!Number.isSafeInteger(data.summary.deferred) || data.summary.deferred < 0) throw new Error("Unexpected maintenance counts");
    output.deferred = data.summary.deferred;
  }
  return output;
}
const worker = {
  async scheduled(event, env) {
    // A lost response can follow a committed D1 change. Leave retries to the site's job queue.
    event.noRetry();
    const result = await run(env);
    console.log(JSON.stringify({ scheduledTime: event.scheduledTime, ...result }));
    if (result.failed) throw new Error("Maintenance completed with job failures");
    if (result.awaitingConfiguration) console.warn("Jobs need provider configuration");
    if (result.deferred) console.warn("Emails postponed by a provider rate limit or quota");
  }
};
export default worker;
