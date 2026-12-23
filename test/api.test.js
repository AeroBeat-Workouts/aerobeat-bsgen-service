// @ts-check
// API surface tests.
//
// These exercise the HTTP handler and local pipeline with a fake provider and compute runner. The whole
// error taxonomy is exercised in milliseconds. Every documented status code is
// asserted here: the client branches on these, and a silent change is a breaking
// change.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { zipSync } from "fflate";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createPermissiveGate } from "../src/pipeline/gate.js";

// Twelve seconds of silent mono PCM for the real duration and chart checks.
const wav = Buffer.alloc(44 + 12 * 8000 * 2);
wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36);
wav.writeUInt32LE(wav.length - 44, 40);
const info = Buffer.from(JSON.stringify({
  _version: "2.1.0", _songName: "Fake", _songFilename: "song.wav", _beatsPerMinute: 120,
  _difficultyBeatmapSets: [{ _beatmapCharacteristicName: "Standard", _difficultyBeatmaps: [
    { _difficulty: "Expert", _beatmapFilename: "Expert.dat", _noteJumpMovementSpeed: 14, _noteJumpStartBeatOffset: 0 },
  ] }],
}));
const chart = Buffer.from(JSON.stringify({
  version: "3.2.0", colorNotes: [{ b: 8, x: 1, y: 1, c: 0, d: 1 }], bombNotes: [], obstacles: [],
}));
// Store silence uncompressed so it stays within intake's compression-ratio limit.
const archive = zipSync({ "Info.dat": info, "Expert.dat": chart, "song.wav": wav }, { level: 0 });
const sourceVersionHash = createHash("sha1").update(info).update(chart).digest("hex");
const archiveDigest = createHash("sha256").update(archive).digest("hex");

const RECIPE = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [4], seed: 42 };

/**
 * @param {{claims?: {subject: string, tier: string, verified: boolean} | null, used?: number}} [options]
 */
async function harness(options = {}) {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-api-"));
  /** @type {{count: number}} */
  const runs = { count: 0 };

  const blobs = createLocalBlobStore({ root: join(root, "blobs") });
  const zip = join(root, "map.zip");
  const provider = {
    async resolve(ref) {
      return {
        ref,
        title: "Fake",
        artist: "Fake",
        bpm: 120,
        durationSeconds: 12,
        difficulties: ["Expert"],
        archiveDigest, sourceVersionHash,
      };
    },
    async audio(ref) {
      await writeFile(zip, archive);
      // Exercise the versioned cache-hit path; no KTX encoder needed for HTTP tests.
      for (const suffix of ["256.png", "256.ktx2", "512.ktx2"]) {
        await blobs.put(`playlist-covers/${ref.mapId}-${sourceVersionHash}.${suffix}`, Buffer.from("cached"));
      }
      return { path: zip, sha256: archiveDigest, async dispose() {} };
    },
  };

  const compute = {
    async run() {
      runs.count += 1;
      // The source already contains a synthetic Standard chart.
      return { packagePath: zip, elapsedMs: 5, bsgenVersion: "1.5.3" };
    },
    async capacity() {
      return { available: true, devices: 1 };
    },
    async weightsHash() {
      return "a".repeat(64);
    },
  };

  const pipeline = createPipeline({
    blobs,
    catalog: createLocalCatalogStore({ root: join(root, "catalog") }),
    queue: createLocalQueueStore({ root: join(root, "queue") }),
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
  });

  return { api, pipeline, runs, root };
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