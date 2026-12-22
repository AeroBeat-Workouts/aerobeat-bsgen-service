// Bundle check of the restart limit overlay (l18vb part 1) through the bundle's own API, pipeline and Dynamo queue.
// Run: DDB_ENDPOINT=… node bundle.test.mjs <qa.mjs> <service checkout>
// qa.mjs = overlaid index.mjs with createApi, createPipeline, createDynamoQueueStore exported.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const m = await import(pathToFileURL(process.argv[2]).href);
const S = (p) => import(pathToFileURL(join(process.argv[3], "src", p)).href);
const { createLocalBlobStore } = await S("local/blob-store.js"), { createLocalCatalogStore } = await S("local/catalog-store.js");
const { createLocalSettingsStore } = await S("local/settings-picks.js"), { createPermissiveGate } = await S("pipeline/gate.js");
const { DynamoDBClient, CreateTableCommand } = await import(pathToFileURL(join(process.argv[3], "../aerobeat-vendor-aws/node_modules/@aws-sdk/client-dynamodb/dist-cjs/index.js")).href);
const { DynamoDBDocumentClient } = await import(pathToFileURL(join(process.argv[3], "../aerobeat-vendor-aws/node_modules/@aws-sdk/lib-dynamodb/dist-cjs/index.js")).href);
const db = new DynamoDBClient({ endpoint: process.env.DDB_ENDPOINT, region: "us-east-1", credentials: { accessKeyId: "t", secretAccessKey: "t" } });
const doc = DynamoDBDocumentClient.from(db, { marshallOptions: { removeUndefinedValues: true } });
const table = `q-${randomUUID()}`;
await db.send(new CreateTableCommand({ TableName: table, BillingMode: "PAY_PER_REQUEST", KeySchema: [{ AttributeName: "id", KeyType: "HASH" }],
  AttributeDefinitions: [{ AttributeName: "id", AttributeType: "S" }, { AttributeName: "intermediateKey", AttributeType: "S" }],
  GlobalSecondaryIndexes: [{ IndexName: "byKey", KeySchema: [{ AttributeName: "intermediateKey", KeyType: "HASH" }], Projection: { ProjectionType: "KEYS_ONLY" } }] }));
const root = await mkdtemp(join(tmpdir(), "rl-bundle-"));
const queue = m.createDynamoQueueStore({ table, doc }), settings = createLocalSettingsStore({ root: join(root, "s") });
const RECIPE = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [4], seed: 42 };
const provider = { resolve: async (ref) => ({ ref, title: "T", artist: "A", archiveDigest: "b".repeat(64) }), audio: async () => { throw new Error("broken audio"); } };
const pipeline = m.createPipeline({ queue, settings, blobs: createLocalBlobStore({ root: join(root, "b") }), catalog: createLocalCatalogStore({ root: join(root, "c") }),
  compute: {}, providers: { beatsaver: provider }, gate: createPermissiveGate(), workDir: join(root, "w"), converter: { converterVersion: "1.0.0", profileHash: "p" } });
const api = m.createApi({ pipeline, settings, options: { inline: false }, resolveIdentity: async (t) => (t ? { subject: t, tier: t, verified: true } : null) });
const call = (method, path, body, who) => api.handle({ method, path, body, query: {}, headers: who ? { authorization: `Bearer ${who}` } : {} });
const press = (who) => call("POST", "/v1/requests", { provider: "beatsaver", mapId: "a1", recipe: RECIPE }, who);
const fail = async () => assert.equal((await pipeline.processNext()).ok, false);
let n = 0; const ok = (s) => { n += 1; console.log(`ok ${n} ${s}`); };

const first = await press("paid"); assert.equal(first.status, 202, JSON.stringify(first.body)); await fail();
ok("cold request queued and failed");
const busy = await Promise.all(Array.from({ length: 12 }, () => press("paid")));
assert.ok(busy.every((r) => r.status === 202 && r.body.jobId === first.body.jobId)); assert.equal((await queue.get(first.body.jobId)).restarts.length, 1);
ok("12 simultaneous presses: one restart, all on the same job");
await fail(); await press(); await fail(); await press("free"); await fail();
const r = await press("paid");
assert.equal(r.status, 429); assert.equal(r.body.code, "restart_limited"); assert.equal(r.body.retryable, true); assert.equal(r.body.details.jobId, first.body.jobId);
assert.ok(Date.parse(r.body.details.retryAt) > Date.now() + 23.9 * 3600_000); assert.ok(r.body.details.retryAfterSeconds > 86_000);
const status = await call("GET", `/v1/requests/${first.body.jobId}`); assert.equal(status.status, 200); assert.equal(status.body.state, "failed");
ok("fourth restart is 429 restart_limited with jobId and retryAt; job stays failed");
await settings.set({ "conversion.restartsPerDay": 5 }); assert.equal((await press()).status, 202); await fail();
ok("raising the setting takes effect on the next press");
await settings.set({ "conversion.restartsPerDay": 0 }); const off = await press(); assert.equal(off.status, 429); assert.equal("retryAt" in off.body.details, false);
assert.equal((await call("POST", `/v1/admin/requests/${first.body.jobId}/reset-restarts`, { reason: "x" }, "paid")).status, 403);
assert.equal((await call("POST", `/v1/admin/requests/${first.body.jobId}/reset-restarts`, {}, "admin")).status, 400);
await settings.set({ "conversion.restartsPerDay": 3 });
const reset = await call("POST", `/v1/admin/requests/${first.body.jobId}/reset-restarts`, { reason: "outage" }, "admin");
assert.deepEqual([reset.status, reset.body], [200, { jobId: first.body.jobId, state: "failed" }]); assert.equal(await pipeline.processNext(), null);
assert.equal((await press()).status, 202);
ok("limit 0 has no retry time; admin reset needs admin and a reason, does not start the job, then presses work");
console.log(`${n} passing`);
