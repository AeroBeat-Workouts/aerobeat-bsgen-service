import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { zipSync, unzipSync } from "fflate";
import { createFinalAudioDelivery } from "../src/pipeline/delivered-audio.js";
import { createApi } from "../src/api/handler.js";
import { convertGeneratedPackage } from "../src/pipeline/convert.js";
import { buildManifest, sha256 } from "../src/pipeline/manifest.js";
import { annotateMusicalVariants } from "../src/pipeline/musical-variants.js";
import { validateAuthoredPackage, validateMusicalVariantAnnotations } from "@aerobeat/web-content-authoring";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { silentWav } from "./helpers/silent-wav.js";

const { suite, test } = process.argv[1]?.endsWith("/delivered-audio.test.js")
  ? { suite() {}, test: (await import("node:test")).test }
  : await import("../scripts/run-tests.js");
const fixtureBytes = await readFile(new URL("./fixtures/bsgen-two-diff.zip", import.meta.url));
let converted;
async function harness(fn) {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-delivered-audio-"));
  try {
    converted ??= await convertGeneratedPackage(fixtureBytes, {
      provider: "beatsaver", mapId: "abc123", sourceVersionHash: "a".repeat(40),
    });
    const sourceAudioPath = join(root, "source.wav");
    await writeFile(sourceAudioPath, silentWav());
    const manifest = await buildManifest({ ref: { provider: "beatsaver", mapId: "abc123" },
      archiveSha256: "a".repeat(64), sourceEntry: "source.wav", sourceAudioPath,
      songFilename: converted.songFilename, edits: { leadSeconds: 0.15, gainDb: 3 } });
    manifest.musicalAnalysis = { schema: "bsgen.musical-analysis", schemaVersion: 1,
      algorithmVersion: "1.0.0", timing: { audioLeadInSeconds: 0.15, beatCount: 0 },
      sections: [], drops: [], energy: { bins: [] } };
    const blobs = createLocalBlobStore({ root: join(root, "blobs") });
    const catalog = createLocalCatalogStore({ root: join(root, "catalog") });
    const counts = { audio: 0, disposed: 0 };
    const providers = { beatsaver: { async audio() {
      counts.audio++;
      return { kind: "audio", path: sourceAudioPath, async dispose() { counts.disposed++; } };
    } } };
    const delivery = createFinalAudioDelivery({ blobs, catalog, providers, workDir: join(root, "work"), retentionMs: 86400000 });
    async function seed(key, { selected = false, intermediateKey = "same-generation" } = {}) {
      const bundle = { ...structuredClone(converted), audioManifest: structuredClone(manifest) };
      delete bundle.audioContentHash;
      if (selected) await annotateMusicalVariants(bundle, { version: "1.0.0", variants: ["mixed", "ninety"],
        policy: { cueLeadMs: 500, recoveryMs: 500, maximumShiftMs: 2000, minimumSpacingMs: 8000, beatStep: 0.25 },
        lateJudgementMs: 1000, activityIntervalsMs: [] });
      const rawChartsKey = `raw/${intermediateKey}.zip`;
      const rawEntries = unzipSync(fixtureBytes);
      delete rawEntries[converted.songFilename];
      rawEntries["aerobeat-generation.json"] = new TextEncoder().encode(JSON.stringify(manifest));
      const raw = zipSync(rawEntries);
      await blobs.put(rawChartsKey, raw);
      const packageBlobKey = `converted/${key}.json.gz`;
      const stored = await blobs.put(packageBlobKey, gzipSync(Buffer.from(JSON.stringify(bundle))));
      const record = { chartKey: key, intermediateKey, provider: "beatsaver", mapId: "abc123",
        rawChartsKey, packageBlobKey, manifestBlobKey: packageBlobKey, packageSha256: stored.sha256,
        inputDigest: "a".repeat(64), recipe: { musicalAnalysisVersion: "1.0.0" } };
      await catalog.putChart(record);
      return { record, bundle, raw };
    }
    async function load(record) {
      return JSON.parse(gunzipSync(await blobs.get(record.packageBlobKey)).toString("utf8"));
    }
    await fn({ blobs, catalog, delivery, seed, load, counts, manifest });
  } finally { await rm(root, { recursive: true, force: true }); }
}

async function assertBound(before, after, bytes) {
  assert.equal(after.audioManifest.source.serverDelivered, true);
  assert.deepEqual(after.audioManifest.edits, { leadSeconds: 0, gainDb: 0 });
  assert.equal(after.audioManifest.verify.sha256, sha256(bytes));
  assert.ok(Math.abs(after.audioManifest.sourceDurationSeconds - 200.15) < 0.01);
  assert.deepEqual(after.audioManifest.musicalAnalysis, before.audioManifest.musicalAnalysis);
  assert.equal(after.songFilename, before.songFilename);
  for (let i = 0; i < before.packages.length; i++) {
    const old = before.packages[i], current = after.packages[i];
    assert.equal(current.packageId, old.packageId);
    assert.deepEqual(current.package.charts, old.package.charts, "no chart IDs, notes, timing or chart hashes change");
    const expected = structuredClone(old.package);
    expected.song.audio = { filePath: before.songFilename, contentHash: `sha256:${sha256(bytes)}` };
    assert.deepEqual(current.package, expected, "only strict song audio binding changes");
    const validation = await validateAuthoredPackage(current.package);
    assert.equal(validation.valid, true);
    assert.equal(validation.packageHash, current.packageHash);
    assert.notEqual(current.packageHash, old.packageHash);
    if (after.musicalVariants) {
      const binding = after.musicalVariants.chartBindings.find(b => b.packageId === current.packageId);
      assert.equal(binding.packageHash, current.packageHash);
      assert.deepEqual(binding.chartIds, current.package.charts.map(c => c.chartId).sort());
    }
  }
  if (after.musicalVariants) {
    validateMusicalVariantAnnotations(after.musicalVariants);
    const expected = structuredClone(before.musicalVariants);
    for (const binding of expected.chartBindings) binding.packageHash = after.packages.find(p => p.packageId === binding.packageId).packageHash;
    assert.deepEqual(after.musicalVariants, expected, "selected plans/timing unchanged; only package hashes rebind");
  }
}

suite("lazy delivered audio with real local stores and native converted packages");
test("actual audio handler redirects final key with bounded lease and Ogg MIME, without loading Lambda response bytes", async () => {
  await harness(async ({ delivery, seed, catalog, blobs, load }) => {
    const { record } = await seed("redirect");
    let current = await delivery.ensure(record);
    const calls = [];
    let inlineReads = 0;
    const pipeline = {
      async lookup(ref) { assert.deepEqual(ref, { provider: "beatsaver", mapId: "abc123" }); return { hit: true, record: current }; },
      async isTakenDown() { return false; },
      async fetchDeliveredAudio() { inlineReads++; throw new Error("signed delivery must not read/encode final bytes in Lambda"); },
    };
    const api = createApi({ pipeline, resolveIdentity: async () => null,
      fetchSongInfo: async () => ({ available: true }),
      captures: { async presignGet(key, options) { calls.push({ key, options }); return "https://signed.invalid/final.ogg"; } } });
    const response = await api.handle({ method: "GET", path: "/v1/maps/beatsaver/abc123/audio" });
    assert.equal(response.status, 302);
    assert.equal(response.body, null);
    assert.equal(response.headers.location, "https://signed.invalid/final.ogg");
    assert.equal(response.headers["cache-control"], "no-store");
    assert.equal(response.headers["x-aerobeat-expires"], current.audioExpiresAt);
    assert.deepEqual(calls[0], { key: current.audioBlobKey, options: { expiresIn: 300, responseContentType: "audio/ogg" } });
    const bundle = await load(current);
    assert.equal(sha256(await blobs.get(calls[0].key)), bundle.audioManifest.verify.sha256, "redirect names the exact final audio, not source bytes");
    current = { ...current, audioExpiresAt: new Date(Date.now() + 120000).toISOString() };
    await catalog.putChart(current);
    const before = Math.floor((Date.parse(current.audioExpiresAt) - Date.now()) / 1000);
    const short = await api.handle({ method: "GET", path: "/v1/maps/beatsaver/abc123/audio" });
    assert.equal(short.status, 302);
    assert.equal(calls[1].key, current.audioBlobKey);
    assert.equal(calls[1].options.responseContentType, "audio/ogg");
    assert.ok(calls[1].options.expiresIn > 0 && calls[1].options.expiresIn <= before && calls[1].options.expiresIn < 300);
    const json = await api.handle({ method: "GET", path: "/v1/maps/beatsaver/abc123/audio", query: { as: "url" } });
    assert.equal(json.status, 200);
    assert.deepEqual(json.body, { url: "https://signed.invalid/final.ogg", expiresIn: calls[2].options.expiresIn });
    assert.equal(json.headers["cache-control"], "no-store");
    assert.equal(calls[2].key, current.audioBlobKey);
    assert.equal(calls[2].options.responseContentType, "audio/ogg");
    assert.ok(json.body.expiresIn > 0 && json.body.expiresIn <= before && json.body.expiresIn < 300);
    assert.equal(inlineReads, 0);
    // Local server without captures keeps its existing real inline-byte response.
    const local = createApi({ pipeline: { ...pipeline, async fetchDeliveredAudio(r) { return blobs.get(r.audioBlobKey); } },
      resolveIdentity: async () => null, fetchSongInfo: async () => ({ available: true }) });
    const inline = await local.handle({ method: "GET", path: "/v1/maps/beatsaver/abc123/audio" });
    assert.equal(inline.status, 200);
    assert.equal(inline.headers["content-type"], "audio/ogg");
    assert.equal(sha256(inline.body), bundle.audioManifest.verify.sha256);
  });
});

test("paid selected as=url signs its actual final fixture with unchanged default redirect and private3600 option", async () => {
  await harness(async ({ delivery, seed, blobs, load }) => {
    const { record, bundle } = await seed("selected-json", { selected: true });
    const final = await delivery.ensure(record);
    await assertBound(bundle, await load(final), await blobs.get(final.audioBlobKey));
    const selection = { profile: "selected-v1", mode: "mixed", lane: "90", knees: false };
    const calls = [];
    const pipeline = {
      async lookup(ref, recipe) {
        assert.deepEqual(ref, { provider: "beatsaver", mapId: "abc123" });
        assert.deepEqual(recipe.musicalVariants, selection);
        return { hit: true, record: final };
      },
      async isTakenDown() { return false; },
      async fetchDeliveredAudio() { throw new Error("JSON URL must not load final bytes into Lambda response"); },
    };
    const api = createApi({ pipeline, resolveIdentity: async token => token === "paid" ? { subject: "owner", tier: "paid", verified: true } : null,
      fetchSongInfo: async () => ({ available: true }),
      captures: { async presignGet(key, options) { calls.push({ key, options }); return "https://signed.invalid/selected.ogg"; } },
      music: { async audioUrl(subject) { assert.equal(subject, "owner"); return "https://private.invalid/original.wav"; } } });
    const request = { method: "GET", path: "/v1/maps/beatsaver/abc123/audio", headers: { authorization: "Bearer paid" },
      query: { as: "url", musicalVariants: JSON.stringify(selection) } };
    const json = await api.handle(request);
    assert.equal(json.status, 200);
    assert.deepEqual(json.body, { url: "https://signed.invalid/selected.ogg", expiresIn: 300 });
    assert.equal(json.headers["cache-control"], "no-store");
    assert.deepEqual(calls[0], { key: final.audioBlobKey, options: { expiresIn: 300, responseContentType: "audio/ogg" } });
    const redirect = await api.handle({ ...request, query: { musicalVariants: JSON.stringify(selection) } });
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.location, json.body.url);
    assert.equal(redirect.headers["cache-control"], "no-store");
    assert.deepEqual(calls[1], calls[0]);
    const privateRequest = { method: "GET", path: "/v1/maps/upload/foreign-song/audio", headers: request.headers, query: { as: "url" } };
    const privateJson = await api.handle(privateRequest);
    assert.equal(privateJson.status, 200);
    assert.deepEqual(privateJson.body, { url: "https://private.invalid/original.wav", expiresIn: 3600 });
    const privateRedirect = await api.handle({ ...privateRequest, query: {} });
    assert.equal(privateRedirect.status, 302);
    assert.equal(privateRedirect.headers.location, privateJson.body.url);
    assert.equal(calls.length, 2, "private original audio never goes through public final signer");
  });
});

test("actual handler never presigns before selected, private ownership, missing cache or public eligibility guards", async () => {
  await harness(async ({ delivery, seed }) => {
    const { record } = await seed("redirect-guards");
    const final = await delivery.ensure(record);
    let signed = 0, lookups = 0, eligible = true, takenDown = false;
    const pipeline = {
      async lookup(ref) { lookups++; return ref.mapId === "ffff" ? { hit: false } : { hit: true, record: final }; },
      async isTakenDown() { return takenDown; },
      async fetchDeliveredAudio() { throw new Error("denied requests must not fetch bytes"); },
    };
    const captures = { async presignGet() { signed++; return "https://signed.invalid/forbidden.ogg"; } };
    const api = createApi({ pipeline, captures, resolveIdentity: async token => token === "paid" ? { subject: "other-athlete", tier: "paid", verified: true } : null,
      picks: { async has() { return false; } }, fetchSongInfo: async () => ({ available: eligible }) });
    const path = "/v1/maps/beatsaver/abc123/audio";
    const malformed = await api.handle({ method: "GET", path, query: { musicalVariants: "not-json" } });
    assert.equal(malformed.status, 400);
    const selected = await api.handle({ method: "GET", path, query: { musicalVariants: JSON.stringify({ profile: "selected-v1", mode: "mixed", lane: "90", knees: false }) } });
    assert.equal(selected.status, 403);
    assert.equal(lookups, 0, "bad/unpaid selected requests denied before lookup or presign");
    const foreign = await api.handle({ method: "GET", path: "/v1/maps/upload/foreign-song/audio", headers: { authorization: "Bearer paid" } });
    assert.equal(foreign.status, 403, "another athlete's private source cannot get a signed final URL");
    const missing = await api.handle({ method: "GET", path: "/v1/maps/beatsaver/ffff/audio" });
    assert.equal(missing.status, 404);
    const beforeRejected = lookups;
    eligible = false;
    for (const suffix of ["", "/package", "/audio"]) assert.equal((await api.handle({ method: "GET", path: "/v1/maps/beatsaver/abc123" + suffix })).status, 403);
    assert.equal(lookups, beforeRejected, "rejected public requests never start lazy audio preparation");
    eligible = true; takenDown = true;
    assert.equal((await api.handle({ method: "GET", path })).status, 410);
    takenDown = false;
    const beforeJsonDenied = lookups;
    assert.equal((await api.handle({ method: "GET", path, query: { as: "url", musicalVariants: "not-json" } })).status, 400);
    assert.equal((await api.handle({ method: "GET", path, query: { as: "url", musicalVariants: JSON.stringify({ profile: "selected-v1", mode: "mixed", lane: "90", knees: false }) } })).status, 403);
    assert.equal(lookups, beforeJsonDenied, "as=url cannot bypass malformed or unpaid selected admission");
    assert.equal((await api.handle({ method: "GET", path: "/v1/maps/upload/foreign-song/audio", query: { as: "url" }, headers: { authorization: "Bearer paid" } })).status, 403);
    assert.equal((await api.handle({ method: "GET", path: "/v1/maps/beatsaver/ffff/audio", query: { as: "url" } })).status, 404);
    eligible = false;
    assert.equal((await api.handle({ method: "GET", path, query: { as: "url" } })).status, 403);
    eligible = true; takenDown = true;
    assert.equal((await api.handle({ method: "GET", path, query: { as: "url" } })).status, 410);
    assert.equal(signed, 0);
  });
});

test("upgrades legacy cache once, preserves raw bytes and native charts, and repeats without provider work", async () => {
  await harness(async ({ blobs, catalog, delivery, seed, load, counts }) => {
    const { record, bundle, raw } = await seed("legacy");
    const updated = await delivery.ensure(record);
    const bytes = await blobs.get(updated.audioBlobKey);
    await assertBound(bundle, await load(updated), bytes);
    assert.notEqual(updated.packageBlobKey, record.packageBlobKey);
    assert.equal(sha256(await blobs.get(updated.packageBlobKey)), updated.packageSha256);
    assert.deepEqual(await blobs.get(record.rawChartsKey), raw);
    assert.deepEqual(await delivery.ensure(record), updated, "stale caller reloads current catalog");
    assert.deepEqual(await catalog.getChart(record.chartKey), updated);
    assert.deepEqual(counts, { audio: 1, disposed: 1 });
  });
});

test("concurrent requests coalesce through actual provider and real codec", async () => {
  await harness(async ({ delivery, seed, counts, load, blobs }) => {
    const { record, bundle } = await seed("concurrent", { selected: true });
    const results = await Promise.all(Array.from({ length: 5 }, () => delivery.ensure(record)));
    for (const result of results) assert.deepEqual(result, results[0]);
    assert.deepEqual(counts, { audio: 1, disposed: 1 });
    await assertBound(bundle, await load(results[0]), await blobs.get(results[0].audioBlobKey));
  });
});

test("expired final audio replays immutable RAW edits, not zero final edits, and preserves selected binding/timing", async () => {
  await harness(async ({ delivery, seed, counts, catalog, blobs, load }) => {
    const { record, bundle, raw } = await seed("expired", { selected: true });
    const first = await delivery.ensure(record);
    const bytes = await blobs.get(first.audioBlobKey);
    await blobs.delete(first.audioBlobKey);
    await catalog.putChart({ ...first, audioExpiresAt: "2000-01-01T00:00:00.000Z" });
    const renewed = await delivery.ensure(first);
    assert.deepEqual(await blobs.get(renewed.audioBlobKey), bytes, "same source edits regenerate byte-identical final audio");
    await assertBound(bundle, await load(renewed), bytes);
    assert.deepEqual(await blobs.get(record.rawChartsKey), raw);
    assert.deepEqual(counts, { audio: 2, disposed: 2 });
    assert.ok(Date.parse(renewed.audioExpiresAt) > Date.now());
  });
});

test("converter/selected sibling reuses live final audio without provider fetch and rebinds its own native packages", async () => {
  await harness(async ({ delivery, seed, counts, blobs, load }) => {
    const base = await seed("ordinary");
    const selected = await seed("selected", { selected: true });
    const first = await delivery.ensure(base.record);
    const sibling = await delivery.ensure(selected.record);
    assert.equal((await load(sibling)).audioManifest.verify.sha256, (await load(first)).audioManifest.verify.sha256);
    assert.deepEqual(await blobs.get(sibling.audioBlobKey), await blobs.get(first.audioBlobKey));
    await assertBound(selected.bundle, await load(sibling), await blobs.get(sibling.audioBlobKey));
    assert.deepEqual(counts, { audio: 1, disposed: 1 });
  });
});

test("corrupt cached audio is regenerated rather than served under a mismatching manifest SHA", async () => {
  await harness(async ({ delivery, seed, counts, blobs, load }) => {
    const { record, bundle } = await seed("corrupt");
    const first = await delivery.ensure(record);
    const original = await blobs.get(first.audioBlobKey);
    await blobs.put(first.audioBlobKey, new Uint8Array([1, 2, 3]));
    const restored = await delivery.ensure(first);
    assert.deepEqual(await blobs.get(restored.audioBlobKey), original);
    await assertBound(bundle, await load(restored), original);
    assert.deepEqual(counts, { audio: 2, disposed: 2 });
  });
});
