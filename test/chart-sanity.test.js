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
test("a trailing tail up to 10 s past the audio end is trimmed; past 10 s it is refused", () => {
  const tail = trimPastAudio(bundle(218, [{ start: 4 }, { start: 200 }, { start: 210 }, { start: 218 }]));
  assert.equal(tail.ok, true, "8 s over → trimmed");
  assert.equal(tail.trimmed, 2);
  assert.deepEqual(tail.bundle.packages[0].package.charts[0].beats.map(b => b.start), [4, 200]);
  assert.equal(trimPastAudio(bundle(222)).ok, true, "10 s over → trimmed");
  const over = trimPastAudio(bundle(224));
  assert.equal(over.ok, false, "11 s over → refused");
  assert.match(over.problems[0], /notes end at 112.0s, audio ends at 101.0s/);
});

// Loud and quiet passages of uneven length; notes follow the loud ones. A drifting chart
// plays the same notes on a stretched clock, so it runs past the end AND off the music.
function analysed(stretch, tailSeconds = 0, lead = 0) {
  const loud = [[10, 24], [38, 46], [60, 84], [96, 104], [120, 150], [164, 172], [184, 196]];
  // Bins are on the chart clock, which includes the lead-in; notes carry it as anchorMs.
  const bins = Array.from({ length: 100 }, (_, i) => ({ start: { chartSeconds: 2 * i + lead }, end: { chartSeconds: 2 * i + 2 + lead },
    rmsRelative: loud.some(([a, b]) => 2 * i >= a && 2 * i < b) ? 0.9 : 0.1 }));
  const beats = [];
  for (let t = 1; t < 200; t += 0.5) if (loud.some(([a, b]) => t >= a && t < b) || t % 4 === 1) beats.push({ start: 2 * t * stretch });
  for (let t = 200; t < 200 + tailSeconds; t += 0.5) beats.push({ start: 2 * t });
  return { audioManifest: { sourceDurationSeconds: 200, edits: { leadSeconds: lead }, musicalAnalysis: { energy: { bins } } },
    packages: [{ difficulty: "Hard", package: { song: { timing: { anchorMs: 1000 * lead, tempoSegments: [{ startBeat: 0, bpm: 120 }] } }, charts: [{ mode: "boxing", beats }] } }] };
}
test("an aligned chart with a trailing tail inside 10 s passes the drift guard", () => {
  for (const lead of [0, 1.5]) {
    const out = trimPastAudio(analysed(1, 8, lead));
    assert.equal(out.ok, true, out.problems.join("; "));
    assert.ok(out.trimmed > 0);
  }
});
test("a chart that drifts throughout is refused with a drift error, not trimmed into a pass", () => {
  for (const lead of [0, 1.5]) {
    const out = trimPastAudio(analysed(1.04, 0, lead));
    assert.equal(out.ok, false);
    assert.match(out.problems[0], /^notes drift from the audio: /);
  }
});
