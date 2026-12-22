// @ts-check
// API surface tests.
//
// These exercise the HTTP handler directly, with the pipeline faked, so the whole
// error taxonomy is exercised in milliseconds. Every documented status code is
// asserted here: the client branches on these, and a silent change is a breaking
// change.

import assert from "node:assert/strict";
import { writeFakePackage } from "./helpers/fake-package.js";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createPermissiveGate } from "../src/pipeline/gate.js";
import { createQueueEstimator } from "../src/domain/queue-estimate.js";

const RECIPE = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [4], seed: 42 };

/**
 * @param {{claims?: {subject: string, tier: string, verified: boolean} | null, used?: number, estimate?: boolean}} [options]
 */
async function harness(options = {}) {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-api-"));
  /** @type {{count: number}} */
  const runs = { count: 0 };

  const provider = {
    async resolve(ref) {
      return {
        ref,
        title: "Fake",
        artist: "Fake",
        bpm: 120,
        durationSeconds: 100,
        difficulties: ["Expert"],
        archiveDigest: "b".repeat(64),
      };
    },
    async audio(ref) {
      const dir = join(root, "audio");
      await mkdir(dir, { recursive: true });
      const stage = join(dir, "stage");
      await mkdir(stage, { recursive: true });
      await writeFile(join(stage, "Info.dat"), JSON.stringify({ _songFilename: "song.egg" }));
      await writeFile(join(stage, "song.egg"), "audio");
      const zip = join(dir, `${ref.mapId}.zip`);
      const { execFile } = await import("node:child_process");
      const { promisify } = await import("node:util");
      await promisify(execFile)("zip", ["-qr", zip, "Info.dat", "song.egg"], { cwd: stage });
      return { path: zip, sha256: "c".repeat(64), async dispose() {} };
    },
  };

  const compute = {
    async run() {
      runs.count += 1;
      await mkdir(join(root, "out"), { recursive: true });
      const pkg = await writeFakePackage(join(root, "out"), `pkg-${runs.count}`);
      return { packagePath: pkg, elapsedMs: 5, bsgenVersion: "1.5.3" };
    },
    async capacity() {
      return { available: true, devices: 1 };
    },
    async weightsHash() {
      return "a".repeat(64);
    },
  };

  const queue = createLocalQueueStore({ root: join(root, "queue") });
  const pipeline = createPipeline({
    blobs: createLocalBlobStore({ root: join(root, "blobs") }),
    catalog: createLocalCatalogStore({ root: join(root, "catalog") }),
    queue,
    compute,
    providers: { beatsaver: provider },
    gate: createPermissiveGate(),
    workDir: join(root, "work"),
    converter: { converterVersion: "1.0.0", profileHash: "p" },
  });

  const api = createApi({
    pipeline,
    resolveIdentity: async () => options.claims ?? null,
    usedToday: async () => options.used ?? 0,
    ...(options.estimate ? { queueEstimate: createQueueEstimator({ list: () => queue.list(), get: (id) => queue.get(id) }) } : {}),
  });

  return { api, pipeline, runs, root, queue };
}

suite("api: cached reads");

test("a cache miss returns 404 with cache:miss and no error code", async () => {
  const { api } = await harness();
  const res = await api.handle({ method: "GET", path: "/v1/maps/beatsaver/5aa2", query: { stars: "4", bsgenVersion: "1.5.3", weightsHash: "a".repeat(64) } });
  assert.equal(res.status, 404);
  assert.equal(/** @type {any} */ (res.body).cache, "miss");
});

test("a cache hit returns metadata, not the package", async () => {
  const { api } = await harness();
  const auth = { authorization: "Bearer t", "content-type": "application/json" };
  const created = await api.handle({
    method: "POST",
    path: "/v1/requests",
    headers: auth,
    body: { provider: "beatsaver", mapId: "5aa2", recipe: RECIPE },
  });
  assert.equal(created.status, 202, "public cold generation queues without a principal");

  const withPrincipal = await harness({ claims: { subject: "u1", tier: "free", verified: true } });
  const ok = await withPrincipal.api.handle({
    method: "POST",
    path: "/v1/requests",
    headers: auth,
    body: { provider: "beatsaver", mapId: "5aa2", recipe: RECIPE },
  });
  assert.equal(ok.status, 202);
  assert.equal((await withPrincipal.pipeline.processNext())?.ok, true);

  const hit = await withPrincipal.api.handle({
    method: "GET",
    path: "/v1/maps/beatsaver/5aa2",
    query: { stars: "4", bsgenVersion: "1.5.3", weightsHash: "a".repeat(64) },
  });
  assert.equal(hit.status, 200);
  assert.equal(/** @type {any} */ (hit.body).cache, "hit");
  assert.ok(/** @type {any} */ (hit.body).packageSha256);
});

suite("api: authorization and quota");

test("anonymous public cold generation queues without identity", async () => {
  const { api } = await harness();
  const res = await api.handle({ method: "POST", path: "/v1/requests", body: { mapId: "5aa2", recipe: RECIPE } });
  assert.equal(res.status, 202);
  assert.equal(res.body.counted, false);
});

test("exhausted legacy cold quota does not cap public ordinary Flow", async () => {
  const { api } = await harness({ claims: { subject: "u", tier: "free", verified: true }, used: 99 });
  const res = await api.handle({ method: "POST", path: "/v1/requests", body: { mapId: "5aa2", recipe: RECIPE } });
  assert.equal(res.status, 202);
  assert.equal(res.body.counted, false);
});

test("a malformed body is 400 with invalid_request", async () => {
  const { api } = await harness({ claims: { subject: "u", tier: "paid", verified: true } });
  const res = await api.handle({ method: "POST", path: "/v1/requests", body: null });
  assert.equal(res.status, 400);
  assert.equal(/** @type {any} */ (res.body).code, "invalid_request");
});

test("a missing mapId is 400", async () => {
  const { api } = await harness({ claims: { subject: "u", tier: "paid", verified: true } });
  const res = await api.handle({ method: "POST", path: "/v1/requests", body: { provider: "beatsaver" } });
  assert.equal(res.status, 400);
  assert.equal(/** @type {any} */ (res.body).code, "invalid_request");
});

test("an unknown route is a 400 invalid_request and does not leak internals", async () => {
  // 400 rather than 404 because the taxonomy has no not_found code, and inventing one
  // for an unmatched route would give clients a code with no other meaning. The
  // important property is that the shape matches every other error.
  const { api } = await harness();
  const res = await api.handle({ method: "DELETE", path: "/v1/nope" });
  assert.equal(res.status, 400);
  assert.equal(/** @type {any} */ (res.body).code, "invalid_request");
  assert.equal(/** @type {any} */ (res.body).retryable, false);
});

suite("api: package delivery");

test("the package endpoint returns bytes with a digest header", async () => {
  const { api, pipeline } = await harness({ claims: { subject: "u", tier: "paid", verified: true } });
  await api.handle({ method: "POST", path: "/v1/requests", body: { mapId: "5aa2", recipe: RECIPE } });
  assert.equal((await pipeline.processNext())?.ok, true);
  const res = await api.handle({
    method: "GET",
    path: "/v1/maps/beatsaver/5aa2/package",
    query: { stars: "4", bsgenVersion: "1.5.3", weightsHash: "a".repeat(64) },
  });
  assert.equal(res.status, 200);
  assert.ok(res.body instanceof Uint8Array);
  assert.match(/** @type {any} */ (res.headers)["x-aerobeat-sha256"], /^[0-9a-f]{64}$/);
});

test("fetching a package that is not cached is a clear error, not an empty body", async () => {
  const { api } = await harness();
  const res = await api.handle({
    method: "GET",
    path: "/v1/maps/beatsaver/nothere/package",
    query: { stars: "4", bsgenVersion: "1.5.3", weightsHash: "a".repeat(64) },
  });
  assert.equal(res.status, 404);
  assert.equal(/** @type {any} */ (res.body).code, "provider_not_found");
});

suite("api: every error carries the published shape");

test("all error responses have code, message and retryable", async () => {
  const { api } = await harness();
  const cases = [
    { method: "POST", path: "/v1/requests", body: { mapId: "x" } },
    { method: "GET", path: "/v1/maps/beatsaver/nothere/package" },
    { method: "PATCH", path: "/v1/whatever" },
  ];
  for (const c of cases) {
    const res = await api.handle(/** @type {any} */ (c));
    const body = /** @type {any} */ (res.body);
    assert.equal(typeof body.code, "string", `code missing for ${c.method} ${c.path}`);
    assert.equal(typeof body.message, "string");
    assert.equal(typeof body.retryable, "boolean");
    assert.ok(res.status >= 400);
  }
});
suite("api: queue position and ETA (0h53s)");

test("the first 202 never waits for an estimate; polls carry position and ETA; done drops them", async () => {
  const { api, queue } = await harness({ estimate: true });
  const auth = { authorization: "Bearer t", "content-type": "application/json" };
  const post = (/** @type {string} */ mapId) => api.handle({ method: "POST", path: "/v1/requests", headers: auth, body: { provider: "beatsaver", mapId, recipe: RECIPE } });
  const first = await post("aaa1");
  const second = await post("bbb2");
  assert.equal(second.status, 202);
  const accepted = /** @type {any} */ (second.body);
  assert.equal(accepted.queuePosition, null, "no snapshot yet: the POST answers without scanning");
  assert.equal(accepted.etaSeconds, null);
  const body = /** @type {any} */ ((await api.handle({ method: "GET", path: `/v1/requests/${accepted.jobId}`, headers: auth })).body);
  assert.equal(body.queuePosition, 2, "second request waits behind the first");
  assert.ok(body.etaSecondsMin > 0 && body.etaSecondsMax >= body.etaSecondsMin, "a range is returned");
  assert.equal(body.etaSeconds, Math.round((body.etaSecondsMin + body.etaSecondsMax) / 2));
  const joined = /** @type {any} */ ((await post("bbb2")).body);
  assert.equal(joined.jobId, accepted.jobId);
  assert.equal(joined.queuePosition, 2, "joining a queued job reports that job's place");
  const poll = /** @type {any} */ ((await api.handle({ method: "GET", path: `/v1/requests/${accepted.jobId}`, headers: auth })).body);
  assert.equal(poll.state, "queued");
  assert.equal(poll.queuePosition, 2);
  // Finish both jobs through the real queue fence (generation is covered elsewhere).
  for (let i = 0; i < 2; i++) { const c = await queue.claim({ leaseMs: 60_000 }); assert.ok(c); await queue.complete(c.id, /** @type {string} */ (c.leaseId)); }
  const doneItem = await queue.get(accepted.jobId);
  assert.equal(typeof doneItem?.leasedAt, "number", "claim records leasedAt");
  assert.equal(typeof doneItem?.doneAt, "number", "complete records doneAt");
  const done = /** @type {any} */ ((await api.handle({ method: "GET", path: `/v1/requests/${accepted.jobId}`, headers: auth })).body);
  assert.equal(done.state, "done");
  for (const k of ["queuePosition", "etaSeconds", "etaSecondsMin", "etaSecondsMax", "etaOverdue"]) assert.equal(k in done, false, `${k} absent when done`);
  assert.equal(/** @type {any} */ (first.body).queuePosition, null);
});

test("without a configured estimator the response shape is unchanged", async () => {
  const { api } = await harness();
  const res = await api.handle({ method: "POST", path: "/v1/requests", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: { provider: "beatsaver", mapId: "ccc3", recipe: RECIPE } });
  assert.equal(res.status, 202);
  assert.equal("queuePosition" in /** @type {any} */ (res.body), false);
});
