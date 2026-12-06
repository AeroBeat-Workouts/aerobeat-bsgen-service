// @ts-check
// Queued path, worker, job status, and usage accounting through the real API.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFakePackage, fakeOriginalAnalysis } from "./helpers/fake-package.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalUsageStore } from "../src/local/usage-store.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createPermissiveGate } from "../src/pipeline/gate.js";
import { createApi } from "../src/api/handler.js";

const run = promisify(execFile);
const RECIPE = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [4], seed: 42 };

async function harness({ failCompute = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-worker-"));
  const runs = { count: 0 };
  const audioFor = async (/** @type {any} */ ref) => {
    const dir = join(root, "audio", ref.mapId); await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "Info.dat"), JSON.stringify({ _songFilename: "song.egg" })); await writeFile(join(dir, "song.egg"), "a");
    const zip = join(root, "audio", `${ref.mapId}.zip`); await run("zip", ["-qr", zip, "Info.dat", "song.egg"], { cwd: dir });
    return { path: zip, sha256: "c", async dispose() {} };
  };
  const provider = { async resolve(ref) { return { ref, title: "T", artist: "A", bpm: 120, durationSeconds: 60, difficulties: [], archiveDigest: `d-${ref.mapId}`.padEnd(64, "0") }; }, audio: audioFor };
  const youtube = { async resolve(ref) { return { ref, title: "Y", artist: "A", bpm: null, durationSeconds: 60, difficulties: [], archiveDigest: `y-${ref.mapId}`.padEnd(64, "0") }; },
    async audio(ref) { const h = await audioFor(ref); return h; } };
  const pipeline = createPipeline({
    blobs: createLocalBlobStore({ root: join(root, "b") }), catalog: createLocalCatalogStore({ root: join(root, "c") }), queue: createLocalQueueStore({ root: join(root, "q") }),
    compute: { async analyzeAudio() { return fakeOriginalAnalysis(); }, async run() { runs.count += 1; if (failCompute) throw Object.assign(new Error("gpu fell over"), { code: "generation_failed" }); return { packagePath: await writeFakePackage(join(root, "out"), `p${runs.count}`), elapsedMs: 1, bsgenVersion: "1.5.3" }; },
      async capacity() { return { available: true, devices: 1 }; }, async weightsHash() { return "a".repeat(64); } },
    providers: { beatsaver: provider, youtube }, gate: createPermissiveGate(), workDir: join(root, "w"), converter: { converterVersion: "1.0.0", profileHash: "p" },
  });
  const usage = createLocalUsageStore({ root: join(root, "u") });
  const api = createApi({ pipeline, usage, resolveIdentity: async (t) => (t ? { subject: `u-${t.split(":")[1] ?? t}`, tier: t.split(":")[0], verified: true } : null) });
  const post = (/** @type {string} */ who, /** @type {string} */ mapId, provider = "beatsaver") =>
    api.handle({ method: "POST", path: "/v1/requests", headers: { authorization: `Bearer ${who}` }, body: { provider, mapId, recipe: RECIPE } });
  return { api, pipeline, usage, runs, post };
}

suite("queued generation");

test("a cold request returns 202 and a job; the worker finishes it; status reports done", async () => {
  const { api, pipeline, runs, post } = await harness();
  const res = await post("free:a", "m1");
  assert.equal(res.status, 202);
  const jobId = /** @type {any} */ (res.body).jobId;
  assert.equal(runs.count, 0, "nothing runs inside the request");
  assert.equal(/** @type {any} */ ((await api.handle({ method: "GET", path: `/v1/requests/${jobId}` })).body).state, "queued");
  const out = await pipeline.processNext({ leaseMs: 60_000 });
  assert.equal(out?.ok, true);
  const status = /** @type {any} */ ((await api.handle({ method: "GET", path: `/v1/requests/${jobId}` })).body);
  assert.equal(status.state, "done");
  assert.ok(status.chartKey);
  const again = await post("free:a", "m1");
  assert.equal(again.status, 200, "once done, the same request is a cache hit");
  assert.equal(await pipeline.processNext(), null, "queue is empty");
});

test("a failed job reports failed with the error; a new request re-queues it", async () => {
  const { api, pipeline, post } = await harness({ failCompute: true });
  const jobId = /** @type {any} */ ((await post("paid:a", "m1")).body).jobId;
  const out = await pipeline.processNext({ leaseMs: 60_000 });
  assert.equal(out?.ok, false);
  const status = /** @type {any} */ ((await api.handle({ method: "GET", path: `/v1/requests/${jobId}` })).body);
  assert.equal(status.state, "failed");
  assert.match(status.error, /gpu fell over/);
  assert.equal(/** @type {any} */ ((await post("paid:a", "m1")).body).state, "queued");
});

test("an unknown job id is a 404", async () => {
  const { api } = await harness();
  assert.equal((await api.handle({ method: "GET", path: "/v1/requests/nope" })).status, 404);
});

suite("usage accounting");

test("the free daily quota is enforced across requests", async () => {
  const { post } = await harness();
  for (const m of ["m1", "m2", "m3"]) assert.equal((await post("free:a", m)).status, 202);
  const fourth = await post("free:a", "m4");
  assert.equal(fourth.status, 429);
  assert.equal(/** @type {any} */ (fourth.body).code, "quota_exhausted");
  assert.equal((await post("free:b", "m4")).status, 202, "another athlete has their own quota");
});

test("joining work someone else queued is free", async () => {
  const { post, usage } = await harness();
  await post("free:a", "m1");
  await post("free:b", "m1");
  assert.equal((await usage.read("u-a")).coldToday, 1);
  assert.equal((await usage.read("u-b")).coldToday, 0, "the second athlete joined queued work");
});

test("YouTube is paid-only and capped per athlete per hour", async () => {
  const { post } = await harness();
  const free = await post("free:a", "dQw4w9WgXcQ", "youtube");
  assert.equal(free.status, 403);
  assert.equal(/** @type {any} */ (free.body).code, "forbidden_tier");
  for (let i = 0; i < 10; i += 1) assert.equal((await post("paid:a", `vid${String(i).padStart(8, "0")}`, "youtube")).status, 202);
  const eleventh = await post("paid:a", "vidXXXXXXXX", "youtube");
  assert.equal(eleventh.status, 429);
  assert.equal(/** @type {any} */ (eleventh.body).code, "rate_limited");
});

test("usage resets on a new UTC day", async () => {
  let t = Date.parse("2026-11-29T23:59:00Z");
  const u = createLocalUsageStore({ root: await mkdtemp(join(tmpdir(), "usage-")), now: () => t });
  await u.charge("x", { cold: 3, youtube: 0 });
  assert.equal((await u.read("x")).coldToday, 3);
  t = Date.parse("2026-11-30T00:01:00Z");
  assert.equal((await u.read("x")).coldToday, 0);
});
