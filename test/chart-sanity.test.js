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
test("notes past the audio are refused and never cut, however small the overshoot", () => {
  for (const [last, label] of [[202.005, "2.5 ms over"], [202.4, "0.2 s over"], [205, "1.5 s over"], [300, "49 s over"]]) {
    const input = bundle(last), before = JSON.stringify(input);
    const sane = chartSanity(input);
    assert.equal(sane.ok, false, label);
    assert.equal(sane.timingOnly, true, label);
    assert.equal(JSON.stringify(input), before, "authored notes unchanged");
  }
});
test("only a pure overrun with a known audio length is marked timing-only", () => {
  const mixed = bundle(300); mixed.packages.push({ difficulty: "Hard", package: { charts: [] } });
  assert.equal(chartSanity(mixed).timingOnly, undefined);
  const unknown = bundle(300); unknown.audioManifest.sourceDurationSeconds = null;
  assert.equal(chartSanity(unknown).timingOnly, undefined);
});
test("notes ending exactly with the audio pass; only float rounding is absorbed", () => {
  assert.equal(chartSanity(bundle(202)).ok, true);
  assert.equal(chartSanity(bundle(202 + 1e-6)).ok, true, "0.5 microseconds over");
  assert.equal(chartSanity(bundle(202 + 4e-6)).ok, false, "2 microseconds over");
});
