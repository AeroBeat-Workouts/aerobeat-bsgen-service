import test from "node:test";
import assert from "node:assert/strict";
import { convertDifficulty, deriveBeatSaberSpawnTiming, canonicalJson, validateAuthoredPackage } from "@aerobeat/web-content-authoring";
import { applyPrototypeEdits } from "../src/prototype/choreography-package.js";
import { canonicalHookTemplates, createFlowTurnPairs, createBoxingTurnHook } from "../src/prototype/turn-gestures.js";

async function fixture() {
  const digest = `sha256:${"1".repeat(64)}`;
  const result = await convertDifficulty({
    colorNotes: [
      { start: 4, sourceIndex: 0, cell: 8, direction: 0, hand: "left", color: 0 },
      { start: 12, sourceIndex: 1, cell: 11, direction: 0, hand: "right", color: 1 },
    ], bombNotes: [], obstacles: [], sliders: [], burstSliders: [],
  }, {
    difficulty: "Hard", songToken: "synthetic-uppercuts", songName: "Synthetic uppercuts", bpm: 120,
    noteJumpMovementSpeed: 20, noteJumpStartBeatOffset: 0, spawnTiming: deriveBeatSaberSpawnTiming(120, 20, 0),
    sourceProvider: "beatsaver", sourceId: "synthetic", sourceVersionHash: "synthetic",
    sourceInfoFormat: "v2", sourceInfoVersion: "2.0.0", sourceInfoHash: digest,
    sourceDifficultyPath: "Hard.dat", sourceBeatmapFormat: "v2", sourceBeatmapVersion: null,
    sourceDifficultyHash: digest, notePalette: null, audioPath: "song.egg", audioContentHash: digest,
  });
  const pkg = structuredClone(result.package);
  pkg.song.durationSec = 40;
  return pkg;
}

for (const [direction, expected, arrow] of [
  ["left", [["left", 6], ["right", 10], ["left", 5], ["right", 9]], 2],
  ["right", [["right", 7], ["left", 11], ["right", 8], ["left", 12]], 3],
]) test(`Flow ${direction}: exact native hands, zero-based cells, arrows and simultaneous hits`, () => {
  const beats = [4, 6, 8, 10];
  const notes = createFlowTurnPairs({ direction, beats });
  assert.equal(notes.length, 8);
  assert.deepEqual(notes.map((note) => [note.hand, note.placement + 1]), [...expected, ...expected]);
  assert.deepEqual(notes.map((note) => note.start), beats.flatMap((beat) => [beat, beat]));
  for (const note of notes) assert.deepEqual(note, {
    start: note.start, type: "note", hand: note.hand, placement: note.placement,
    requiresDirection: true, angleOffset: 0, direction: arrow,
  });
  assert.deepEqual(beats, [4, 6, 8, 10]);
});

test("public canonical factory supplies both hooks even when original contains only uppercuts", async () => {
  const pkg = await fixture(), before = canonicalJson(pkg);
  assert.ok(pkg.charts.filter((chart) => chart.mode === "boxing").every((chart) => chart.beats.every((beat) => beat.type.startsWith("uppercut_"))));
  const templates = await canonicalHookTemplates(pkg);
  // Native balanced rows are 0 then1: do not flatten either hook to an invented row.
  assert.deepEqual(templates.left.spatialTarget, { targetCell: 1, acceptedSubcells: [2, 3, 10, 11], sourceCell: -1, entryDirection: "right" });
  assert.deepEqual(templates.right.spatialTarget, { targetCell: 6, acceptedSubcells: [20, 21, 28, 29], sourceCell: -1, entryDirection: "left" });
  for (const [direction, hand] of [["right", "left"], ["left", "right"]]) {
    const sourceEventIds = ["prototype-turn-replacement-source"];
    const hook = createBoxingTurnHook(templates, { direction, beat: 24, eventId: `prototype-${direction}`, sourceEventIds });
    assert.deepEqual(hook, { ...templates[hand], start: 24, eventId: `prototype-${direction}`, sourceEventIds });
    assert.notEqual(hook.spatialTarget, templates[hand].spatialTarget);
    assert.notEqual(hook.sourceEventIds, sourceEventIds);
    hook.spatialTarget.acceptedSubcells.pop();
    assert.equal(templates[hand].spatialTarget.acceptedSubcells.length, 4);
  }
  assert.equal(canonicalJson(pkg), before);
});

test("generated Flow pairs and canonical hooks pass normal truthful package edit/validation", async () => {
  const pkg = await fixture(), before = canonicalJson(pkg), templates = await canonicalHookTemplates(pkg);
  const windows = pkg.charts.map((chart) => ({ chartId: chart.chartId, startMs: 0, endMs: 40000, reason: "synthetic big-turn geometry regression" }));
  const additions = pkg.charts.flatMap((chart) => (chart.mode === "flow"
    ? ["left", "right"].flatMap((direction, index) => createFlowTurnPairs({ direction, beats: [4, 6, 8, 10].map((beat) => beat + index * 12) }))
    : ["left", "right"].map((direction, index) => createBoxingTurnHook(templates, { direction, beat: 4 + index * 12, eventId: `prototype-${chart.chartId}-${direction}`, sourceEventIds: [] })))
    .map((beat) => ({ chartId: chart.chartId, beat })));
  const edited = await applyPrototypeEdits(pkg, { token: "turn-gestures-test", windows, additions });
  assert.equal((await validateAuthoredPackage(edited.package)).valid, true);
  assert.equal(edited.package.source, pkg.source);
  assert.equal(edited.package.song.audio, pkg.song.audio);
  assert.equal(canonicalJson(pkg), before);
  assert.match(edited.packageHash, /^sha256:[a-f0-9]{64}$/u);
  // Normal validation checks native grid bounds, not hook arrow semantics;
  // the exact factory/arrow assertions above cover those semantics explicitly.
  const bad = additions.map((addition) => structuredClone(addition));
  bad.find((addition) => addition.beat.type.startsWith("hook_")).beat.spatialTarget.targetCell = 99;
  await assert.rejects(applyPrototypeEdits(pkg, { token: "turn-gestures-bad", windows, additions: bad }), /Prototype package invalid/u);
});

test("rejects missing directions, malformed hit lists and implicit Boxing identities", () => {
  assert.throws(() => createFlowTurnPairs({ direction: "up", beats: [1, 2, 3, 4] }), /direction/u);
  for (const beats of [[1, 2, 3], [1, 2, 2, 3], [1, 2, 3, NaN]]) assert.throws(() => createFlowTurnPairs({ direction: "left", beats }));
  assert.throws(() => createBoxingTurnHook({}, { direction: "left", beat: 4 }), /eventId/u);
});
