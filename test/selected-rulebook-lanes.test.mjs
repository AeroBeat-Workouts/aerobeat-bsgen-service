import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { validateAuthoredPackage } from '@aerobeat/web-content-authoring';
import { bakeStoredVariant } from '../src/pipeline/bake-stored-variant.js';
import { normalizeRecipe, generatorFingerprint } from '../src/domain/identity.js';
import { sha256 } from '../src/pipeline/manifest.js';
import { convertDifficulty, deriveBeatSaberSpawnTiming, validateMusicalVariantAnnotations } from '@aerobeat/web-content-authoring';
import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { readRulebookMoments, rulebookGridPoint } from '../src/pipeline/selected-rulebook-moments.js';
import { bakeRulebookLanes } from '../src/pipeline/selected-rulebook-lanes.js';
import { selectedPresentationSpan } from '../src/pipeline/selected-musical-windows.js';
import { createFlowTurnSwing } from '../src/prototype/turn-gestures.js';

// Producer fixtures are not an assertion about installed music or client visuals.
const configuration = { policy: { recoveryMs: 1000, minimumSpacingMs: 0, maximumShiftMs: 2000, beatStep: 0.25 }, lateJudgementMs: 1000, activityIntervalsMs: [] };
const selection = (lane = '90', mode = 'flow') => ({ lane, mode, knees: false, profile: 'selected-v1' });
const moment = (s, energy = 0.2, kind = 'section') => ({ id: `${kind}-${s}`, kind, timeMs: s * 1000, authoredBeat: s * 2, energy });
async function fixture() {
  const converted = await convertDifficulty({ colorNotes: Array.from({ length: 500 }, (_, i) => ({ start: 2 + i, cell: i % 4, hand: i % 2 ? 'left' : 'right', direction: 1, sourceIndex: i })), bombNotes: [], obstacles: [], sliders: [], burstSliders: [] }, {
    difficulty: 'Hard', songToken: 'rulebook-lane-test', songName: 'Owned synthetic lane fixture', bpm: 120,
    noteJumpMovementSpeed: 10, noteJumpStartBeatOffset: 1, spawnTiming: deriveBeatSaberSpawnTiming(120, 10, 1),
    sourceProvider: 'synthetic', sourceId: 'rulebook-lanes', sourceVersionHash: 'test-v1', sourceInfoFormat: 'v2', sourceInfoVersion: '2.1.0', sourceInfoHash: `sha256:${'7'.repeat(64)}`, sourceDifficultyPath: 'Hard.dat', sourceBeatmapFormat: 'v3', sourceBeatmapVersion: '3.3.0', sourceDifficultyHash: `sha256:${'7'.repeat(64)}`, notePalette: null,
  });
  const pkg = structuredClone(converted.package);
  pkg.song.durationSec = 270;
  return { packages: [{ package: pkg, packageId: pkg.packageId, packageHash: `sha256:${'a'.repeat(64)}` }], audioManifest: { edits: { leadSeconds: 0.6 }, musicalAnalysis: { schema: 'bsgen.musical-analysis', schemaVersion: 1, algorithmVersion: '1.0.0', timing: { audioLeadInSeconds: 0.6 }, sections: [], drops: [], energy: { bins: [] } } } };
}
const run = (bundle, moments, extra = {}) => bakeRulebookLanes({ bundle, selection: selection(), configuration, moments, durationMs: 270000, blockedWindows: [], ...extra });
const overlap = (a, b) => a.startMs <= b.endMs && b.startMs <= a.endMs;

test('stored Flow360 distinguishes route and authored failures before any write', async () => {
  const recipe = normalizeRecipe({ bsgenVersion: '1.5.3', weightsHash: 'a'.repeat(64), stars: [3], musicalAnalysisVersion: '1.0.0' });
  const base = await fixture();
  base.audioManifest.sourceDurationSeconds = 270;
  base.rawChartsKey = 'raw';
  const entry = base.packages[0];
  const validation = await validateAuthoredPackage(entry.package);
  assert.equal(validation.valid, true);
  entry.packageHash = validation.packageHash;
  let writes = 0;
  for (const [kind, expected] of [
    ['empty', /candidates=0 accepted=0/], ['id', /package\[0\]: id mismatch/],
    ['hash', /package\[0\]: hash mismatch/], ['invalid', /package\[0\]: chart_count_invalid/],
  ]) {
    const bundle = structuredClone(base), item = bundle.packages[0];
    if (kind === 'id') item.packageId += '-wrong';
    if (kind === 'hash') item.packageHash = `sha256:${'0'.repeat(64)}`;
    if (kind === 'invalid') {
      item.package.charts = [];
      item.packageHash = (await validateAuthoredPackage(item.package)).packageHash;
    }
    const bytes = gzipSync(JSON.stringify(bundle)), packageSha256 = sha256(bytes);
    const record = { ...recipe, recipe, generatorFingerprint: generatorFingerprint(recipe), provider: 'beatsaver',
      mapId: 'abc', inputDigest: 'b'.repeat(64), rawChartsKey: 'raw', chartKey: 'base', packageSha256 };
    await assert.rejects(bakeStoredVariant({ chartKey: 'base', packageSha256, selection: { ...selection('360'), knees: true },
      converter: { converterVersion: 'fixture', profileHash: 'p' },
      catalog: { getChart: async () => record, putChart: () => writes++ },
      blobs: { get: async () => bytes, put: () => writes++ } }), expected);
    assert.equal(writes, 0);
  }
});

test('a blocked pair falls back to lanes unavailable; missing candidates still throw', async () => {
  const b = await fixture();
  const out = await run(b, { sections: [moment(50), moment(70)], drops: [] }, { blockedWindows: [{ startMs: 69000, endMs: 71000 }] });
  assert.match(out.unavailable, /No room .*candidates=2 accepted=1/); assert.deepEqual(out.plan.transitions, []);
  assert.ok(out.editsByPackage.every(edit => !edit.windows.length && !edit.additions.length));
  await assert.rejects(run(b, { sections: [], drops: [] }), /candidates=0 accepted=0/);
});
test('sparse sections use only safe local RMS peaks; flat bins cannot force a route', async () => {
  const b = await fixture(), analysis = b.audioManifest.musicalAnalysis;
  const moments = { sections: [moment(2.5), moment(265)], drops: [moment(2.5, .9, 'drop')] };
  analysis.energy.bins = [.1, .5, .2, .99, .2, .8, .1].map((rmsRelative, i) => ({
    start: { sourceSeconds: 29.4 + i * 10 }, end: { sourceSeconds: 39.4 + i * 10 }, rmsRelative,
  }));
  const blockedWindows = [{ startMs: 63000, endMs: 64000 }];
  const out = await run(b, moments, { blockedWindows });
  validate(b, out);
  assert.deepEqual(out.plan.transitions.map(c => [c.cutTimeMs, c.sourceCandidateKind, c.state.headingDegrees]),
    [[45000, 'authored', 60], [85000, 'authored', 0]]);
  assert.ok(out.windows.every(w => !overlap(w, blockedWindows[0])));
  const complete = { sections: [moment(90), moment(140)], drops: [] };
  assert.deepEqual((await run(b, complete)).plan.transitions.map(c => c.cutTimeMs), [90000, 140000]);
  for (const bin of analysis.energy.bins) bin.rmsRelative = .5;
  const flat = await run(b, moments);
  assert.match(flat.unavailable, /No room .*candidates=2 accepted=0/); assert.deepEqual(flat.plan.transitions, []);
});

test('360 balances signed turns including wraps and home return without long runs', async () => {
  const b = await fixture();
  // 242c9: all six uniform sweeps finish 11:9 or 9:11 after turning home.
  const varied = [.2, .2, .2, .5, .5, .5, .5, .9, .9, .9, .2, .5, .2, .2, .5, .9, .5, .2, .5, .2, .2];
  for (const count of [2, 5, 8, 12, 16, varied.length]) {
    const sections = count === varied.length ? varied.map((energy, i) => moment(35 + i * 11, energy))
      : Array.from({ length: count }, (_, i) => moment(35 + i * 15, count === 12 ? .9 : [.2, .5, .9][i % 3]));
    const out = await run(b, { sections, drops: [] }, { selection: selection('360') });
    validate(b, out);
    let previous = 0, balance = 0, runLength = 0, lastSign = 0;
    for (const cut of out.plan.transitions) {
      const sign = Math.sign((cut.state.headingDegrees - previous + 540) % 360 - 180);
      assert.notEqual(sign, 0);
      runLength = sign === lastSign ? runLength + 1 : 1;
      assert.ok(runLength <= 3);
      balance += sign;
      lastSign = sign;
      previous = cut.state.headingDegrees;
    }
    assert.equal(previous, 0);
    assert.ok(Math.abs(balance) <= 1);
  }
});

function angles(plan) {
  let previous = 0;
  return plan.transitions.map(cut => { const delta = (cut.state.headingDegrees - previous + 540) % 360 - 180; previous = cut.state.headingDegrees; return Math.abs(delta); });
}
function validate(bundle, out, durationMs = 270000) {
  validateMusicalVariantAnnotations({ schema: 'aerobeat.musical-variants', schemaVersion: 4, plannerVersion: '4.0.0', durationMs, policy: configuration.policy, lateJudgementMs: 1000, activityIntervalsMs: [], stanceActions: [], chartBindings: bundle.packages.map(entry => ({ packageId: entry.packageId, packageHash: entry.packageHash, chartIds: entry.package.charts.map(chart => chart.chartId).sort() })), plans: [out.plan] });
}

test('moments use real RMS/strength and quarter-grid canonical timing; aligned lead is never added twice', async () => {
  const b = await fixture(), a = b.audioManifest.musicalAnalysis;
  a.sections = [{ id: 'calm', start: { sourceSeconds: 19.4, chartSeconds: 20 }, strength: 0.1 }, { id: 'medium', start: { sourceSeconds: 39.4 }, strength: 0.5 }];
  a.drops = [{ id: 'drop', sourceSeconds: 59.4, chartSeconds: 60, strength: 0.8 }];
  a.energy.bins = [{ start: { chartSeconds: 19 }, end: { chartSeconds: 21 }, rmsRelative: 0.3 }, { start: { chartSeconds: 39 }, end: { chartSeconds: 41 }, rmsRelative: 0.2 }];
  const before = structuredClone(b), m = readRulebookMoments(b, 270000);
  assert.deepEqual(m.sections.map(x => [x.timeMs, x.authoredBeat, x.energy]), [[20000, 40, 0.3], [40000, 80, 0.2]]);
  assert.equal(m.drops[0].energy, 0.8); assert.equal(m.drops[0].timeMs, 60000);
  assert.deepEqual(b, before);
  const timing = structuredClone(b.packages[0].package.song.timing); timing.stopSegments = [{ startBeat: 4, durationMs: 1000 }];
  const snapped = rulebookGridPoint(timing, 2500), map = createAuthoredBeatToTimelineMs(timing);
  assert.equal(snapped.authoredBeat * 4 % 1, 0); assert.equal(snapped.timeMs, map(snapped.authoredBeat));
  assert.ok(snapped.timeMs < 2000 || snapped.timeMs >= 3000, 'never interpolates inside the stop');
  b.audioManifest.musicalAnalysis.algorithmVersion = 'invented'; assert.throws(() => readRulebookMoments(b, 270000), /genuine/);
});

test('quiet current RMS overrides strong boundary change; strength is fallback only when energy bin is absent', async () => {
  const b = await fixture(), a = b.audioManifest.musicalAnalysis;
  a.sections = [20, 40, 60, 100].map(seconds => ({ id: `quiet-${seconds}`, start: { chartSeconds: seconds }, strength: 0.95 }));
  a.energy.bins = [{ start: { chartSeconds: 0 }, end: { chartSeconds: 50 }, rmsRelative: 0.2 }];
  const moments = readRulebookMoments(b, 270000);
  assert.deepEqual(moments.sections.map(m => m.energy), [0.2, 0.2, 0.95, 0.95]);
  const out = await run(b, moments);
  assert.deepEqual(angles(out.plan).slice(0, 2), [30, 30], 'strong transitions INTO calm audio must not become high-energy90 jumps');
  validate(b, out);
});

test('both lane profiles use closed v4 energy-sized jumps; start/end12 and final stretch; dense source remains immutable', async () => {
  const b = await fixture(), before = structuredClone(b);
  const moments = { sections: [moment(35, 0.2), moment(50, 0.5), moment(70, 0.9), moment(100, 0.2), moment(140, 0.5), moment(200, 0.8)], drops: [] };
  for (const lane of ['90', '360']) {
    const out = await run(b, moments, { selection: selection(lane) });
    assert.equal(out.unavailable, null); validate(b, out);
    assert.deepEqual(out.plan.initialState, { clockPosition: 12, headingDegrees: 0 });
    assert.deepEqual(angles(out.plan).slice(0, 4), [30, 60, 90, 30]);
    assert.equal(out.plan.transitions.at(-1).state.clockPosition, 12);
    assert.ok(out.plan.transitions.at(-1).cutTimeMs <= 260000);
    if (lane === '90') assert.ok(out.plan.transitions.every(cut => [9, 10, 11, 12, 1, 2, 3].includes(cut.state.clockPosition)));
    assert.ok(out.editsByPackage[0].windows.length > 0, 'dense notes did not suppress ON');
  }
  assert.deepEqual(b, before);
});

test('Flow preparation is one same-beat four-note swing before cut with real incoming pivot grace', async () => {
  const b = await fixture(), out = await run(b, { sections: [moment(30), moment(70), moment(110)], drops: [] });
  const pkg = b.packages[0].package;
  for (const [index, cut] of out.plan.transitions.entries()) {
    const w = out.windows[index]; assert.equal(cut.cueTimeMs, w.startMs); assert.ok(w.endMs >= cut.cutTimeMs + 1000);
    const additions = out.editsByPackage[0].additions.filter(add => add.chartId === pkg.charts.find(c => c.mode === 'flow').chartId && selectedPresentationSpan(add.beat, pkg, configuration).startMs >= w.startMs && selectedPresentationSpan(add.beat, pkg, configuration).endMs < cut.cutTimeMs);
    assert.equal(additions.length, 4); assert.equal(new Set(additions.map(add => add.beat.start)).size, 1);
    assert.equal(additions[0].beat.start, rulebookGridPoint(pkg.song.timing, cut.cutTimeMs - configuration.lateJudgementMs - 100, 'floor').authoredBeat);
    assert.deepEqual(['left', 'right'].map(hand => additions.filter(add => add.beat.hand === hand).length), [2, 2]);
    for (const add of additions) { const span = selectedPresentationSpan(add.beat, pkg, configuration); assert.ok(span.startMs >= w.startMs); assert.ok(span.endMs < cut.cutTimeMs); }
  }
});

test('four-note helper keeps exact native geometry and a complete two-note chain per hand', () => {
  for (const direction of ['left', 'right']) {
    const notes = createFlowTurnSwing({ direction, beat: 2.25 });
    assert.deepEqual(notes.map(n => [n.hand, n.placement]), direction === 'left'
      ? [['left', 5], ['right', 9], ['left', 4], ['right', 8]]
      : [['right', 6], ['left', 10], ['right', 7], ['left', 11]]);
    assert.ok(notes.every(n => n.type === 'note' && n.start === 2.25 && n.requiresDirection && n.angleOffset === 0 && n.direction === (direction === 'left' ? 2 : 3)));
    for (const hand of ['left', 'right']) {
      const chain = notes.filter(n => n.hand === hand).map(n => ({ cell: n.placement, direction: n.direction }));
      assert.equal(chain.length, 2);
      assert.equal(Math.floor(chain[0].cell / 4), Math.floor(chain[1].cell / 4));
      assert.equal(chain[1].cell - chain[0].cell, direction === 'left' ? -1 : 1);
    }
  }
  assert.throws(() => createFlowTurnSwing({ direction: 'up', beat: 2 }), /direction/i);
  assert.throws(() => createFlowTurnSwing({ direction: 'left', beat: -1 }), /beat/i);
});

test('an early cut at 4 s is rejected by the start floor; no turn swing is added before 30 s', async () => {
  const b = await fixture();
  const out = await run(b, { sections: [moment(4), moment(40), moment(100)], drops: [] });
  assert.equal(out.plan.transitions[0].cutTimeMs, 40000);
  assert.ok(out.editsByPackage[0].additions.every(add => add.beat.start >= 60));
  validate(b, out);
});

test('Boxing uses canonical inward hook with rest and all native timing before turn', async () => {
  const b = await fixture(), out = await run(b, { sections: [moment(30), moment(70), moment(110)], drops: [] }, { selection: selection('90', 'boxing') });
  validate(b, out);
  assert.equal(out.editsByPackage[0].additions.length, out.plan.transitions.length * b.packages[0].package.charts.filter(c => c.mode === 'boxing').length);
  for (const add of out.editsByPackage[0].additions) {
    assert.match(add.beat.type, /^hook_(left|right)$/);
    const span = selectedPresentationSpan(add.beat, b.packages[0].package, configuration);
    const w = out.windows.find(w => span.startMs >= w.startMs && span.endMs < w.endMs);
    assert.ok(w); assert.ok(span.startMs - w.startMs >= 600);
  }
});

test('pre-drop buildup uses local calm/medium RMS, final lead stays90, then holds through drop', async () => {
  const b = await fixture();
  // Source-only bins include exactly one0.6s lead; the final lead is deliberately
  // quiet to distinguish approved drop policy from local early buildup energy.
  b.audioManifest.musicalAnalysis.energy.bins = [
    { start: { sourceSeconds: 75.35 }, end: { sourceSeconds: 75.45 }, rmsRelative: .2 },
    { start: { sourceSeconds: 83.35 }, end: { sourceSeconds: 83.45 }, rmsRelative: .5 },
    { start: { sourceSeconds: 91.35 }, end: { sourceSeconds: 91.45 }, rmsRelative: .1 },
  ];
  const before = structuredClone(b), moments = { sections: [moment(20, .2), moment(160, .3), moment(200, .4)], drops: [moment(100, .95, 'drop')] };
  for (const lane of ['90', '360']) {
    const out = await run(b, moments, { selection: selection(lane) });
    const buildup = out.plan.transitions.filter(c => c.sourceCandidateId.startsWith('drop-100:build'));
    assert.equal(buildup.length, 3);
    assert.deepEqual(buildup.map(c => c.cutTimeMs), [76000, 84000, 92000]);
    assert.deepEqual(out.plan.transitions.flatMap((cut, i) => buildup.includes(cut) ? [angles(out.plan)[i]] : []), [30, 60, 90]);
    assert.ok(buildup.every(c => c.sourceCandidateKind === 'authored'));
    assert.ok(buildup.some(c => ![12, 3, 6, 9].includes(c.state.clockPosition)), 'actual early buildup reaches an intermediate bearing');
    assert.ok(out.windows.every(w => !overlap(w, { startMs: 100000, endMs: 104000 })));
    validate(b, out);
  }
  assert.deepEqual(b, before);
});

test('missing early buildup RMS never borrows the future drop peak', async () => {
  const b = await fixture();
  const out = await run(b, { sections: [moment(20), moment(160), moment(200)], drops: [moment(100, .99, 'drop')] }, { selection: selection('360') });
  const steps = angles(out.plan);
  assert.deepEqual(out.plan.transitions.flatMap((cut, i) => cut.sourceCandidateId.startsWith('drop-100:build') ? [steps[i]] : []), [30, 30, 90]);
  validate(b, out);
});

test('higher-priority full windows win, Mixed mode cannot cross preparation, long approach extends cue instead of clipping', async () => {
  const b = await fixture(); b.packages[0].package.source.spawnTiming = deriveBeatSaberSpawnTiming(120, 10, 10);
  const moments = { sections: [moment(30), moment(60), moment(90), moment(120), moment(170), moment(220)], drops: [] };
  const blocked = [{ startMs: 21000, endMs: 31000 }, { startMs: 58000, endMs: 61000 }];
  const mixedPlan = { transitions: [{ cutTimeMs: 125000, state: { mode: 'boxing' } }] };
  const out = await run(b, moments, { selection: selection('360', 'mixed'), blockedWindows: blocked, mixedPlan });
  assert.ok(out.windows.every(w => !blocked.some(span => overlap(w, span))));
  assert.ok(out.plan.transitions.every(c => c.cutTimeMs !== 30000 && c.cutTimeMs !== 60000));
  const approachAndPrelude = b.packages[0].package.source.spawnTiming.reactionTimeMs + 1000;
  assert.ok(out.plan.transitions.some(c => c.cutTimeMs - c.cueTimeMs > approachAndPrelude), 'full real approach/prelude plus native timing remains, without the removed repeated swings');
  assert.ok(out.windows.every(w => !(w.startMs <= 125000 && w.endMs >= 125000)));
  validate(b, out);
});

test('short is explicitly unavailable, lane off empty, long song with no room is unavailable rather than ON zero', async () => {
  const b = await fixture();
  const short = await run(b, { sections: [], drops: [] }, { durationMs: 10000 }); assert.match(short.unavailable, /too short/); assert.deepEqual(short.plan.transitions, []);
  assert.deepEqual((await run(b, { sections: [], drops: [] }, { selection: selection('off') })).plan.transitions, []);
  const full = await run(b, { sections: [moment(30), moment(70)], drops: [] }, { blockedWindows: [{ startMs: 0, endMs: 270000 }] });
  assert.match(full.unavailable, /No room/); assert.deepEqual(full.plan.transitions, []); assert.deepEqual(full.windows, []);
});

// cg6at 1.2.17 regression (real song 890a, 146 s, candidates=126 accepted=0 on 1.2.16):
// a long song whose every candidate fails the gates ships with lanes unavailable and logs one fallback line.
test('146 s song with 126 candidates and none accepted falls back to lanes unavailable', async () => {
  const b = await fixture();
  const sections = Array.from({ length: 126 }, (_, i) => moment(1 + i * 0.22));
  const lines = [], warn = console.warn; console.warn = line => lines.push(String(line));
  let out; try { out = await run(b, { sections, drops: [] }, { durationMs: 146000, blockedWindows: [{ startMs: 30000, endMs: 146000 }] }); } finally { console.warn = warn; }
  assert.match(out.unavailable, /No room .*accepted=0/);
  assert.deepEqual(out.plan.transitions, []); assert.deepEqual(out.windows, []);
  assert.ok(out.editsByPackage.every(edit => !edit.windows.length && !edit.additions.length), 'no authored note is cut or added');
  const logged = lines.filter(line => line.startsWith('lane-fallback ')).map(line => JSON.parse(line.slice(14)));
  assert.equal(logged.length, 1); assert.equal(logged[0].accepted, 0); assert.ok(logged[0].candidates >= 126); assert.equal(logged[0].durationMs, 146000);
});

// cg6at: no lane turn before max(30 s, first song note); 1.5 s from mode cues.
test('a section at 5 s gets no turn before 30 s', async () => {
  const b = await fixture(), out = await run(b, { sections: [moment(5, .9), moment(50), moment(90), moment(140)], drops: [] });
  assert.ok(out.plan.transitions.length >= 2);
  assert.ok(out.plan.transitions.every(c => c.cueTimeMs >= 30000 && c.cutTimeMs !== 5000));
  validate(b, out);
});

test('no turn cue before the latest first song note across difficulties', async () => {
  const b = await fixture(), pkg = b.packages[0].package, map = createAuthoredBeatToTimelineMs(pkg.song.timing);
  // A second difficulty whose first note is at 40 s decides the floor.
  const late = structuredClone(b.packages[0]);
  for (const chart of late.package.charts) chart.beats = chart.beats.filter(beat => map(beat.start) >= 40000);
  b.packages.push(late);
  const out = await run(b, { sections: [moment(33), moment(38), moment(60), moment(100), moment(140)], drops: [] });
  assert.ok(out.plan.transitions.length >= 2);
  assert.ok(out.plan.transitions.every(c => c.cueTimeMs >= 40000));
});

test('energy-peak fallback honours the start floor', async () => {
  const b = await fixture();
  // Peaks at 25 s (.99, before the floor), 45 s (.5) and 65 s (.8).
  b.audioManifest.musicalAnalysis.energy.bins = [.1, .99, .1, .5, .1, .8, .1].map((rmsRelative, i) => ({
    start: { sourceSeconds: 9.4 + i * 10 }, end: { sourceSeconds: 19.4 + i * 10 }, rmsRelative,
  }));
  const out = await run(b, { sections: [moment(265)], drops: [] });
  assert.deepEqual(out.plan.transitions.map(c => c.cutTimeMs), [45000, 65000]);
  assert.ok(out.plan.transitions.every(c => c.cueTimeMs >= 30000));
});

test('a lane cue window keeps 1.5 s from every mode cue', async () => {
  const b = await fixture();
  const mixedPlan = { transitions: [{ cueTimeMs: 123500, cutTimeMs: 125000, state: { mode: 'boxing' } }] };
  const lanes = cut => run(b, { sections: [moment(60), moment(cut), moment(180), moment(220)], drops: [] }, { selection: selection('90', 'mixed'), mixedPlan });
  // 1.0 s before the mode cue is rejected; exactly 1.5 s is allowed.
  assert.ok(!(await lanes(122.5)).plan.transitions.some(c => c.cutTimeMs === 122500));
  assert.ok((await lanes(122)).plan.transitions.some(c => c.cutTimeMs === 122000));
  for (const s of [122.5, 122, 126, 127]) {
    for (const c of (await lanes(s)).plan.transitions) {
      const mode = mixedPlan.transitions[0];
      assert.ok(mode.cueTimeMs - c.cutTimeMs >= 1500 || c.cueTimeMs - mode.cutTimeMs >= 1500, `lane ${c.cueTimeMs}-${c.cutTimeMs} too close to mode cue`);
    }
  }
});

test('first song note ignores bombs and the stream that is not playing', async () => {
  const b = await fixture(), pkg = b.packages[0].package, map = createAuthoredBeatToTimelineMs(pkg.song.timing);
  assert.ok(pkg.charts.some(c => c.mode === 'boxing'));
  // Flow plays until 125 s: its first note is at 40 s; early Boxing notes and a 3 s bomb do not count.
  const flow = pkg.charts.find(c => c.mode === 'flow');
  flow.beats = [{ start: 6, type: 'bomb', placement: 0 }, ...flow.beats.filter(beat => map(beat.start) >= 40000)];
  const mixedPlan = { transitions: [{ cueTimeMs: 123500, cutTimeMs: 125000, state: { mode: 'boxing' } }] };
  const out = await run(b, { sections: [moment(33), moment(38), moment(60), moment(100)], drops: [] }, { selection: selection('90', 'mixed'), mixedPlan });
  assert.ok(out.plan.transitions.length >= 2);
  assert.ok(out.plan.transitions.every(c => c.cueTimeMs >= 40000));
});

test('a turn needs 4 original targets in its warning on the densest difficulty; a sparser one follows', async () => {
  const b = await fixture(), map = createAuthoredBeatToTimelineMs(b.packages[0].package.song.timing);
  const moments = { sections: [moment(40), moment(60), moment(100), moment(140)], drops: [] };
  const dense = await run(b, moments), cut60 = dense.plan.transitions.find(c => c.cutTimeMs === 60000);
  assert.ok(cut60);
  // A copy trimmed to 3 targets in the 60 s warning.
  const thin = structuredClone(b.packages[0]), until = 60000 - 1100;
  for (const chart of thin.package.charts) {
    const inside = chart.beats.filter(beat => map(beat.start) >= cut60.cueTimeMs && map(beat.start) < until);
    chart.beats = chart.beats.filter(beat => !inside.slice(3).includes(beat));
  }
  // As a sparser Easy-like difficulty it does not veto the turn.
  const withEasy = structuredClone(b); withEasy.packages.push(structuredClone(thin));
  assert.ok((await run(withEasy, moments)).plan.transitions.some(c => c.cutTimeMs === 60000));
  // Made the densest Flow difficulty (extra Flow notes after the route), it does.
  const flow = thin.package.charts.find(c => c.mode === 'flow');
  flow.beats.push(...Array.from({ length: 20 }, (_, i) => ({ ...flow.beats.at(-1), start: flow.beats.at(-1).start + 0.25 * (i + 1) })));
  const withDense = structuredClone(b); withDense.packages.push(thin);
  const out = await run(withDense, moments);
  assert.ok(!out.plan.transitions.some(c => c.cutTimeMs === 60000));
  assert.ok(out.plan.transitions.length >= 2);
});

test('Boxing guards in a warning are removed by the edit, so they do not count as targets', async () => {
  const b = await fixture(), map = createAuthoredBeatToTimelineMs(b.packages[0].package.song.timing);
  const moments = { sections: [moment(40), moment(60), moment(100), moment(140)], drops: [] }, boxing = { selection: selection('90', 'boxing') };
  const cut60 = (await run(b, moments, boxing)).plan.transitions.find(c => c.cutTimeMs === 60000);
  assert.ok(cut60 && cut60.cueTimeMs + 1500 < 58000);
  // The only difficulty, so the densest: its warning holds 2 punches plus 2 guards (or, as a control, 4 punches).
  const withWarning = types => {
    const bundle = structuredClone(b), chart = bundle.packages[0].package.charts.find(c => c.mode === 'boxing');
    const { end, ...punch } = chart.beats.find(beat => /^(straight|hook|uppercut)_/.test(beat.type));
    chart.beats = chart.beats.filter(beat => map(beat.start) < cut60.cueTimeMs || map(beat.start) >= 60000);
    chart.beats.push(...types.map((type, i) => ({ ...punch, type: type ?? punch.type, start: rulebookGridPoint(b.packages[0].package.song.timing, cut60.cueTimeMs + 300 + i * 400).authoredBeat })));
    return run(bundle, moments, boxing);
  };
  assert.ok((await withWarning([null, null, null, null])).plan.transitions.some(c => c.cutTimeMs === 60000));
  assert.ok(!(await withWarning([null, null, 'guard', 'guard'])).plan.transitions.some(c => c.cutTimeMs === 60000));
});

test('the Flow warning bar comes from the densest Flow difficulty, not the one with the most Boxing hits', async () => {
  const b = await fixture(), map = createAuthoredBeatToTimelineMs(b.packages[0].package.song.timing);
  const moments = { sections: [moment(40), moment(60), moment(100), moment(140)], drops: [] };
  const cut60 = (await run(b, moments)).plan.transitions.find(c => c.cutTimeMs === 60000);
  assert.ok(cut60);
  // Thin in Flow (3 targets in the 60 s warning) but densest overall through extra Boxing hits.
  const boxy = structuredClone(b.packages[0]), until = 60000 - 1100;
  const flow = boxy.package.charts.find(c => c.mode === 'flow'), boxing = boxy.package.charts.find(c => c.mode === 'boxing');
  const inside = flow.beats.filter(beat => map(beat.start) >= cut60.cueTimeMs && map(beat.start) < until);
  flow.beats = flow.beats.filter(beat => !inside.slice(3).includes(beat));
  const punch = boxing.beats.find(beat => /^(straight|hook|uppercut)_/.test(beat.type));
  boxing.beats.push(...Array.from({ length: 200 }, (_, i) => ({ ...punch, start: punch.start + 0.25 * (i + 1) })));
  b.packages.push(boxy);
  assert.ok((await run(b, moments)).plan.transitions.some(c => c.cutTimeMs === 60000));
});
