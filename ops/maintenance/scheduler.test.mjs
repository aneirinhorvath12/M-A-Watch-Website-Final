import test from "node:test";
import assert from "node:assert/strict";
import worker, {run} from "./worker.mjs";
const config={RUN_MAINTENANCE:"true",MAINTENANCE_TOKEN:"test-value"};
const health={status:"ready",checks:{database:"ok",privateStorage:"ok"}};
const summary={processed:2,succeeded:2,skipped:0,failed:0,awaitingConfiguration:2};
test("unarmed schedule checks only the health URL and sends no credentials",async()=>{
  const r=await run({MAINTENANCE_TOKEN:"test-value"},async(url,opts)=>{
    assert.equal(url,"https://ma-watch-research.aneirin12.chatgpt.site/api/health");
    assert.equal(opts.method,"GET");assert.equal(opts.headers.authorization,undefined);
    assert.equal(opts.redirect,"manual");
    return Response.json(health);
  });assert.equal(r.mode,"health-only");
});
test("active schedule sends one authenticated request and keeps counts only",async()=>{
  let calls=0;
  const r=await run(config,async(url,opts)=>{
    calls++;assert.equal(url,"https://ma-watch-research.aneirin12.chatgpt.site/api/maintenance");
    assert.equal(opts.headers.authorization,"Bearer test-value");
    assert.equal(opts.method,"POST");assert.equal(opts.redirect,"manual");
    return Response.json({ok:true,summary:{...summary,privateValue:"ignore"}});
  });assert.equal(calls,1);assert.deepEqual(r,{mode:"maintenance",...summary});
});
test("missing credentials fail before sending",async()=>{
  await assert.rejects(run({RUN_MAINTENANCE:"true"},()=>assert.fail()),/Missing maintenance credential/);
});
test("rejects redirects, failed responses, login HTML and invalid counts",async()=>{
  for (const res of [new Response(null,{status:302}),new Response(null,{status:502}),new Response("login"),Response.json({ok:false}),Response.json({ok:true,summary:{...summary,failed:-1}})]) {
    await assert.rejects(run(config,async()=>res));
  }
});
test("a redirect cannot replay the request or forward the token", async () => {
  for (const env of [{}, config]) {
    let calls = 0;
    await assert.rejects(run(env, async (url, opts) => {
      calls++;
      assert.equal(opts.redirect, "manual");
      return Response.redirect("https://example.invalid/other", 307);
    }), /HTTP 307/);
    assert.equal(calls, 1);
  }
});
test("runs every minute; the site's atomic claims make overlapping runs safe", async () => {
  const { readFile } = await import("node:fs/promises");
  const config = await readFile(new URL("./wrangler.jsonc", import.meta.url), "utf8");
  assert.match(config, /"crons": \["\* \* \* \* \*"\]/);
});
test("reports postponed emails when the site provides the count and tolerates older sites", async () => {
  const r = await run(config, async () => Response.json({ ok: true, summary: { ...summary, deferred: 3 } }));
  assert.equal(r.deferred, 3);
  assert.equal((await run(config, async () => Response.json({ ok: true, summary }))).deferred, undefined);
  await assert.rejects(run(config, async () => Response.json({ ok: true, summary: { ...summary, deferred: -1 } })));
});
test("rejects false health", async()=>assert.rejects(run({},async()=>Response.json({status:"ready"}))));
test("job failures mark the event failed without replaying the HTTP request",async()=>{
  let count=0,blocked=0;const old=globalThis.fetch;
  globalThis.fetch=async()=>{count++;return Response.json({ok:true,summary:{...summary,failed:1}})};
  try {await assert.rejects(worker.scheduled({noRetry(){blocked++}},config),/job failures/)}
  finally {globalThis.fetch=old}
  assert.equal(count,1);assert.equal(blocked,1);
});
