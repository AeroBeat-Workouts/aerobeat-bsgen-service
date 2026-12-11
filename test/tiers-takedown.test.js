// @ts-check
// Version tiers and takedown, through the real API handler and local stores.

import assert from "node:assert/strict";
import { silentWav } from "./helpers/silent-wav.js";
const { suite, test, expectCode } = process.argv[1]?.endsWith("/tiers-takedown.test.js")
  ? { suite() {}, test: (await import("node:test")).test,
      expectCode: (fn, code) => assert.rejects(async () => fn(), { code }) }
  : await import("../scripts/run-tests.js");
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFakePackage, fakeOriginalAnalysis } from "./helpers/fake-package.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalTakedownStore } from "../src/local/takedown-store.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createPermissiveGate } from "../src/pipeline/gate.js";
import { createApi } from "../src/api/handler.js";
import { resolveVersion } from "../src/domain/versions.js";

const run = promisify(execFile);
const VERSIONS = {
  legacy: { version: "1.4.0", weightsHash: "1".repeat(64) },
  stable: { version: "1.5.3", weightsHash: "a".repeat(64) },
  preview: { version: "1.6.0", weightsHash: "6".repeat(64) },
};

/** @param {{tier?: string}} [options] */
async function harness(options = {}) {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-tiers-"));
  const runs = { count: 0 };
  const provider = {
    async resolve(ref) {
      return { ref, title: "T", artist: "A", bpm: 120, durationSeconds: 60, difficulties: [], archiveDigest: "b".repeat(64),
        sourceVersionHash: "e".repeat(40), sourceDownloadUrl: "https://cdn.test/tiers-fixture.zip", sourceVersionVerifiedAt: "2026-12-10T21:00:00.000Z" };
    },
    async audio(ref) {
      const dir = join(root, "audio", ref.mapId);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "Info.dat"), JSON.stringify({ _songFilename: "song.egg" }));
      await writeFile(join(dir, "song.egg"), silentWav());
      const zip = join(root, "audio", `${ref.mapId}.zip`);
      await run("zip", ["-qr", zip, "Info.dat", "song.egg"], { cwd: dir });
      return { path: zip, entry: "song.egg", sha256: "c".repeat(64), async dispose() {} };
    },
  };
  const blobs = createLocalBlobStore({ root: join(root, "blobs") });
  const takedowns = createLocalTakedownStore({ root: join(root, "takedowns") });
  const pipeline = createPipeline({
    blobs,
    catalog: createLocalCatalogStore({ root: join(root, "catalog") }),
    queue: createLocalQueueStore({ root: join(root, "queue") }),
    compute: {
      async analyzeAudio() { return fakeOriginalAnalysis(); },
      async run() {
        runs.count += 1;
        await mkdir(join(root, "out"), { recursive: true });
        return { packagePath: await writeFakePackage(join(root, "out"), `p${runs.count}`), elapsedMs: 1, bsgenVersion: "x" };
      },
      async capacity() { return { available: true, devices: 1 }; },
      async weightsHash() { return "a".repeat(64); },
    },
    providers: { beatsaver: provider },
    gate: createPermissiveGate(),
    workDir: join(root, "work"),
    converter: { converterVersion: "1.0.0", profileHash: "p" },
    takedowns,
    versions: VERSIONS,
  });
  const api = createApi({
    pipeline,
    resolveIdentity: async (token) => (token ? { subject: `user-${token}`, tier: token, verified: true } : null),
    usedToday: async () => 0,
  });
  /** @param {string} tier @param {string} mapId @param {Record<string, unknown>} recipe */
  const request = async (tier, mapId, recipe = {}) => {
    const req = { method: "POST", path: "/v1/requests", headers: { authorization: `Bearer ${tier}` }, body: { mapId, recipe: { stars: [4], ...recipe } } };
    const result = await api.handle(req);
    if (result.status !== 202) return result;
    assert.equal((await pipeline.processNext())?.ok, true);
    return api.handle(req);
  };
  return { api, pipeline, runs, blobs, takedowns, request };
}

suite("version tiers");

test("tier names and exact versions both resolve; anything else is refused", async () => {
  assert.equal(resolveVersion(VERSIONS, undefined).tier, "stable");
  assert.equal(resolveVersion(VERSIONS, "preview").version, "1.6.0");
  assert.equal(resolveVersion(VERSIONS, "1.4.0").tier, "legacy");
  await expectCode(() => resolveVersion(VERSIONS, "1.2.0"), "version_unavailable", "unserved version");
});

test("no version means stable", async () => {
  const { request, api } = await harness();
  assert.equal((await request("paid", "a1")).status, 200);
  const hit = await api.handle({ method: "GET", path: "/v1/maps/beatsaver/a1", query: { stars: "4" } });
  assert.equal(/** @type {any} */ (hit.body).bsgenVersion, "1.5.3");
});

test("preview generates on request and is cached separately from stable", async () => {
  const { request, runs } = await harness();
  await request("paid", "a1");
  await request("paid", "a1", { version: "preview" });
  assert.equal(runs.count, 2, "stable and preview are different charts");
});

test("legacy never generates new charts", async () => {
  const { request, runs } = await harness();
  const res = await request("admin", "a1", { version: "legacy" });
  assert.equal(res.status, 400);
  assert.equal(/** @type {any} */ (res.body).code, "version_unavailable");
  assert.equal(runs.count, 0);
});

test("an unserved version is a clear 400, not a generation", async () => {
  const { request, runs } = await harness();
  const res = await request("paid", "a1", { version: "0.9" });
  assert.equal(/** @type {any} */ (res.body).code, "version_unavailable");
  assert.match(/** @type {any} */ (res.body).message, /Available: stable=1\.5\.3/);
  assert.equal(runs.count, 0);
});

suite("takedown");

/** @param {Awaited<ReturnType<typeof harness>>["api"]} api @param {string} tier @param {string} method @param {string} path @param {unknown} body */
const admin = (api, tier, method, path, body) =>
  api.handle({ method, path, headers: tier ? { authorization: `Bearer ${tier}` } : {}, body });

test("takedown removes every tier's charts, tombstones, and blocks regeneration", async () => {
  const { api, request, runs, blobs } = await harness();
  await request("paid", "a1");
  await request("paid", "a1", { version: "preview" });
  const convertedBefore = await blobs.list("converted/");
  assert.equal(new Set(convertedBefore.map(blob => blob.key.slice("converted/".length).split(".")[0])).size, 2,
    "both tiers have converted charts; immutable delivery can retain superseded versions");
  assert.equal((await blobs.list("raw/")).length, 2, "raw bsgen charts kept per tier");

  const res = await admin(api, "admin", "DELETE", "/v1/admin/maps/beatsaver/a1", { reason: "rights holder request" });
  assert.equal(res.status, 200);
  assert.equal(/** @type {any} */ (res.body).removed, 2);
  assert.equal((await blobs.list("converted/")).length, 0, "no converted charts remain");
  assert.equal((await blobs.list("raw/")).length, 0, "no raw charts remain");

  const read = await api.handle({ method: "GET", path: "/v1/maps/beatsaver/a1", query: { stars: "4" } });
  assert.equal(read.status, 410);
  assert.equal(/** @type {any} */ (read.body).code, "taken_down");

  const again = await request("admin", "a1");
  assert.equal(again.status, 410, "even an admin request cannot regenerate a tombstoned map");
  assert.equal(runs.count, 2, "no compute after takedown");
});

test("ordinary takedown deletes old audio/hash aliases without touching an unrelated record or similar key prefix", async () => {
  const { api, request, blobs } = await harness();
  const target = await request("paid", "a1");
  const other = await request("paid", "b1");
  const key = target.body.chartKey, otherKey = other.body.chartKey;
  const oldAudio = `transient-audio/${key}/old-final-sha.ogg`;
  const oldConverted = `converted/${key}.old-final-sha.json.gz`;
  const similarAudio = `transient-audio/${key}foreign/keep.ogg`;
  const similarConverted = `converted/${key}foreign.keep.json.gz`;
  const marker = new Uint8Array([12, 34, 56]);
  for (const name of [oldAudio, oldConverted, similarAudio, similarConverted]) await blobs.put(name, marker);
  const otherBefore = [...await blobs.list(`converted/${otherKey}.`), ...await blobs.list(`transient-audio/${otherKey}/`)];
  const otherBytes = await Promise.all(otherBefore.map(blob => blobs.get(blob.key)));
  const result = await admin(api, "admin", "DELETE", "/v1/admin/maps/beatsaver/a1", { reason: "ordinary deletion" });
  assert.equal(result.status, 200);
  assert.equal((await blobs.list(`converted/${key}.`)).length, 0);
  assert.equal((await blobs.list(`transient-audio/${key}/`)).length, 0);
  assert.equal(await blobs.get(oldAudio), null);
  assert.equal(await blobs.get(oldConverted), null);
  assert.deepEqual(await blobs.get(similarAudio), marker);
  assert.deepEqual(await blobs.get(similarConverted), marker);
  for (let i = 0; i < otherBefore.length; i++) assert.deepEqual(await blobs.get(otherBefore[i].key), otherBytes[i]);
  const otherRead = await api.handle({ method: "GET", path: "/v1/maps/beatsaver/b1", query: { stars: "4" } });
  assert.equal(otherRead.status, 200, "unrelated catalog record still serves normally");
});

test("retained takedown keeps final and superseded audio/chart bytes unchanged", async () => {
  const { pipeline, request, blobs } = await harness();
  const generated = await request("paid", "a1");
  const key = generated.body.chartKey;
  await blobs.put(`transient-audio/${key}/old-final.ogg`, new Uint8Array([1, 2, 3]));
  await blobs.put(`converted/${key}.old-final.json.gz`, new Uint8Array([4, 5, 6]));
  const before = [...await blobs.list("converted/"), ...await blobs.list("transient-audio/"), ...await blobs.list("raw/")];
  const bytes = await Promise.all(before.map(blob => blobs.get(blob.key)));
  await pipeline.takedown({ provider: "beatsaver", mapId: "a1" }, { actor: "admin", reason: "legal retention", retain: true });
  const after = [...await blobs.list("converted/"), ...await blobs.list("transient-audio/"), ...await blobs.list("raw/")];
  assert.deepEqual(after, before);
  for (let i = 0; i < before.length; i++) assert.deepEqual(await blobs.get(before[i].key), bytes[i]);
  await expectCode(() => pipeline.lookup({ provider: "beatsaver", mapId: "a1" }, { stars: [4] }), "taken_down");
});

test("takedown needs an admin and a reason", async () => {
  const { api } = await harness();
  assert.equal((await admin(api, "", "DELETE", "/v1/admin/maps/beatsaver/a1", { reason: "x" })).status, 401);
  assert.equal((await admin(api, "paid", "DELETE", "/v1/admin/maps/beatsaver/a1", { reason: "x" })).status, 403);
  const noReason = await admin(api, "admin", "DELETE", "/v1/admin/maps/beatsaver/a1", {});
  assert.equal(noReason.status, 400);
  assert.equal(/** @type {any} */ (noReason.body).code, "invalid_request");
});

test("restore lifts the tombstone; the next request regenerates", async () => {
  const { api, request, runs } = await harness();
  await request("paid", "a1");
  await admin(api, "admin", "DELETE", "/v1/admin/maps/beatsaver/a1", { reason: "mistake test" });
  const lifted = await admin(api, "admin", "POST", "/v1/admin/maps/beatsaver/a1/restore", { reason: "removed in error" });
  assert.equal(/** @type {any} */ (lifted.body).lifted, true);
  assert.equal((await request("paid", "a1")).status, 200);
  assert.equal(runs.count, 2);
});

test("every takedown and restore is in the audit log with actor and reason", async () => {
  const { api, request, takedowns } = await harness();
  await request("paid", "a1");
  await admin(api, "admin", "DELETE", "/v1/admin/maps/beatsaver/a1", { reason: "dmca" });
  await admin(api, "admin", "POST", "/v1/admin/maps/beatsaver/a1/restore", { reason: "counter-notice" });
  const log = await takedowns.auditLog();
  assert.deepEqual(log.map((e) => [e.action, e.actor, e.reason]), [
    ["takedown", "user-admin", "dmca"],
    ["lift", "user-admin", "counter-notice"],
  ]);
  assert.equal(log[0].removedCharts.length, 1);
});
