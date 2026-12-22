// Bundle check of the part 3 API overlay. Run: DDB_ENDPOINT=… node bundle.test.mjs <qa.mjs> <service checkout>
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
const nm = (p) => import(pathToFileURL(join(process.argv[3], "../aerobeat-vendor-aws/node_modules/@aws-sdk", p, "dist-cjs/index.js")).href);
const { DynamoDBClient, CreateTableCommand } = await nm("client-dynamodb"), { DynamoDBDocumentClient, UpdateCommand } = await nm("lib-dynamodb");
const db = new DynamoDBClient({ endpoint: process.env.DDB_ENDPOINT, region: "us-east-1", credentials: { accessKeyId: "t", secretAccessKey: "t" } });
const doc = DynamoDBDocumentClient.from(db, { marshallOptions: { removeUndefinedValues: true } });
const table = `q-${randomUUID()}`;
await db.send(new CreateTableCommand({ TableName: table, BillingMode: "PAY_PER_REQUEST", KeySchema: [{ AttributeName: "id", KeyType: "HASH" }],
  AttributeDefinitions: [{ AttributeName: "id", AttributeType: "S" }, { AttributeName: "intermediateKey", AttributeType: "S" }],
  GlobalSecondaryIndexes: [{ IndexName: "byKey", KeySchema: [{ AttributeName: "intermediateKey", KeyType: "HASH" }], Projection: { ProjectionType: "KEYS_ONLY" } }] }));
const root = await mkdtemp(join(tmpdir(), "fc-bundle-"));
const queue = m.createDynamoQueueStore({ table, doc }), settings = createLocalSettingsStore({ root: join(root, "s") });
const RECIPE = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [4], seed: 42 };
const provider = { resolve: async (ref) => ({ ref, title: "T", artist: "A", archiveDigest: "b".repeat(64) }), audio: async () => { throw new Error("x"); } };
const pipeline = m.createPipeline({ queue, settings, blobs: createLocalBlobStore({ root: join(root, "b") }), catalog: createLocalCatalogStore({ root: join(root, "c") }),
  compute: {}, providers: { beatsaver: provider }, gate: createPermissiveGate(), workDir: join(root, "w"), converter: { converterVersion: "1.0.0", profileHash: "p" } });
const api = m.createApi({ pipeline, settings, options: { inline: false }, resolveIdentity: async () => null });
const press = () => api.handle({ method: "POST", path: "/v1/requests", headers: {}, body: { provider: "beatsaver", mapId: "a1", recipe: RECIPE } });
const poll = async (id) => (await api.handle({ method: "GET", path: `/v1/requests/${id}`, headers: {}, query: {} })).body;
// Simulate what a worker stores, then read it through the bundle's API.
const workerFails = async (id, extra) => doc.send(new UpdateCommand({ TableName: table, Key: { id }, UpdateExpression: `SET #s = :f, lastError = :e, leaseId = :n, leaseExpiresAt = :z${extra ? ", lastErrorCode = :c, reclaims = :r" : ""}`,
  ExpressionAttributeNames: { "#s": "state" }, ExpressionAttributeValues: { ":f": "failed", ":e": "msg", ":n": null, ":z": 0, ...(extra ? { ":c": extra, ":r": 2 } : {}) } }));
let n = 0; const ok = (s) => { n += 1; console.log(`ok ${n} ${s}`); };
const { jobId } = (await press()).body;
let s = await poll(jobId); assert.equal("code" in s, false); assert.equal("retryable" in s, false); ok("queued job has no code fields");
await workerFails(jobId, null); s = await poll(jobId); assert.deepEqual([s.state, s.error, s.code, s.retryable], ["failed", "msg", null, null]); ok("old/unknown failure: code null, retryable null");
await press(); await workerFails(jobId, "audio_unavailable"); s = await poll(jobId); assert.deepEqual([s.code, s.retryable], ["audio_unavailable", false]); ok("bad song: retryable false");
await press(); let row = await queue.get(jobId); assert.equal(row.lastErrorCode, undefined); assert.equal(row.reclaims, undefined); ok("restart clears code and reclaims");
await workerFails(jobId, "worker_lost"); s = await poll(jobId); assert.deepEqual([s.code, s.retryable], ["worker_lost", true]); ok("worker_lost: retryable true");
await press(); await workerFails(jobId, null); // third restart used
const r = await press(); assert.equal(r.status, 429); assert.equal(r.body.code, "restart_limited"); ok("restart limit still enforced on top");
console.log(`${n} passing`);
