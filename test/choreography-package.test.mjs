import test from "node:test";
import assert from "node:assert/strict";
import { convertDifficulty, deriveBeatSaberSpawnTiming, validateAuthoredPackage, canonicalJson, prefixedSha256 } from "@aerobeat/web-content-authoring";
import { createAuthoredBeatToTimelineMs } from "@aerobeat/web-contracts/authored-timing";
import { applyPrototypeEdits } from "../src/prototype/choreography-package.js";

async function fixture(starts = [4, 12, 24]) {
  const digest = `sha256:${"1".repeat(64)}`;
  const result = await convertDifficulty({
    colorNotes: starts.map((start, sourceIndex) => ({ start, sourceIndex, cell: 5, direction: 2, hand: "left", color: 0 })),
    bombNotes: [{ start: 12, cell: 6 }], obstacles: [], sliders: [], burstSliders: [],
  }, {
    difficulty: "Hard", songToken: "synthetic", songName: "Synthetic", bpm: 120,
    noteJumpMovementSpeed: 20, noteJumpStartBeatOffset: 0, spawnTiming: deriveBeatSaberSpawnTiming(120, 20, 0),
    sourceProvider: "beatsaver", sourceId: "synthetic", sourceVersionHash: "synthetic",
    sourceInfoFormat: "v2", sourceInfoVersion: "2.0.0", sourceInfoHash: digest,
    sourceDifficultyPath: "Hard.dat", sourceBeatmapFormat: "v2", sourceBeatmapVersion: null,
    sourceDifficultyHash: digest, notePalette: null, audioPath: "song.egg", audioContentHash: digest,
  });
  const pkg = structuredClone(result.package);
  // Tempo changes and a stop deliberately make constant-BPM math incorrect.
  pkg.song.timing.tempoSegments.push({ startBeat: 8, bpm: 60 });
  pkg.song.timing.stopSegments.push({ startBeat: 10, durationMs: 750 });
  pkg.song.durationSec = 40;
  return pkg;
}

const windowFor = (pkg, chart, beat) => {
  const hit = createAuthoredBeatToTimelineMs(pkg.song.timing)(beat.start);
  return { chartId: chart.chartId, startMs: hit, endMs: hit + 1, reason: "synthetic correction" };
};

test("Flow replacement preserves protected bombs, exact untouched objects/audio/source, hashes and truthful traces", async () => {
  const pkg = await fixture();
  const before = canonicalJson(pkg);
  const flow = pkg.charts.find((chart) => chart.mode === "flow");
  const old = flow.beats.find((beat) => beat.type === "note" && beat.start === 12);
  const replacement = { ...old, direction: 3 };
  const result = await applyPrototypeEdits(pkg, { token: "flow", windows: [windowFor(pkg, flow, old)], additions: [{ chartId: flow.chartId, beat: replacement }] });
  const row = result.replacements.find((row) => row.chartId === flow.chartId);
  assert.deepEqual(row.removed, [old]);
  assert.equal(row.constraints.length, 1);
  assert.equal(row.constraints[0].beat.type, "bomb");
  const chart = result.package.charts.find((chart) => chart.chartId === row.prototypeChartId);
  for (const beat of flow.beats.filter((beat) => beat !== old)) assert.ok(chart.beats.includes(beat));
  assert.equal(result.package.source, pkg.source);
  assert.equal(result.package.song.audio, pkg.song.audio);
  assert.equal(canonicalJson(pkg), before);
  assert.notEqual(result.package.packageId, pkg.packageId);
  assert.notEqual(result.package.songId, pkg.songId);
  const events = result.package.conversionTrace.flow[0].events;
  assert.ok(events.some((event) => event.start === 12 && event.result.action === "drop" && event.result.reason.includes("prototype_flow")));
  assert.ok(events.some((event) => event.result.action === "emit" && event.result.reason?.includes("prototype_flow") && event.result.beat.direction === 3));
  assert.equal((await validateAuthoredPackage(result.package)).valid, true);
  assert.equal(result.packageHash, await prefixedSha256(canonicalJson(result.package)));
  // hqvar: a repair's full support overlaps close neighbors; select ONLY its note.
  const dense = await fixture([4,12,12.25,12.5,24]);
  const df = dense.charts.find(c=>c.mode==='flow'), target=df.beats.find(b=>b.type==='note'&&b.start===12), index=df.beats.indexOf(target);
  const hit=createAuthoredBeatToTimelineMs(dense.song.timing)(12);
  const fixed=await applyPrototypeEdits(dense,{token:'point-repair',windows:[{chartId:df.chartId,startMs:hit-dense.source.spawnTiming.reactionTimeMs,endMs:hit+1000,targetIndex:index,reason:'existing-opposite-motion-repair30'}],additions:[{chartId:df.chartId,beat:{...target,direction:3}}]});
  const row2=fixed.replacements.find(r=>r.chartId===df.chartId), cf=fixed.package.charts.find(c=>c.chartId===row2.prototypeChartId);
  assert.deepEqual(row2.removed,[target]);for(const neighbor of df.beats.filter(b=>b!==target))assert.ok(cf.beats.includes(neighbor),'nonoffending repair neighbor exact');
  assert.deepEqual(cf.beats.filter(b=>b.type==='note').map(b=>b.start),df.beats.filter(b=>b.type==='note').map(b=>b.start),'repair does not create a contact gap');
});

test("Boxing repair updates exact prototype/trace hashes and retains required suffixes", async () => {
  const pkg = await fixture();
  const chart = pkg.charts[0];
  const old = chart.beats[0];
  const beat = { ...old, eventId: "prototype-repaired-punch" };
  const result = await applyPrototypeEdits(pkg, { token: "boxing", windows: [windowFor(pkg, chart, old)], additions: [{ chartId: chart.chartId, beat }] });
  assert.equal(result.replacements[0].removed.length, 1);
  const edited = result.package.charts[0];
  assert.ok(edited.chartId.endsWith("-boxing-collider-hard"));
  assert.equal(result.package.conversionTrace.boxing[0].contentHash, edited.prototype.contentHash);
  assert.notEqual(edited.prototype.contentHash, chart.prototype.contentHash);
  assert.ok(result.package.conversionTrace.boxing[0].events.some((event) => event.action === "drop" && event.reason.includes("prototype_boxing")));
  assert.equal((await validateAuthoredPackage(result.package)).valid, true);
});

test("approach and full late end intersect windows, not just hit time", async () => {
  const pkg = await fixture();
  const flow = pkg.charts.find((chart) => chart.mode === "flow");
  const beat = flow.beats.find((beat) => beat.type === "note" && beat.start === 12);
  const hit = createAuthoredBeatToTimelineMs(pkg.song.timing)(beat.start);
  for (const time of [hit - pkg.source.spawnTiming.reactionTimeMs, hit + 1000]) {
    const result = await applyPrototypeEdits(pkg, { token: "edges", windows: [{ chartId: flow.chartId, startMs: time, endMs: time, reason: "visible span boundary" }] });
    assert.ok(result.replacements.find((row) => row.chartId === flow.chartId).removed.includes(beat));
  }
});

test("rejects undeclared additions and reports exact validation issues", async () => {
  const pkg = await fixture();
  const chart = pkg.charts[0];
  await assert.rejects(applyPrototypeEdits(pkg, { token: "bad", windows: [], additions: [{ chartId: chart.chartId, beat: chart.beats[0] }] }), /outside declared windows/u);
  const bad = { ...pkg, schemaVersion: -1 };
  await assert.rejects(applyPrototypeEdits(bad, { token: "bad", windows: [] }), (error) => error.issues.some((issue) => issue.code === "package_schema_invalid"));
});
