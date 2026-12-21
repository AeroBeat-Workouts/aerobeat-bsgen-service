import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { createBeatSaverProvider } from "../src/providers/beatsaver.js";

const ref = { provider: "beatsaver", mapId: "AC32" };
const version = { state: "Published", hash: "A".repeat(40), downloadURL: "https://fixture.test/map.zip" };
const audio = strToU8("original");
const zip = zipSync({ "Info.dat": strToU8('{"_songFilename":"track.egg"}'), "track.egg": audio });
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
function fixture(readVerifiedMirror) {
  const calls = [];
  const provider = createBeatSaverProvider({ readVerifiedMirror, attempts: 1, fetchImpl: async url => {
    calls.push(url);
    return url === version.downloadURL ? new Response(zip) : Response.json({ versions: [version] });
  } });
  return { provider, calls };
}
const api = "https://api.beatsaver.com/maps/id/ac32";

for (const mode of ["direct", "hit", "miss"]) test(`one resolve/audio pair: ${mode}`, async () => {
  const reads = [];
  const { provider, calls } = fixture(mode === "direct" ? undefined : async request => {
    reads.push(request);
    return mode === "hit" ? zip : null;
  });
  const meta = await provider.resolve(ref);
  assert.equal(meta.archiveDigest, digest(zip));
  assert.ok(!Object.hasOwn(meta, "bytes"));
  const handle = await provider.audio(ref, meta);
  try {
    assert.deepEqual(await readFile(handle.path), Buffer.from(zip));
    assert.equal(handle.sha256, digest(zip));
    assert.equal(handle.audioSha256, digest(audio));
    assert.equal(handle.entry, "track.egg");
    assert.deepEqual(calls, mode === "hit" ? [api] : [api, version.downloadURL]);
    assert.deepEqual(reads, mode === "direct" ? [] : [{ mapId: "ac32", sourceVersionHash: "a".repeat(40),
      sourceDownloadUrl: version.downloadURL, signal: undefined }]);
  } finally { await handle.dispose(); }
});

test("reuse is consumed once and not shared by serialized metadata", async () => {
  const { provider, calls } = fixture();
  const meta = await provider.resolve(ref);
  for (const input of [structuredClone(meta), meta, meta]) {
    const handle = await provider.audio(ref, input);
    await handle.dispose();
  }
  assert.deepEqual(calls, Array(3).fill([api, version.downloadURL]).flat());
});

test("known metadata still requires exact ZIP verification before audio", async () => {
  const { provider, calls } = fixture();
  const meta = await provider.resolve(ref, { knownArchives: [{ ...ref, inputDigest: "0".repeat(64),
    sourceVersionHash: version.hash, sourceDownloadUrl: version.downloadURL, sourceVersionVerifiedAt: new Date().toISOString() }] });
  assert.deepEqual(calls, [api]);
  await assert.rejects(provider.audio(ref, meta), { code: "input_stale" });
  assert.deepEqual(calls, [api, version.downloadURL]);
});

test("cannot redeem the ZIP for another map or altered proof", async () => {
  const { provider } = fixture();
  await assert.rejects(provider.audio({ ...ref, mapId: "ac33" }, await provider.resolve(ref)), { code: "input_stale" });
  const meta = await provider.resolve(ref);
  meta.audioSha256 = "0".repeat(64);
  await assert.rejects(provider.audio(ref, meta), { code: "input_stale" });
});

test("mirror verification failure is not a miss", async () => {
  const { provider, calls } = fixture(async () => { throw new Error("mirror verification failed"); });
  await assert.rejects(provider.resolve(ref), /mirror verification failed/);
  assert.deepEqual(calls, [api]);
});
