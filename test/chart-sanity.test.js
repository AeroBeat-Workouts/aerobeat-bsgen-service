// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { chartSanity } from "../src/domain/chart-sanity.js";
suite("chart sanity");
const bundle = (lastBeat, beats = [{ start: 4 }, { start: lastBeat }]) => ({ audioManifest: { sourceDurationSeconds: 100, edits: { leadSeconds: 1 } },
  packages: [{ difficulty: "Easy", package: { song: { timing: { anchorMs: 0, tempoSegments: [{ startBeat: 0, bpm: 120 }] } }, charts: [{ mode: "boxing", beats }] } }] });
test("chart times are beats: 200 beats at 120 BPM = 100 s fits 101 s of audio", () => assert.equal(chartSanity(bundle(200)).ok, true));
test("notes past the audio end are flagged", () => assert.match(chartSanity(bundle(240)).problems[0], /audio ends/));
test("an empty difficulty is flagged", () => assert.match(chartSanity(bundle(0, [])).problems[0], /no notes/));
import { trimPastAudio } from "../src/domain/chart-sanity.js";
test("small overshoots are trimmed; large ones stay refused", () => {
  assert.equal(trimPastAudio(bundle(205)).ok, true, "2.5 s over → trimmed");
  assert.equal(trimPastAudio(bundle(300)).ok, false, "50 s over → refused");
});
