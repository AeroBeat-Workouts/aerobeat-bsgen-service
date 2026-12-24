// Synthetic fixture (Backend3, sv949): 120 BPM, Hard notes at beats 4, 8 and 12, 5 s of audio.
// The last note is 1 s late. Cutting it after conversion broke the package hashes.
import assert from "node:assert/strict";
import test from "node:test";
import { zipSync } from "fflate";
import { validateAuthoredPackage } from "@aerobeat/web-content-authoring";
import { convertGeneratedPackage } from "../src/pipeline/convert.js";
import { chartSanity } from "../src/domain/chart-sanity.js";

const encode = (x) => Buffer.from(JSON.stringify(x));
const convert = (beats) => convertGeneratedPackage(zipSync({
  "song.ogg": Buffer.from("synthetic placeholder"),
  "Info.dat": encode({ _version: "2.1.0", _songName: "Synthetic", _songFilename: "song.ogg", _beatsPerMinute: 120,
    _difficultyBeatmapSets: [{ _beatmapCharacteristicName: "Standard", _difficultyBeatmaps: [
      { _difficulty: "Hard", _beatmapFilename: "Hard.dat", _noteJumpMovementSpeed: 14, _noteJumpStartBeatOffset: 0.5 }] }] }),
  "Hard.dat": encode({ version: "3.2.0", colorNotes: beats.map((b) => ({ b, x: 1, y: 1, c: 0, d: 1 })), bombNotes: [], obstacles: [] }),
}), { provider: "beatsaver", mapId: "abc", sourceVersionHash: "a".repeat(40), converterVersion: "test" });
const withAudio = async (beats) => ({ ...await convert(beats), audioManifest: { sourceDurationSeconds: 5, edits: { leadSeconds: 0 } } });

test("a late final note is held with every note and hash intact", async () => {
  const bundle = await withAudio([4, 8, 12]), before = JSON.stringify(bundle);
  const sane = chartSanity(bundle);
  assert.equal(sane.ok, false);
  assert.equal(sane.timingOnly, true);
  assert.equal(sane.problems.length, bundle.packages[0].package.charts.length);
  assert.equal(JSON.stringify(bundle), before);
  const result = await validateAuthoredPackage(bundle.packages[0].package);
  assert.equal(result.valid, true);
  assert.equal(result.packageHash, bundle.packages[0].packageHash);
});
test("a song that fits its audio passes", async () => {
  assert.deepEqual(chartSanity(await withAudio([4, 8])), { ok: true, problems: [] });
});
