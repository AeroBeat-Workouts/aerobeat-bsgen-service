// @ts-check
// Charts-only storage and client assembly.
//
// The property that matters: the client, given only the charts zip and the original
// audio, rebuilds a song whose timing matches what bsgen generated against. These
// tests use real ffmpeg so the timing claim is checked, not assumed.

import assert from "node:assert/strict";
import { suite, test, expectCode } from "../scripts/run-tests.js";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parseAudioEdits, stripSong, buildManifest, validateManifest, probeDuration } from "../src/pipeline/manifest.js";
import { assemblePackage, MANIFEST_ENTRY } from "../src/client/assemble.js";

const run = promisify(execFile);

async function tempDir() {
  return mkdtemp(join(tmpdir(), "aerobeat-manifest-"));
}

/** A 3 s tone as MP3: stands in for a provider's original song. */
async function makeTone(dir) {
  const path = join(dir, "original.mp3");
  await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-c:a", "libmp3lame", path]);
  return path;
}

/** Zip entries, one per line. */
async function entriesOf(zip) {
  const { stdout } = await run("unzip", ["-Z1", zip]);
  return stdout.trim().split("\n").sort();
}

suite("audio edits from the bsgen log");

test("lead-in and gain are read from bsgen's own wording", () => {
  const log = [
    "song: starts at 0.63 s; 1.37 s of silence put before it, so the map doesn't start at once",
    "song: -14.2 LUFS, quieter than songs in maps usually are; raised 6.2 dB",
  ].join("\n");
  assert.deepEqual(parseAudioEdits(log), { leadSeconds: 1.37, gainDb: 6.2 });
});

test("no edits logged means no edits", () => {
  assert.deepEqual(parseAudioEdits("timing: 120.000 BPM\nwrote /x/y"), { leadSeconds: 0, gainDb: 0 });
});

suite("charts-only storage");

test("the stored zip has no song but keeps every other entry and the manifest", async () => {
  const dir = await tempDir();
  const stage = join(dir, "pkg");
  await mkdir(stage);
  await writeFile(join(stage, "Info.dat"), JSON.stringify({ _songFilename: "song.egg", _coverImageFilename: "cover.jpg" }));
  await writeFile(join(stage, "ExpertStandard.dat"), "{}");
  await writeFile(join(stage, "cover.jpg"), "c");
  await writeFile(join(stage, "song.egg"), "s");
  const pkg = join(dir, "pkg.zip");
  await run("zip", ["-q", pkg, "Info.dat", "ExpertStandard.dat", "cover.jpg", "song.egg"], { cwd: stage });

  const { chartsZip, songFilename } = await stripSong(pkg, dir, async () => ({ [MANIFEST_ENTRY]: "{}" }));
  const out = join(dir, "out.zip");
  await writeFile(out, chartsZip);
  assert.equal(songFilename, "song.egg");
  assert.deepEqual(await entriesOf(out), ["ExpertStandard.dat", "Info.dat", MANIFEST_ENTRY, "cover.jpg"]);
});

test("a manifest with out-of-range edits is rejected", async () => {
  const bad = { schema: "aerobeat/generated-audio-manifest", version: 1, songFilename: "song.egg", edits: { leadSeconds: 99, gainDb: 0 } };
  await expectCode(() => validateManifest(bad), "invalid_request", "lead of 99 s");
  await expectCode(() => validateManifest({ ...bad, schema: "other" }), "unsupported_format", "wrong schema");
  await expectCode(
    () => validateManifest({ ...bad, edits: { leadSeconds: 0, gainDb: 0 }, songFilename: "../x" }),
    "invalid_request",
    "path in song name",
  );
});

suite("client assembly");

/**
 * Build what the service would store for `original` with the given edits.
 * @param {string} dir @param {string} original @param {{leadSeconds: number, gainDb: number}} edits
 */
async function storedCharts(dir, original, edits) {
  const stage = join(dir, "charts");
  await mkdir(stage, { recursive: true });
  await writeFile(join(stage, "Info.dat"), JSON.stringify({ _songFilename: "song.egg", _coverImageFilename: "cover.jpg" }));
  await writeFile(join(stage, "ExpertStandard.dat"), "{}");
  await writeFile(join(stage, "cover.jpg"), "c");
  const manifest = await buildManifest({
    ref: { provider: "beatsaver", mapId: "test" },
    archiveSha256: null,
    sourceEntry: "song.mp3",
    sourceAudioPath: original,
    songFilename: "song.egg",
    edits,
  });
  await writeFile(join(stage, MANIFEST_ENTRY), JSON.stringify(manifest));
  const zip = join(dir, "charts.zip");
  await run("zip", ["-q", zip, "Info.dat", "ExpertStandard.dat", "cover.jpg", MANIFEST_ENTRY], { cwd: stage });
  return zip;
}

test("assembly restores the lead-in, so notes keep their timing", async () => {
  const dir = await tempDir();
  const original = await makeTone(dir);
  const charts = await storedCharts(dir, original, { leadSeconds: 1.5, gainDb: 0 });

  const { packagePath } = await assemblePackage({ chartsZip: charts, audioPath: original, workDir: dir, outPath: join(dir, "out.zip") });
  assert.ok((await entriesOf(packagePath)).includes("song.egg"), "the song is back in the package");

  const song = join(dir, "song-check.ogg");
  const { stdout } = await run("unzip", ["-p", packagePath, "song.egg"], { encoding: "buffer", maxBuffer: 1 << 26 });
  await writeFile(song, stdout);
  const before = /** @type {number} */ (await probeDuration(original));
  const after = /** @type {number} */ (await probeDuration(song));
  // The assembled song is the original plus the lead-in. 50 ms covers encoder padding.
  assert.ok(Math.abs(after - before - 1.5) < 0.05, `expected +1.5 s, got ${(after - before).toFixed(3)} s`);
});

test("the wrong audio file is refused instead of producing mistimed charts", async () => {
  const dir = await tempDir();
  const original = await makeTone(dir);
  const charts = await storedCharts(dir, original, { leadSeconds: 0, gainDb: 0 });
  const other = join(dir, "other.mp3");
  await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=220:duration=3", "-c:a", "libmp3lame", other]);
  await expectCode(
    () => assemblePackage({ chartsZip: charts, audioPath: other, workDir: dir, outPath: join(dir, "out.zip") }),
    "audio_mismatch",
    "different song",
  );
});

test("assembled package stays flat at the archive root", async () => {
  const dir = await tempDir();
  const original = await makeTone(dir);
  const charts = await storedCharts(dir, original, { leadSeconds: 0, gainDb: 3 });
  const { packagePath } = await assemblePackage({ chartsZip: charts, audioPath: original, workDir: dir, outPath: join(dir, "out.zip") });
  for (const entry of await entriesOf(packagePath)) assert.ok(!entry.includes("/"), `${entry} must be at the root`);
  void readFile;
});
