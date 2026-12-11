// Source-only regression: real local stores/native converter, no hosted BeatSaver media.
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { zipSync, unzipSync } from "fflate";
import { createBeatSaverSourceDelivery } from "../src/pipeline/source-audio-delivery.js";
import { createApi } from "../src/api/handler.js";
import { convertGeneratedPackage } from "../src/pipeline/convert.js";
import { buildManifest, sha256 } from "../src/pipeline/manifest.js";
import { annotateMusicalVariants } from "../src/pipeline/musical-variants.js";
import { validateAuthoredPackage, validateMusicalVariantAnnotations } from "@aerobeat/web-content-authoring";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { silentWav } from "./helpers/silent-wav.js";
const { suite, test } = process.argv[1]?.endsWith("/delivered-audio.test.js")
  ? { suite() {}, test: (await import("node:test")).test } : await import("../scripts/run-tests.js");
const fixtureBytes = await readFile(new URL("./fixtures/bsgen-two-diff.zip", import.meta.url));
const association = { sourceVersionHash: "e".repeat(40), sourceDownloadUrl: "https://cdn.test/exact-version.zip",
  sourceVersionVerifiedAt: "2026-12-10T21:00:00.000Z", entry: "Original/Audio/source.wav" };
let converted;
async function harness(fn) {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-source-delivery-"));
  try {
    converted ??= await convertGeneratedPackage(fixtureBytes, { provider: "beatsaver", mapId: "abc123", sourceVersionHash: "a".repeat(40) });
    const sourceAudioPath = join(root, "source.wav");
    await writeFile(sourceAudioPath, silentWav());
    const manifest = await buildManifest({ ref: { provider: "beatsaver", mapId: "ABC123" }, archiveSha256: "a".repeat(64),
      sourceEntry: "source.wav", sourceAudioPath, songFilename: converted.songFilename, edits: { leadSeconds: 0.15, gainDb: 3 } });
    manifest.musicalAnalysis = { schema: "bsgen.musical-analysis", schemaVersion: 1, algorithmVersion: "1.0.0",
      timing: { audioLeadInSeconds: 0.15, beatCount: 0 }, sections: [], drops: [], energy: { bins: [] } };
    const blobs = createLocalBlobStore({ root: join(root, "blobs") }), catalog = createLocalCatalogStore({ root: join(root, "catalog") });
    const calls = { proof: 0, puts: [], deletes: 0 };
    const put = blobs.put.bind(blobs);
    blobs.put = (key, bytes) => { calls.puts.push(key); assert.ok(!key.startsWith("transient-audio/")); return put(key, bytes); };
    blobs.delete = async () => { calls.deletes++; throw Error("source upgrade must not delete old media or immutable artifacts"); };
    const providers = { beatsaver: {
      async audio() { throw Error("ready source upgrade must never download/render audio"); },
      async resolveSource(ref, proof) {
        calls.proof++;
        assert.deepEqual(ref, { provider: "beatsaver", mapId: "abc123" });
        assert.equal(proof.archiveSha256, manifest.source.archiveSha256);
        assert.equal(proof.entry, manifest.source.entry);
        assert.equal(proof.audioSha256, manifest.verify.sha256);
        assert.equal(proof.knownArchives.length, 1);
        return { ...association };
      },
    } };
    const delivery = createBeatSaverSourceDelivery({ blobs, catalog, providers });
    async function seed(key, selected = false) {
      // Construct a genuine legacy FINAL manifest, not an already-source-shaped positive fixture.
      const bundle = { ...structuredClone(converted), audioManifest: { ...structuredClone(manifest),
        source: { ...manifest.source, serverDelivered: true }, edits: { leadSeconds: 0, gainDb: 0 },
        verify: { kind: "sha256", sha256: "f".repeat(64) }, sourceDurationSeconds: 200.15 } };
      bundle.audioContentHash = `sha256:${"f".repeat(64)}`;
      for (const p of bundle.packages) {
        p.package.song.audio = { filePath: bundle.songFilename, contentHash: bundle.audioContentHash };
        const validation = await validateAuthoredPackage(p.package);
        assert.equal(validation.valid, true);
        p.packageHash = validation.packageHash;
      }
      bundle.audioManifest.edits = structuredClone(manifest.edits);
      if (selected) await annotateMusicalVariants(bundle, { version: "1.0.0", variants: ["mixed", "ninety"],
        policy: { cueLeadMs: 500, recoveryMs: 500, maximumShiftMs: 2000, minimumSpacingMs: 8000, beatStep: 0.25 },
        lateJudgementMs: 1000, activityIntervalsMs: [] });
      bundle.audioManifest.edits = { leadSeconds: 0, gainDb: 0 };
      const rawEntries = unzipSync(fixtureBytes);
      delete rawEntries[converted.songFilename];
      rawEntries["aerobeat-generation.json"] = new TextEncoder().encode(JSON.stringify(manifest));
      const raw = zipSync(rawEntries), rawChartsKey = `raw/${key}.zip`, packageBlobKey = `converted/${key}.json.gz`;
      await blobs.put(rawChartsKey, raw);
      const bytes = gzipSync(Buffer.from(JSON.stringify(bundle))), stored = await blobs.put(packageBlobKey, bytes);
      const record = { chartKey: key, intermediateKey: "accepted-generation", provider: "beatsaver", mapId: "ABC123",
        rawChartsKey, packageBlobKey, manifestBlobKey: packageBlobKey, packageSha256: stored.sha256,
        inputDigest: "a".repeat(64), recipe: { musicalAnalysisVersion: "1.0.0", weightsHash: "b".repeat(64) },
        bsgenVersion: "1.5.3", generatorFingerprint: "accepted-producer", converterVersion: "accepted-converter",
        audioBlobKey: `transient-audio/${key}`, audioExpiresAt: "2000-01-01T00:00:00.000Z" };
      await catalog.putChart(record);
      calls.puts.length = 0;
      return { record, bundle, raw, bytes };
    }
    const load = async record => JSON.parse(gunzipSync(await blobs.get(record.packageBlobKey)).toString("utf8"));
    await fn({ blobs, catalog, delivery, seed, load, calls, manifest, providers });
  } finally { await rm(root, { recursive: true, force: true }); }
}
async function assertSource(before, after, manifest) {
  assert.deepEqual(after.audioManifest, { ...manifest, source: { ...manifest.source, mapId: "abc123", serverDelivered: false,
    sourceVersionHash: association.sourceVersionHash, sourceDownloadUrl: association.sourceDownloadUrl, entry: association.entry } });
  const expected = { ...before, audioManifest: after.audioManifest };
  assert.deepEqual(after, expected, "accepted native packages, identities, audio bindings, analysis and selected plans remain unchanged");
  for (const p of after.packages) {
    const validation = await validateAuthoredPackage(p.package);
    assert.equal(validation.valid, true); assert.equal(validation.packageHash, p.packageHash);
  }
  if (after.musicalVariants) validateMusicalVariantAnnotations(after.musicalVariants);
}
suite("BeatSaver source delivery with real local stores and native converted packages");
for (const selected of [false, true]) test(`legacy ${selected ? "selected" : "ordinary"} recovers RAW edits/proof, preserves accepted native/producer identities and old hash bytes`, async () => {
  await harness(async ({ delivery, seed, load, blobs, catalog, calls, manifest }) => {
    const { record, bundle, raw, bytes } = await seed(selected ? "selected" : "ordinary", selected);
    const updated = await delivery.ensure(record);
    await assertSource(bundle, await load(updated), manifest);
    const { audioBlobKey, audioExpiresAt, packageBlobKey, manifestBlobKey, packageSha256, ...identity } = record;
    for (const [key, value] of Object.entries(identity)) assert.deepEqual(updated[key], value, key);
    assert.equal(Object.hasOwn(updated, "audioBlobKey"), false); assert.equal(Object.hasOwn(updated, "audioExpiresAt"), false);
    assert.notEqual(updated.packageBlobKey, packageBlobKey); assert.notEqual(updated.packageSha256, packageSha256);
    const actual = await blobs.get(updated.packageBlobKey);
    assert.equal(sha256(actual), updated.packageSha256); assert.ok(updated.packageBlobKey.includes(updated.packageSha256));
    assert.deepEqual(Buffer.from(await blobs.get(packageBlobKey)), bytes, "old content-addressed bytes are never overwritten");
    assert.deepEqual(await blobs.get(record.rawChartsKey), raw);
    assert.deepEqual(await catalog.getChart(record.chartKey), updated);
    assert.deepEqual(await delivery.ensure(record), updated, "stale callers reload the upgraded catalog");
    assert.equal(calls.proof, 1); assert.deepEqual(calls.puts, [updated.packageBlobKey]); assert.equal(calls.deletes, 0);
  });
});
test("concurrent legacy requests coalesce and upgraded source fastpath does no provider/raw work", async () => {
  await harness(async ({ delivery, seed, calls, blobs, load }) => {
    const { record } = await seed("concurrent", true);
    const results = await Promise.all(Array.from({ length: 5 }, () => delivery.ensure(record)));
    for (const r of results) assert.deepEqual(r, results[0]);
    const ready = await load(results[0]);
    blobs.get = async () => { throw Error("supplied ready bundle fastpath must not read raw/provider/audio"); };
    assert.deepEqual(await delivery.ensure(results[0], ready), results[0]);
    assert.equal(calls.proof, 1); assert.equal(calls.puts.length, 1); assert.equal(calls.deletes, 0);
  });
});
for (const failure of ["missing raw", "wrong raw digest", "proof denied"]) test(`${failure} fails closed without regeneration, publication or deletion`, async () => {
  await harness(async ({ delivery, seed, catalog, blobs, calls, manifest, providers }) => {
    const { record } = await seed("bad");
    if (failure === "missing raw") { record.rawChartsKey = "raw/missing.zip"; await catalog.putChart(record); }
    if (failure === "wrong raw digest") {
      const entries = { "aerobeat-generation.json": new TextEncoder().encode(JSON.stringify({ ...manifest, source: { ...manifest.source, archiveSha256: "d".repeat(64) } })) };
      await blobs.put(record.rawChartsKey, zipSync(entries));
    }
    if (failure === "proof denied") providers.beatsaver.resolveSource = async () => { throw Object.assign(Error("exact archive/audio proof denied"), { code: "provider_payload" }); };
    calls.puts.length = 0;
    await assert.rejects(delivery.ensure(record), { code: failure === "missing raw" ? "audio_unavailable" : "provider_payload" });
    assert.deepEqual(await catalog.getChart(record.chartKey), record); assert.deepEqual(calls.puts, []); assert.equal(calls.deletes, 0);
  });
});
test("actual /audio rejects BeatSaver before lookup, bytes or presign; existing eligibility/removal guards still apply", async () => {
  let lookups = 0, signed = 0, reads = 0, eligible = true, removed = false;
  const pipeline = { async lookup() { lookups++; throw Error("must not look up legacy audio"); },
    async fetchDeliveredAudio() { reads++; throw Error("must not read legacy audio"); }, async isTakenDown() { return removed; } };
  const api = createApi({ pipeline, resolveIdentity: async () => null, fetchSongInfo: async () => ({ available: eligible }),
    captures: { async presignGet() { signed++; throw Error("must not sign old media"); } } });
  for (const query of [{}, { as: "url" }]) {
    const response = await api.handle({ method: "GET", path: "/v1/maps/beatsaver/abc123/audio", query });
    assert.equal(response.status, 422); assert.equal(response.body.code, "audio_unavailable");
    assert.equal(response.headers?.location, undefined);
  }
  eligible = false;
  assert.equal((await api.handle({ method: "GET", path: "/v1/maps/beatsaver/abc123/audio" })).status, 403);
  eligible = true; removed = true;
  assert.equal((await api.handle({ method: "GET", path: "/v1/maps/beatsaver/abc123/audio" })).status, 410);
  assert.deepEqual({ lookups, signed, reads }, { lookups: 0, signed: 0, reads: 0 });
});
test("paid private audio retains owner checks and JSON/redirect contract; YouTube retained bytes stay isolated", async () => {
  let publicReads = 0;
  const api = createApi({ resolveIdentity: async token => token === "paid" ? { subject: "owner", tier: "paid", verified: true } : null,
    pipeline: { async lookup() { return { hit: true, record: { audioExpiresAt: "2099-01-01T00:00:00.000Z" } }; },
      async fetchDeliveredAudio() { publicReads++; return new Uint8Array([1, 2, 3]); } },
    picks: { async has(subject, key) { return subject === "owner" && key === "youtube:video"; } },
    music: { async audioUrl(subject, song) { assert.equal(subject, "owner"); if (song !== "owned") throw Object.assign(Error("not owner"), { code: "forbidden_tier" }); return "https://private.invalid/original.wav"; } } });
  const get = (provider, id, query = {}, headers = { authorization: "Bearer paid" }) => api.handle({ method: "GET", path: `/v1/maps/${provider}/${id}/audio`, query, headers });
  assert.equal((await get("upload", "owned", {}, {})).status, 401);
  assert.equal((await get("upload", "foreign")).status, 403);
  const json = await get("upload", "owned", { as: "url" }); assert.equal(json.status, 200);
  assert.deepEqual(json.body, { url: "https://private.invalid/original.wav", expiresIn: 3600 });
  const redirect = await get("upload", "owned"); assert.equal(redirect.status, 302); assert.equal(redirect.headers.location, json.body.url);
  assert.equal(publicReads, 0);
  assert.equal((await get("youtube", "video", {}, {})).status, 401);
  assert.equal((await get("youtube", "foreign")).status, 403);
  const youtube = await get("youtube", "video"); assert.equal(youtube.status, 200); assert.deepEqual(youtube.body, new Uint8Array([1, 2, 3])); assert.equal(publicReads, 1);
});
