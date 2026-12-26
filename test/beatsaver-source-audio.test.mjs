import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createBeatSaverProvider } from "../src/providers/beatsaver.js";

const ref = { provider: "beatsaver", mapId: "5AB" };
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const audio = strToU8("original audio bytes");
const entry = "music/Track [Original].egg";
const archive = (info = { _songFilename: entry }, extra = {}) => zipSync({
  "Info.dat": strToU8(JSON.stringify(info)), [entry]: audio, "unrelated.ogg": strToU8("wrong audio"), ...extra,
});
const bytes = archive();
const proof = { archiveSha256: hash(bytes), entry: "Track [Original].egg", audioSha256: hash(audio) };
const at = Date.parse("2026-12-11T05:00:00Z");
const version = (n = "a", state = "Published") => ({ state, hash: n.repeat(40), downloadURL: `https://fixture.test/${n}.zip` });
function fixture({ versions = [version()], bodies = { "a": bytes }, status = 200, clock = at } = {}) {
  const calls = [];
  const provider = createBeatSaverProvider({ attempts: 1, now: () => clock, fetchImpl: async url => {
    calls.push(url);
    if (url.includes("/maps/id/")) return status === 200 ? Response.json({ versions }) : new Response("gone", { status });
    const body = bodies[url.split("/").at(-1).split(".")[0]];
    return body ? new Response(body) : new Response("gone", { status: 404 });
  } });
  return { provider, calls };
}

test("real fflate ZIP resolves legacy basename through Info to full path with distinct hashes", async () => {
  const f = fixture();
  const source = await f.provider.resolveSource(ref, proof);
  assert.deepEqual(source, { sourceVersionHash: "a".repeat(40), sourceDownloadUrl: version().downloadURL,
    sourceVersionVerifiedAt: new Date(at).toISOString(), entry });
  assert.ok(f.calls[0].endsWith("/5ab"));
  assert.notEqual(proof.archiveSha256, proof.audioSha256);
  assert.notEqual(source.sourceVersionHash, proof.archiveSha256);
});

test("finds matching old Published archive, never unpublished first version", async () => {
  const f = fixture({ versions: [version("c", "Uploaded"), version("b"), version()],
    bodies: { a: bytes, b: archive({ songFilename: entry }, { "extra.dat": strToU8("new version") }), c: bytes } });
  const source = await f.provider.resolveSource(ref, proof);
  assert.equal(source.sourceVersionHash, "a".repeat(40));
  assert.deepEqual(f.calls.slice(1), [version("b").downloadURL, version().downloadURL]);
});

for (const [name, options] of Object.entries({
  "wrong archive": { ...proof, archiveSha256: "0".repeat(64) },
  "wrong audio": { ...proof, audioSha256: "0".repeat(64) },
  "wrong entry": { ...proof, entry: "different.egg" },
  "wrong full path with same basename": { ...proof, entry: "wrong/Track [Original].egg" },
  "version hash as archive": { ...proof, archiveSha256: "a".repeat(40) },
  "missing audio proof": { ...proof, audioSha256: undefined },
})) test(`rejects ${name}`, async () => {
  await assert.rejects(() => fixture().provider.resolveSource(ref, options), { code: "input_stale" });
});

for (const [name, body] of Object.entries({
  "no declared song despite ogg": archive({}),
  "missing declared audio": archive({ audio: { songFilename: "missing.ogg" } }),
  "ambiguous Info": archive(undefined, { "info.dat": strToU8(JSON.stringify({ songFilename: entry })) }),
  "invalid Info": archive(undefined, { "Info.dat": strToU8("not json") }),
  "empty audio": archive(undefined, { [entry]: new Uint8Array() }),
  "broken ZIP": strToU8("broken zip"),
})) test(`rejects ${name}`, async () => {
  const f = fixture({ bodies: { a: body } });
  await assert.rejects(() => f.provider.resolveSource(ref, { ...proof, archiveSha256: hash(body) }), { code: "input_stale" });
});

for (const field of ["_songFilename", "songFilename", "audio"]) test(`supports Info ${field} declaration`, async () => {
  const body = archive(field === "audio" ? { audio: { songFilename: entry } } : { [field]: entry });
  const source = await fixture({ bodies: { a: body } }).provider.resolveSource(ref, { ...proof, archiveSha256: hash(body) });
  assert.equal(source.entry, entry);
});

test("deleted map, missing archive and removed Published version cannot reuse known proof", async () => {
  await assert.rejects(() => fixture({ status: 404 }).provider.resolveSource(ref, proof), { code: "provider_not_found" });
  await assert.rejects(() => fixture({ bodies: {} }).provider.resolveSource(ref, proof), { code: "input_stale" });
  for (const state of ["Uploaded", "Deleted", undefined]) {
    const v = { ...version(), state };
    await assert.rejects(() => fixture({ versions: [v] }).provider.resolveSource(ref, { ...proof, entry,
      knownArchives: [{ ...knownSource, audioSha256: proof.audioSha256 }] }), { code: "input_stale" });
  }
});

const knownSource = { ...ref, mapId: "5ab", archiveSha256: proof.archiveSha256, entry,
  sourceVersionHash: "a".repeat(40), sourceDownloadUrl: version().downloadURL,
  sourceVersionVerifiedAt: new Date(at - 1000).toISOString() };
test("resolve reuses only a fresh Published association without renewing its age", async () => {
  const known = { ...knownSource, inputDigest: proof.archiveSha256 };
  for (const [candidate, reuse] of [[known, true], [{ ...known, sourceVersionHash: "b".repeat(40) }, false],
    [{ ...known, sourceVersionVerifiedAt: new Date(at - 1800000).toISOString() }, false]]) {
    const f = fixture({ versions: [version("c", "Uploaded"), version()] });
    const result = await f.provider.resolve(ref, { knownArchives: [candidate] });
    assert.equal(result.archiveDigest, proof.archiveSha256);
    assert.equal(result.sourceDownloadUrl, version().downloadURL);
    assert.equal(result.sourceVersionVerifiedAt, reuse ? known.sourceVersionVerifiedAt : new Date(at).toISOString());
    assert.equal(f.calls.length, reuse ? 1 : 2);
  }
});

test("trustworthy full-entry manifest reuses old-version association without timestamp renewal", async () => {
  const f = fixture({ versions: [version("b"), version()] });
  const knownArchives = [{ audioManifest: { source: knownSource, verify: { kind: "sha256", sha256: proof.audioSha256 } } }];
  const source = await f.provider.resolveSource(ref, { ...proof, entry, knownArchives });
  assert.equal(f.calls.length, 1);
  assert.equal(source.sourceVersionVerifiedAt, knownSource.sourceVersionVerifiedAt);
});

for (const [name, change] of Object.entries({
  expired: { sourceVersionVerifiedAt: new Date(at - 30 * 60_000).toISOString() },
  future: { sourceVersionVerifiedAt: new Date(at + 1).toISOString() },
  basename: { entry: proof.entry },
  "wrong map": { mapId: "6ab" },
  "wrong url": { sourceDownloadUrl: "https://fixture.test/wrong.zip" },
})) test(`warm ${name} proof still fetches exact archive`, async () => {
  const f = fixture();
  const source = await f.provider.resolveSource(ref, { ...proof, entry,
    knownArchives: [{ ...knownSource, ...change, audioSha256: proof.audioSha256 }] });
  assert.equal(f.calls.length, 2);
  assert.equal(source.sourceVersionVerifiedAt, new Date(at).toISOString());
});

test("audio uses metadata-pinned old Published archive and exposes original entry/association", async () => {
  const f = fixture({ versions: [version("c", "Uploaded"), version("b"), version()], bodies: { a: bytes } });
  const handle = await f.provider.audio(ref, { archiveDigest: proof.archiveSha256,
    sourceVersionHash: "a".repeat(40), sourceDownloadUrl: version().downloadURL });
  try {
    assert.equal(handle.sha256, proof.archiveSha256);
    assert.equal(handle.audioSha256, proof.audioSha256);
    assert.equal(handle.entry, entry);
    assert.equal(handle.sourceVersionHash, "a".repeat(40));
    assert.deepEqual(await readFile(handle.path), Buffer.from(bytes));
    assert.deepEqual(f.calls.slice(1), [version().downloadURL]);
  } finally { await handle.dispose(); }
});

test("audio refuses changed pinned archive instead of returning a new version", async () => {
  await assert.rejects(() => fixture().provider.audio(ref, { archiveDigest: "0".repeat(64) }), { code: "input_stale" });
});

test("source search downloads at most twenty Published candidates", async () => {
  const versions = Array.from({ length: 25 }, (_, i) => ({ ...version(), hash: i.toString(16).padStart(40, "0"), downloadURL: `https://fixture.test/${i}.zip` }));
  const f = fixture({ versions, bodies: Object.fromEntries(versions.map((_, i) => [i, bytes])) });
  await assert.rejects(() => f.provider.resolveSource(ref, { ...proof, archiveSha256: "0".repeat(64) }), { code: "input_stale" });
  assert.equal(f.calls.length, 21);
});
