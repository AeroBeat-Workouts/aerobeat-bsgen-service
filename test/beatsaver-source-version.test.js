import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { suite, test } from "../scripts/run-tests.js";
import { canonicalMapId, canonicalSongRef, bsIntermediateKey, legacyBsIntermediateKey, normalizeRecipe, hashValue, generatorFingerprint } from "../src/domain/identity.js";
import { createBeatSaverProvider } from "../src/providers/beatsaver.js";

suite("BeatSaver canonical source version");

const REF = { provider: "beatsaver", mapId: "5aB" };
const HASH = "a".repeat(40), URL = "https://cdn.example.test/map.zip";
const BYTES = Buffer.from("verified archive bytes");
const DIGEST = createHash("sha256").update(BYTES).digest("hex");
const START = Date.parse("2026-12-11T03:00:00.000Z"), TTL = 30 * 60_000;
const published = (extra = {}) => ({ state: "Published", hash: HASH, downloadURL: URL, diffs: [{ difficulty: "Expert" }], ...extra });
const association = (extra = {}) => ({ provider: "beatsaver", mapId: "5AB", inputDigest: DIGEST,
  sourceVersionHash: HASH, sourceDownloadUrl: URL, sourceVersionVerifiedAt: new Date(START).toISOString(), ...extra });
function fixture({ versions = [published()], at = START + 1000, maxAge = TTL } = {}) {
  const calls = [];
  let clock = at;
  const provider = createBeatSaverProvider({ attempts: 1, now: () => clock, archiveVerificationMaxAgeMs: maxAge,
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.startsWith("https://api.beatsaver.com/maps/id/")) return Response.json({ versions, metadata: { songName: "Fixture", songAuthorName: "Artist" } });
      assert.ok(versions.some(v => v.downloadURL === url), `unexpected download ${url}`);
      return new Response(BYTES);
    } });
  return { provider, calls, tick: at => { clock = at; } };
}

test("canonical refs and new intermediates converge only for valid BeatSaver hex IDs", () => {
  const recipe = normalizeRecipe({ bsgenVersion: "1.5.3", weightsHash: "b".repeat(64) });
  const before = { ...REF, extra: "kept" };
  assert.deepEqual(canonicalSongRef(before), { ...before, mapId: "5ab" });
  assert.equal(before.mapId, "5aB");
  assert.equal(canonicalMapId("beatsaver", "5AB"), "5ab");
  for (const mapId of ["LegacyFixture", "", "5ab-1", " 5AB", "0xAB"]) assert.equal(canonicalMapId("beatsaver", mapId), mapId);
  for (const provider of ["youtube", "upload"]) {
    assert.deepEqual(canonicalSongRef({ provider, mapId: "AbC" }), { provider, mapId: "AbC" });
    assert.notEqual(bsIntermediateKey(recipe, { provider, mapId: "AbC" }, DIGEST), bsIntermediateKey(recipe, { provider, mapId: "abc" }, DIGEST));
  }
  assert.equal(bsIntermediateKey(recipe, REF, DIGEST), bsIntermediateKey(recipe, { ...REF, mapId: "5AB" }, DIGEST));
  // Historical keys remain distinct values, not rewritten/relabelled artifacts.
  const oldKey = hashValue({ kind: "bs-intermediate", ...REF, generatorFingerprint: generatorFingerprint(recipe), inputDigest: DIGEST });
  assert.notEqual(bsIntermediateKey(recipe, REF, DIGEST), oldKey);
});

test("legacy active-job probes retain exact historical case-sensitive intermediate formula", () => {
  const recipe = normalizeRecipe({ bsgenVersion: "1.5.3", weightsHash: "b".repeat(64) });
  for (const mapId of ["5ab", "5AB", "5aB", "LegacyFixture"]) {
    const ref = { ...REF, mapId };
    assert.equal(legacyBsIntermediateKey(recipe, ref, DIGEST), hashValue({
      kind: "bs-intermediate", provider: ref.provider, mapId,
      generatorFingerprint: generatorFingerprint(recipe), inputDigest: DIGEST,
    }));
  }
  const lower = { ...REF, mapId: "5ab" }, upper = { ...REF, mapId: "5AB" };
  assert.notEqual(legacyBsIntermediateKey(recipe, lower, DIGEST), legacyBsIntermediateKey(recipe, upper, DIGEST));
  assert.equal(bsIntermediateKey(recipe, lower, DIGEST), bsIntermediateKey(recipe, upper, DIGEST));
  assert.equal(bsIntermediateKey(recipe, lower, DIGEST), legacyBsIntermediateKey(recipe, lower, DIGEST));
  assert.notEqual(bsIntermediateKey(recipe, upper, DIGEST), legacyBsIntermediateKey(recipe, upper, DIGEST));
});

test("full resolve returns canonical ref and separate version/zip hashes", async () => {
  const f = fixture();
  const result = await f.provider.resolve(REF);
  assert.deepEqual(result.ref, { provider: "beatsaver", mapId: "5ab" });
  assert.deepEqual(f.calls, ["https://api.beatsaver.com/maps/id/5ab", URL]);
  assert.equal(result.archiveDigest, DIGEST);
  assert.equal(result.sourceVersionHash, HASH);
  assert.notEqual(result.sourceVersionHash, result.archiveDigest);
  assert.equal(result.sourceDownloadUrl, URL);
  assert.equal(result.sourceVersionVerifiedAt, new Date(START + 1000).toISOString());
});

test("warm same-canonical-map source resolves current metadata without CDN or timestamp renewal", async () => {
  const f = fixture();
  const known = association(), before = structuredClone(known);
  const result = await f.provider.resolve(REF, { knownArchives: [known] });
  assert.equal(f.calls.length, 1);
  assert.equal(result.archiveDigest, DIGEST);
  assert.equal(result.sourceVersionVerifiedAt, known.sourceVersionVerifiedAt);
  assert.deepEqual(known, before);
  // A prior resolve DTO can also be supplied without translating archiveDigest.
  f.tick(START + TTL - 1);
  const second = await f.provider.resolve(REF, { knownArchives: [{ ...result.ref, ...result }] });
  assert.equal(f.calls.length, 2);
  assert.equal(second.sourceVersionVerifiedAt, known.sourceVersionVerifiedAt);
  f.tick(START + TTL);
  const expired = await f.provider.resolve(REF, { knownArchives: [{ ...second.ref, ...second }] });
  assert.equal(f.calls.length, 4, "metadata hits cannot indefinitely extend full-archive verification");
  assert.equal(expired.sourceVersionVerifiedAt, new Date(START + TTL).toISOString());
});

for (const [name, change] of Object.entries({
  expired: { sourceVersionVerifiedAt: new Date(START - TTL).toISOString() },
  "future verification": { sourceVersionVerifiedAt: new Date(START + 2000).toISOString() },
  "invalid timestamp": { sourceVersionVerifiedAt: "invalid" },
  "missing timestamp": { sourceVersionVerifiedAt: undefined },
  "changed source hash": { sourceVersionHash: "b".repeat(40) },
  "changed source URL": { sourceDownloadUrl: "https://cdn.example.test/old.zip" },
  "wrong map": { mapId: "5ac" },
  "wrong provider": { provider: "youtube" },
  "invalid digest": { inputDigest: "x".repeat(64) },
  "version hash is not archive digest": { inputDigest: HASH },
})) test(`${name} association fetches CDN rather than reusing digest`, async () => {
  const f = fixture();
  const result = await f.provider.resolve(REF, { knownArchives: [association(change)] });
  assert.equal(f.calls.length, 2);
  assert.equal(result.archiveDigest, DIGEST);
  assert.equal(result.sourceVersionVerifiedAt, new Date(START + 1000).toISOString());
});

test("hashless metadata and legacy state/hashless fixtures always fetch CDN", async () => {
  for (const version of [published({ hash: undefined }), { downloadURL: URL }, published({ hash: "invalid" })]) {
    const f = fixture({ versions: [version] });
    const result = await f.provider.resolve(REF, { knownArchives: [association()] });
    assert.equal(f.calls.length, 2);
    assert.equal(result.sourceVersionHash, null);
    assert.equal(result.archiveDigest, DIGEST);
  }
});

test("resolves published downloadable version, including its difficulties, not first unpublished entry", async () => {
  const f = fixture({ versions: [published({ state: "Uploaded", hash: "b".repeat(40), downloadURL: "https://cdn.example.test/unpublished.zip" }),
    published({ downloadURL: "" }), published()] });
  const result = await f.provider.resolve(REF);
  assert.deepEqual(f.calls, ["https://api.beatsaver.com/maps/id/5ab", URL]);
  assert.equal(result.sourceVersionHash, HASH);
  assert.deepEqual(result.difficulties, ["Expert"]);
});

test("unpublished or unknown-state hashed versions cannot masquerade as legacy fixtures", async () => {
  for (const version of [published({ state: "Uploaded" }), published({ state: undefined }), published({ state: "Deleted" })]) {
    const f = fixture({ versions: [version] });
    await assert.rejects(() => f.provider.resolve(REF), { code: "provider_payload" });
    assert.equal(f.calls.length, 1);
  }
});

test("configured association age is bounded and can disable reuse", async () => {
  for (const maxAge of [0, 500]) {
    const f = fixture({ maxAge });
    await f.provider.resolve(REF, { knownArchives: [association()] });
    assert.equal(f.calls.length, 2);
  }
  for (const archiveVerificationMaxAgeMs of [Infinity, NaN, -1, "1000", null]) {
    assert.throws(() => createBeatSaverProvider({ archiveVerificationMaxAgeMs }), RangeError);
  }
});

test("provider preserves nonhex legacy fixture ref and rejects other providers", async () => {
  const f = fixture();
  const result = await f.provider.resolve({ provider: "beatsaver", mapId: "LegacyFixture" });
  assert.equal(result.ref.mapId, "LegacyFixture");
  assert.ok(f.calls[0].endsWith("/LegacyFixture"));
  await assert.rejects(() => f.provider.resolve({ provider: "youtube", mapId: "AbC" }), { code: "invalid_request" });
});
