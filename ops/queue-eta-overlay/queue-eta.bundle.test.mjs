// Bundle-level check of the 0h53s overlay. Run: node queue-eta.bundle.test.mjs <overlaid qa.mjs>
// qa.mjs = overlaid index.mjs + "export {createApi, createDynamoQueueStore, createQueueEstimator};"
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const m = await import(pathToFileURL(process.argv[2]).href);
const rows = [];
const doc = { sent: [], async send(cmd) {
  const n = cmd.constructor.name.replace(/[0-9]+$/, ""), i = cmd.input; this.sent.push({ n, i });
  if (n === "ScanCommand") return { Items: rows.map((r) => ({ ...r })) };
  if (n === "GetCommand") return { Item: rows.find((r) => r.id === i.Key.id) };
  if (n === "UpdateCommand") { const r = rows.find((x) => x.id === i.Key.id); if (i.UpdateExpression.includes(":done")) Object.assign(r, { state: "done", doneAt: i.ExpressionAttributeValues[":at"] }); else Object.assign(r, { state: "leased", leaseId: i.ExpressionAttributeValues[":lid"], leaseExpiresAt: i.ExpressionAttributeValues[":exp"], leasedAt: i.ExpressionAttributeValues[":now"] }); return { Attributes: { ...r } }; }
  return {};
} };
const q = m.createDynamoQueueStore({ table: "t", doc });
const now = Date.now();
rows.push({ id: "a", state: "queued", priority: 2, enqueuedAt: new Date(now - 20_000).toISOString(), leaseExpiresAt: 0 },
          { id: "b", state: "queued", priority: 1, enqueuedAt: new Date(now - 30_000).toISOString(), leaseExpiresAt: 0 },
          { id: "bf", state: "queued", priority: 0, enqueuedAt: new Date(now - 90_000).toISOString(), leaseExpiresAt: 0 });
const est = m.createQueueEstimator({ list: () => q.listSummary(), get: (id) => q.get(id) });
const pipeline = { async jobStatus(id) { const item = await q.get(id); return item && { jobId: id, state: item.state, attempts: 0, error: null, chartKey: null, record: null, item }; } };
const api = m.createApi({ pipeline, queueEstimate: est, resolveIdentity: async () => null });
const poll = async (id) => (await api.handle({ method: "GET", path: `/v1/requests/${id}`, headers: {}, query: {} })).body;
const pb = await poll("b");
assert.equal(pb.queuePosition, 2, "priority 2 is ahead of older priority 1");
assert.ok(pb.etaSecondsMax >= pb.etaSecondsMin && pb.etaSecondsMin > 0);
assert.equal((await poll("a")).queuePosition, 1);
assert.equal((await poll("bf")).queuePosition, null, "backfill has no position");
assert.equal(doc.sent.filter((s) => s.n === "ScanCommand").length, 1, "one summary scan for many polls");
const scan = doc.sent.find((s) => s.n === "ScanCommand").i;
assert.ok(scan.ProjectionExpression.includes("leasedAt") && scan.ProjectionExpression.includes("#p") && !scan.ConsistentRead);
const c = await q.claim({ leaseMs: 60_000, now });
assert.equal(c.id, "a"); assert.equal(rows[0].leasedAt, now);
const run = await poll("a"); assert.ok(run.etaSecondsMax > 290 && run.etaOverdue === false, "running job uses the 88-300 s range");
rows[0].leasedAt = now - 301_000; const late = await poll("a"); assert.ok(late.etaOverdue === true && late.etaSeconds === null, "past the high time is overdue");
delete rows[0].leasedAt; const noStart = await poll("a"); assert.ok(noStart.etaOverdue === false && noStart.etaSeconds === null, "no recorded start shows no time");
await q.complete("a", c.leaseId); assert.equal(typeof rows[0].doneAt, "number");
const done = await poll("a"); assert.equal(done.state, "done"); assert.equal("queuePosition" in done, false);
let scans = 0;
const slow = m.createQueueEstimator({ list: () => { scans++; return new Promise(() => {}); } });
const item = { id: "p", state: "queued", priority: 1, provider: "beatsaver", enqueuedAt: new Date().toISOString() };
const postApi = m.createApi({ pipeline: { submit: async () => ({ state: "queued", jobId: "p", chartKey: "k", item }) }, queueEstimate: slow, resolveIdentity: async () => null });
const t0 = Date.now(), post = await postApi.handle({ method: "POST", path: "/v1/requests", headers: {}, query: {}, body: { provider: "beatsaver", mapId: "1000c" } });
assert.equal(post.status, 202); assert.ok(Date.now() - t0 < 500, "POST never waits for the scan"); assert.equal(scans, 0); assert.equal(post.body.queuePosition, null);
const text = await (await import("node:fs/promises")).readFile(process.argv[2], "utf8");
assert.equal(text.includes("onQueued: launcher"), false, "no request launches EC2");
assert.match(text, /event\.job === "queue-recheck"[^\n]*\n\s*return launcher \? launcher\.ensureWorker\(\)/);
let lease, runs = 0, describeFails = 1;
const refuse = () => Object.assign(new Error("denied"), { name: "ConditionalCheckFailedException" });
const metaDoc = { async send(c) { const v = c.input.ExpressionAttributeValues;
  if (c.constructor.name.startsWith("Put")) { if (lease && lease.expiresAt > v[":now"]) throw refuse(); lease = c.input.Item; }
  else { if (lease?.owner !== v[":owner"]) throw refuse(); lease = undefined; } return {}; } };
const ec2 = { async send(c) { const n = c.constructor.name;
  if (n.startsWith("DescribeInstances")) { if (describeFails-- > 0) throw new Error("throttled"); return { Reservations: [] }; }
  if (n.startsWith("DescribeSubnets")) return { Subnets: [{ SubnetId: "s" }] };
  runs++; return { Instances: [{ InstanceId: "i" }] }; } };
const recheck = (at) => m.createWorkerLauncher({ launchTemplate: "t", launchLease: m.createDynamoLaunchLease({ table: "meta", doc: metaDoc }), ec2, countQueued: async () => 1, log() {}, now: () => at }).ensureWorker();
await recheck(0); assert.equal(runs, 0, "failed before launch");
await Promise.all([recheck(60_000), recheck(60_000)]); assert.equal(runs, 1, "next recheck retries; overlap launches one");
await recheck(120_000); assert.equal(runs, 1);
console.log("bundle queue-eta: 21 checks passed");
