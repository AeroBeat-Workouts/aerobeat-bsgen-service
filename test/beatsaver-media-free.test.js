import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync, unzipSync } from "fflate";
import { stripSong, buildManifest, sha256 } from "../src/pipeline/manifest.js";
import { convertGeneratedPackage } from "../src/pipeline/convert.js";
import { silentWav } from "./helpers/silent-wav.js";

const { suite, test } = process.argv[1]?.endsWith("/beatsaver-media-free.test.js")
  ? { suite() {}, test: (await import("node:test")).test }
  : await import("../scripts/run-tests.js");
const fixture = new Uint8Array(await readFile(new URL("./fixtures/bsgen-two-diff.zip", import.meta.url)));
const decode = bytes => new TextDecoder().decode(bytes);
const encode = text => new TextEncoder().encode(text);
async function harness(fn) {
  const dir = await mkdtemp(join(tmpdir(), "aerobeat-media-free-"));
  try { await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}
suite("BeatSaver media-free raw and conversion");

test("new raw retains all generated data byte-for-byte and no media bytes", async () => harness(async dir => {
  const entries = unzipSync(fixture);
  entries["UnknownGeneratedDifficulty.dat"] = encode('{"generated":true}');
  entries["analysis.json"] = encode('{"aligned":true}');
  entries["preview.mp4"] = encode("private-media-marker");
  entries["other-media.bin"] = encode("private-media-marker");
  const path = join(dir, "generated.zip");
  await writeFile(path, zipSync(entries));
  const manifest = '{"source":{"provider":"beatsaver"}}';
  const raw = await stripSong(path, dir, async () => ({ "aerobeat-generation.json": manifest }), { stripMedia: true });
  const actual = unzipSync(raw.chartsZip);
  const dataNames = Object.keys(entries).filter(name => /\.(dat|json)$/i.test(name) && name !== raw.songFilename).sort();
  assert.deepEqual(raw.entries, [...dataNames, "aerobeat-generation.json"].sort());
  for (const name of dataNames) assert.deepEqual(actual[name], entries[name], name);
  assert.equal(decode(actual["aerobeat-generation.json"]), manifest);
  for (const [name, bytes] of Object.entries(entries)) {
    if (!dataNames.includes(name)) {
      assert.equal(actual[name], undefined, `${name} is absent`);
      assert.equal(Buffer.from(raw.chartsZip).includes(Buffer.from(bytes)), false, `${name} payload absent`);
    }
  }
}));

test("default stripping still retains upload/YouTube cover and ancillary files", async () => harness(async dir => {
  const entries = unzipSync(fixture);
  entries["preview.mp4"] = encode("unchanged-private-media");
  const path = join(dir, "generated.zip");
  await writeFile(path, zipSync(entries));
  const raw = await stripSong(path, dir);
  delete entries[raw.songFilename];
  const actual = unzipSync(raw.chartsZip);
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(entries).sort());
  for (const name of Object.keys(entries)) assert.deepEqual(actual[name], entries[name]);
}));

test("source manifest retains full BeatSaver entry, distinct association and original edits", async () => harness(async dir => {
  const sourceAudioPath = join(dir, "original.wav");
  const bytes = silentWav();
  await writeFile(sourceAudioPath, bytes);
  const input = { ref: { provider: "beatsaver", mapId: "5e" }, archiveSha256: "a".repeat(64),
    sourceEntry: "Published Map/Audio/original.wav", sourceAudioPath, songFilename: "song.egg",
    sourceVersionHash: "b".repeat(40), sourceDownloadUrl: `https://cdn.beatsaver.com/${"b".repeat(40)}.zip`,
    edits: { leadSeconds: 1.37, gainDb: 6.2 }, serverDelivered: true, exactAudio: false };
  const manifest = await buildManifest(input);
  assert.deepEqual(manifest.source, { provider: "beatsaver", mapId: "5e", archiveSha256: input.archiveSha256,
    entry: input.sourceEntry, sourceVersionHash: input.sourceVersionHash, sourceDownloadUrl: input.sourceDownloadUrl,
    serverDelivered: false });
  assert.deepEqual(manifest.verify, { kind: "sha256", sha256: sha256(bytes) });
  assert.deepEqual(manifest.edits, input.edits);
  assert.deepEqual(manifest.encode, { codec: "vorbis", quality: 6, container: "ogg" });
  for (const provider of ["upload", "youtube"]) {
    const other = await buildManifest({ ...input, ref: { provider, mapId: "private" } });
    assert.deepEqual(other.source, { provider, mapId: "private", archiveSha256: input.archiveSha256,
      entry: "original.wav", serverDelivered: true });
    assert.equal(other.verify.kind, "duration");
  }
}));

test("native converter reconverts coverless raw without changing charts or embedding media", async () => harness(async dir => {
  const source = { provider: "beatsaver", mapId: "abc123", sourceVersionHash: "c".repeat(40) };
  const original = await convertGeneratedPackage(fixture, source);
  const path = join(dir, "generated.zip");
  await writeFile(path, fixture);
  const raw = await stripSong(path, dir, undefined, { stripMedia: true });
  const entries = unzipSync(raw.chartsZip);
  // Match generate.js reconversion: the placeholder exists only during intake.
  entries[raw.songFilename] = encode("placeholder");
  const cachedBytes = zipSync(entries);
  await assert.rejects(() => convertGeneratedPackage(cachedBytes, { ...source, provider: "upload", chartsOnly: true }),
    /cover path is absent/, "private-provider intake is not loosened");
  const converted = await convertGeneratedPackage(cachedBytes, { ...source, chartsOnly: true });
  assert.deepEqual(converted.packages, original.packages, "native IDs, charts and hashes unchanged");
  assert.equal(converted.packages.length, 2);
  const json = JSON.stringify(converted);
  for (const value of ["data:audio", "data:image", "base64,", "placeholder"]) assert.equal(json.includes(value), false);
  for (const { package: pkg } of converted.packages) {
    assert.equal(pkg.song.audio, undefined);
    assert.deepEqual(pkg.assets ?? [], []);
  }
}));
