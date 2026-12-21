// Normal conversion/annotation/export boundary. Synthetic source-only evidence.
import assert from 'node:assert/strict';
import { suite, test } from '../scripts/run-tests.js';
import { annotateMusicalVariants, collectMusicalVariantReservations } from '../src/pipeline/musical-variants.js';
import { bakeSelectedNinetyPlan, selectedMusicalConfiguration } from '../src/pipeline/selected-musical-baker.js';
import { convertDifficulty, deriveBeatSaberSpawnTiming, validateAuthoredPackage, exportConvertedPackages, createAeroWebContentAuthoringService, parseBeatMapDifficulty } from '@aerobeat/web-content-authoring';
import { createAeroContentRuntime } from '@aerobeat/web-content';
import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { selectedMusicalProfilePresetVersion } from '../src/domain/selected-musical-profile.js';
import { normalizeRecipe, generatorFingerprint, recipeConverterFingerprint, converterFingerprint, hashValue } from '../src/domain/identity.js';

const timing = { anchorMs: 0, tempoSegments: [{ startBeat: 0, bpm: 120 }], stopSegments: [], timeSignatureSegments: [{ startBeat: 0, numerator: 4, denominator: 4 }] };
const selection = (lane = '90', mode = 'flow', knees = false) => ({ profile: 'selected-v1', mode, lane, knees });
function analysis(count = 20) {
  return { schema: 'bsgen.musical-analysis', schemaVersion: 1, algorithmVersion: '1.0.0', timing: { audioLeadInSeconds: 0, beatCount: 0 },
    sections: Array.from({ length: count }, (_, index) => ({ id: `s${index}`, start: { chartSeconds: 10 + index * 10 }, strength: 1, confidence: 1, reasons: ['energy_change'] })),
    drops: [{ id: 'knee', chartSeconds: 215, sourceSeconds: 215, strength: 1, confidence: 1, reasons: ['sustained_energy_release'] }],
  };
}
async function bundle(bpm = 120, source = {}) {
  const converted = await convertDifficulty({ colorNotes: [{ start: 2, cell: 0, hand: 'left', direction: 1, angleOffset: 0, sourceIndex: 0 }], bombNotes: [], obstacles: [], sliders: [], burstSliders: [], ...source }, {
    difficulty: 'Hard', songToken: 'selected-normal', songName: 'Synthetic selected normal', bpm, noteJumpMovementSpeed: 10, noteJumpStartBeatOffset: 1,
    spawnTiming: deriveBeatSaberSpawnTiming(bpm, 10, 1), sourceProvider: 'synthetic', sourceId: 'selected-normal', sourceVersionHash: 'test-v1',
    sourceInfoFormat: 'v2', sourceInfoVersion: '2.1.0', sourceInfoHash: `sha256:${'7'.repeat(64)}`, sourceDifficultyPath: 'Hard.dat',
    sourceBeatmapFormat: 'v3', sourceBeatmapVersion: '3.3.0', sourceDifficultyHash: `sha256:${'7'.repeat(64)}`, notePalette: null,
  });
  const pkg = structuredClone(converted.package); pkg.song.durationSec = 240;
  const checked = await validateAuthoredPackage(pkg); assert.equal(checked.valid, true);
  return { schema: 'aerobeat/generated-converted-charts', version: 1, songFilename: 'song.ogg', packages: [{ difficulty: 'Hard', packageId: pkg.packageId, package: pkg, packageHash: checked.packageHash }],
    audioManifest: { sourceDurationSeconds: 240, edits: { leadSeconds: 0 }, musicalAnalysis: analysis() } };
}

import { annotateScorePackage } from '../src/pipeline/score-package.js';

suite('normal selected musical baker');
test('score counts travel outside the authored package for base and selected conversions', async () => {
  for (const profile of [undefined, selection('90', 'mixed', true), selection('off', 'boxing')]) {
    const converted = await bundle();
    await annotateScorePackage(converted, profile);
    const [entry] = JSON.parse(JSON.stringify(converted)).packages;
    for (const input of ['xr', 'camera']) {
      assert.equal(entry.scoreMetadata[input].forward, 1);
      assert.ok(Number.isInteger(entry.scoreMetadata[input].selected));
      if (!profile) {
        assert.equal(entry.scoreMetadata[input].selected, 1);
        assert.equal(entry.scoreMetadata.boxing[input].forward, 1);
        assert.ok(Number.isInteger(entry.scoreMetadata.boxing[input].selected));
      } else assert.equal(entry.scoreMetadata.boxing, undefined);
    }
    assert.equal((await validateAuthoredPackage(entry.package)).packageHash, entry.packageHash);
  }
});
test('window preset1.1 invalidates natural final families without changing analyzed raw generator identity', async () => {
  const base = { bsgenVersion: 'fixture', weightsHash: 'a'.repeat(64), stars: [3], musicalAnalysisVersion: '1.0.0' };
  const selected = normalizeRecipe({ ...base, musicalVariants: selection('90', 'flow', true) });
  assert.equal(generatorFingerprint(selected), generatorFingerprint(normalizeRecipe(base)));
  const converter = { converterVersion: 'selected-window-test', profileHash: 'original-normal-converter' };
  const oldNatural = converterFingerprint({ ...converter, profileHash: hashValue({ baseProfileHash: converter.profileHash, selectedMusicalProfilePresetVersion: '1.0.0', selection: selected.musicalVariants }) });
  assert.equal(selectedMusicalProfilePresetVersion, '1.1.0');
  assert.notEqual(recipeConverterFingerprint(converter, selected), oldNatural, 'old1.0natural-derived chart key must not be reused');
});
test('genuine90 reuses canonical candidate timing, preserves closed full excursions and omits unmatched tail', async () => {
  const config = selectedMusicalConfiguration(selection());
  const plan = bakeSelectedNinetyPlan({ analysis: analysis(5), timing, durationMs: 60000, occupiedIntervalsMs: [], policy: { ...config.policy, cueLeadMs: 4500 } });
  assert.deepEqual(plan.transitions.map((cut) => cut.state.clockPosition), [3, 12, 9, 12]);
  assert.deepEqual(plan.transitions.map((cut) => cut.cutTimeMs), [10000, 20000, 30000, 40000]);
  assert.ok(plan.transitions.every((cut) => cut.cutTimeMs - cut.cueTimeMs === 4500));
  assert.equal(plan.variant, 'lane-turns');
  const conflict = bakeSelectedNinetyPlan({ analysis: analysis(5), timing, durationMs: 60000, occupiedIntervalsMs: [{ startMs: 6000, endMs: 9000 }], policy: { ...config.policy, cueLeadMs: 4500 } });
  assert.equal(conflict.transitions[0].cutTimeMs, 20000, 'natural4500 warning conflict omits the10s candidate; never shortens to600');
  assert.ok(conflict.transitions.every((cut) => cut.cutTimeMs - cut.cueTimeMs === 4500));
});
test('no90 pair or no360 circuit is a valid closed NEGATIVE result, never fatal or partial positive', async () => {
  for (const [lane, count] of [['90', 1], ['360', 11]]) {
    const b = await bundle(), ordinary = structuredClone(b.packages); b.audioManifest.musicalAnalysis = { ...analysis(count), drops: [] };
    await annotateMusicalVariants(b, selection(lane));
    assert.equal(b.musicalVariants.schemaVersion, lane === '90' ? 4 : 3);
    assert.equal(b.musicalVariants.plans[0].variant, lane === '90' ? 'lane-turns' : 'full-circle');
    assert.deepEqual(b.musicalVariants.plans[0].transitions, []);
    assert.deepEqual(b.packages, ordinary);
  }
});
test('normal full-circle stays v3 twelve30/end12,90 uses v4 actual90; raw ordinary/audio remain exact', async () => {
  for (const lane of ['90', '360']) {
    const b = await bundle(lane === '90' ? 300 : 120), rawBase = b.packages, before = structuredClone(b);
    await annotateMusicalVariants(b, selection(lane));
    const a = b.musicalVariants, route = a.plans.at(-1);
    assert.equal(a.schemaVersion, lane === '90' ? 4 : 3);
    assert.equal(route.variant, lane === '90' ? 'lane-turns' : 'full-circle');
    assert.ok(route.transitions.length >= (lane === '90' ? 2 : 12));
    let heading = 0;
    for (const cut of route.transitions) { const angle = (cut.state.headingDegrees - heading + 540) % 360 - 180; assert.equal(Math.abs(angle), lane === '90' ? 90 : 30); assert.equal(cut.cutTimeMs - cut.cueTimeMs, lane === '90' ? 4500 : 600); heading = cut.state.headingDegrees; }
    assert.equal(a.policy.recoveryMs, lane === '90' ? 2500 : 500, '360 retains existing ordinary recovery, no big-turn grace');
    assert.equal(heading, 0); assert.ok(route.transitions.at(-1).cutTimeMs < a.durationMs);
    assert.deepEqual(rawBase, before.packages, 'immutable analyzed base is never edited'); assert.deepEqual(b.audioManifest, before.audioManifest);
    if (lane === '90') assert.notEqual(b.packages[0].packageHash, before.packages[0].packageHash, 'big preparation is a changed final family');
    else assert.deepEqual(b.packages, before.packages, 'ordinary30 route has no special window');
    assert.equal(Object.hasOwn(a, 'kneePlans'), false);
  }
});
test('Mixed and all knee profiles coexist with both lane routes; full phases win and KneeOFF omits them', async () => {
  for (const lane of ['90', '360']) {
    const b = await bundle(); await annotateMusicalVariants(b, selection(lane, 'mixed', true));
    const a = b.musicalVariants;
    assert.deepEqual(a.plans.map((p) => p.variant), ['mixed', lane === '90' ? 'lane-turns' : 'full-circle']);
    assert.ok(a.plans.every((p) => p.transitions.length > 0));
    assert.deepEqual(a.kneePlans.map((p) => p.hands), [['left'], ['left', 'right'], ['right']]);
    for (const plan of a.kneePlans) {
      assert.equal(plan.cues.length, 1);
      assert.deepEqual(plan.cues[0].phases, { prepareStartMs: 211800, holdStartMs: 213800, descentStartMs: 214400, contactMs: 215000, recoveryEndMs: 215800 });
      for (const span of plan.reservations) for (const global of a.plans) for (const cut of global.transitions) assert.ok(cut.cueTimeMs > span.endMs || cut.cutTimeMs + a.policy.recoveryMs < span.startMs);
    }
    const off = await bundle(); await annotateMusicalVariants(off, selection(lane, 'mixed', false)); assert.equal(Object.hasOwn(off.musicalVariants, 'kneePlans'), false);
  }
});
test('lane off remains off and absent choreography retains ordinary transport', async () => {
  const b = await bundle(), before = structuredClone(b); await annotateMusicalVariants(b, selection('off', 'boxing', false)); assert.deepEqual(b, before);
  await annotateMusicalVariants(b, selection('off', 'mixed', true)); assert.deepEqual(b.musicalVariants.plans.map((p) => p.variant), ['mixed']);
  for (const mode of ['flow', 'boxing']) {
    const kneeOnly = await bundle(); await annotateMusicalVariants(kneeOnly, selection('off', mode, true));
    assert.equal(kneeOnly.musicalVariants.schemaVersion, 3);
    assert.deepEqual(kneeOnly.musicalVariants.plans, [{ variant: 'full-circle', cueDurationMs: 600, initialState: { clockPosition: 12, headingDegrees: 0 }, transitions: [] }]);
    assert.deepEqual(kneeOnly.musicalVariants.kneePlans.map((plan) => plan.cues.length), [1, 1, 1]);
  }
});
test('selected collection includes actual normal sky prelude and native/body spans without changing legacy collection', async () => {
  const b = await bundle(), config = selectedMusicalConfiguration(selection());
  // Isolate the normal collector's real timed body/held-event path, as existing
  // musical-knee-hook collector tests do; not a runtime culling simulation.
  b.packages[0].package.charts = [{ chartId: 'ordinary-held', beats: [{ start: 40, end: 44, hand: 'left' }] }, { chartId: 'body', beats: [{ start: 60, end: 64, type: 'obstacle' }] }];
  const before = structuredClone(b);
  const old = collectMusicalVariantReservations(b, config);
  const selected = collectMusicalVariantReservations(b, config, { presentationPreludeMs: 1000, nativeEarlyMs: 180 });
  assert.equal(selected.occupiedIntervalsMs[0].startMs, old.occupiedIntervalsMs[0].startMs - 1000);
  assert.equal(selected.occupiedIntervalsMs[0].endMs, 23000);
  assert.deepEqual(selected.handActivityIntervalsMs[1].hands, ['left', 'right']);
  assert.equal(selected.handActivityIntervalsMs[1].endMs, 33000);
  assert.deepEqual(b, before);
});
test('actual public export/service storage/content closed load/reload preserve selected90,normal360,joint knees and knee-only carrier', async () => {
  for (const [profile, count] of [[selection('90', 'mixed', true), 20], [selection('360', 'mixed', true), 20], [selection('off', 'flow', true), 20], [selection('off', 'boxing', true), 20], [selection('360', 'mixed', true), 5]]) {
    const b = await bundle(); b.audioManifest.musicalAnalysis = analysis(count); await annotateMusicalVariants(b, profile);
    if (count === 5) { assert.deepEqual(b.musicalVariants.plans.at(-1).transitions, []); assert.ok(b.musicalVariants.plans[0].transitions.length > 0); }
    const song = new TextEncoder().encode('Synthetic local transport bytes, not music');
    const [exported] = await exportConvertedPackages({ bundle: b, song });
    const authoring = createAeroWebContentAuthoringService(), content = createAeroContentRuntime({ persistenceResolver: authoring });
    try {
      const imported = await authoring.importPackage(exported.bytes), handle = imported.defaultPackage.handle;
      await content.loadPersistenceHandle(handle);
      assert.equal(content.getSnapshot().state, 'ready');
      const loaded = content.getMusicalVariants();
      assert.deepEqual(JSON.parse(JSON.stringify(loaded.plans)), b.musicalVariants.plans);
      assert.deepEqual(JSON.parse(JSON.stringify(loaded.kneePlans)), b.musicalVariants.kneePlans);
      assert.ok(Object.isFrozen(loaded)); await content.reload();
      assert.deepEqual(JSON.parse(JSON.stringify(content.getMusicalVariants())), JSON.parse(JSON.stringify(loaded)));
      assert.deepEqual((await authoring.exportPackage(handle)).bytes, exported.bytes);
    } finally { content.destroy(); authoring.destroy(); }
  }
});

test('bounded Flow windows emit exact four-pair signs, preserve full knees/outside events and rehash real score identity', async () => {
  assert.equal(selectedMusicalProfilePresetVersion, '1.1.0');
  const notes = [20, 32, 34, 36, 42, 49, 54, 58, 65, 250].map((start, sourceIndex) => ({ start, cell: 0, hand: 'left', direction: 1, angleOffset: 0, sourceIndex }));
  const b = await bundle(300, { colorNotes: notes });
  b.audioManifest.musicalAnalysis = { ...analysis(2), drops: [{ ...analysis().drops[0], id: 'window-knee', sourceSeconds: 30, chartSeconds: 30 }] };
  const original = b.packages, before = structuredClone(b), kneeOnly = structuredClone(b);
  await annotateMusicalVariants(kneeOnly, selection('off', 'flow', true));
  await annotateMusicalVariants(b, selection('90', 'flow', true));
  assert.deepEqual(original, before.packages, 'raw analyzed base object/bytes are immutable');
  assert.deepEqual(b.audioManifest, before.audioManifest);
  assert.deepEqual(b.musicalVariants.kneePlans, kneeOnly.musicalVariants.kneePlans, 'all included full phases are retained EXACTLY, not rebaked after thinning');
  assert.deepEqual(b.musicalVariants.kneePlans.map(plan => plan.cues.length), [1, 1, 1]);
  const route = b.musicalVariants.plans[0]; assert.equal(route.transitions.length, 2);
  const pkg = b.packages[0].package, map = createAuthoredBeatToTimelineMs(pkg.song.timing);
  const flow = pkg.charts.find(chart => chart.mode === 'flow'), oldFlow = before.packages[0].package.charts.find(chart => chart.mode === 'flow');
  const added = pkg.conversionTrace.flow[0].events.filter(event => event.result.action === 'emit' && event.result.reason?.startsWith('selected-v1')).map(event => event.result.beat);
  assert.equal(added.length, 16);
  const expected = [
    [['right', 6], ['left', 10], ['right', 7], ['left', 11], ['right', 6], ['left', 10], ['right', 7], ['left', 11]],
    [['left', 5], ['right', 9], ['left', 4], ['right', 8], ['left', 5], ['right', 9], ['left', 4], ['right', 8]],
  ];
  for (const [index, cut] of route.transitions.entries()) {
    const prep = added.slice(index * 8, index * 8 + 8);
    assert.deepEqual(prep.map(beat => [beat.hand, beat.placement]), expected[index]);
    assert.ok(prep.every(beat => beat.direction === (index === 0 ? 3 : 2)));
    assert.equal(prep[2].start - prep[0].start, 2, 'two MUSICAL beats, not an invented1180ms inter-note gate');
    assert.ok((map(prep[2].start) - map(prep[0].start)) < 1180);
    for (const beat of flow.beats) {
      const center = map(beat.start);
      assert.ok(cut.cutTimeMs < center - 180 || cut.cutTimeMs > map(beat.end ?? beat.start) + 1000, 'actual native CUT exclusion remains inclusive and intact');
    }
    for (const beat of prep) {
      assert.ok(map(beat.start) - pkg.source.spawnTiming.reactionTimeMs - 1000 >= cut.cueTimeMs);
      assert.ok(map(beat.start) + 1000 < cut.cutTimeMs);
    }
  }
  for (const start of [20, 250]) assert.ok(flow.beats.some(beat => JSON.stringify(beat) === JSON.stringify(oldFlow.beats.find(item => item.start === start))), 'outside-window ordinary event stays exact');
  assert.equal(flow.beats.some(beat => beat.start === 65), false, 'incoming center13s is removed because1000sky+reaction is visible during12.5s grace');
  assert.deepEqual(pkg.charts.filter(chart => chart.mode === 'boxing'), before.packages[0].package.charts.filter(chart => chart.mode === 'boxing'), 'unselected-mode charts unchanged');
  assert.notEqual(b.packages[0].packageHash, before.packages[0].packageHash);
  const authoring = createAeroWebContentAuthoringService(), content = createAeroContentRuntime({ persistenceResolver: authoring });
  try {
    const song = new TextEncoder().encode('synthetic selected window transport');
    const [baseBytes] = await exportConvertedPackages({ bundle: before, song });
    const [windowBytes] = await exportConvertedPackages({ bundle: b, song });
    const baseImport = await authoring.importPackage(baseBytes.bytes); await content.loadPersistenceHandle(baseImport.defaultPackage.handle);
    const originalScore = content.getSnapshot().selectedVariant.scoreIdentityHash;
    assert.match(originalScore.value, /^[0-9a-f]{64}$/);
    const finalImport = await authoring.importPackage(windowBytes.bytes); await content.loadPersistenceHandle(finalImport.defaultPackage.handle);
    const finalScore = content.getSnapshot().selectedVariant.scoreIdentityHash;
    assert.match(finalScore.value, /^[0-9a-f]{64}$/);
    assert.notEqual(finalScore.value, originalScore.value, 'actual normal score hash VALUE changes, not just wrapper-object identity');
    assert.deepEqual(JSON.parse(JSON.stringify(content.getMusicalVariants().kneePlans)), b.musicalVariants.kneePlans);
    await content.reload(); assert.equal(content.getSnapshot().state, 'ready');
  } finally { content.destroy(); authoring.destroy(); }
});

test('bounded Boxing windows use600ms breath and canonical opposite hooks; no outside-window rewriting', async () => {
  const b = await bundle(120, { colorNotes: [2, 12, 20, 32, 45, 80].map((start, sourceIndex) => ({ start, cell: 0, hand: 'left', direction: 1, angleOffset: 0, sourceIndex })) });
  b.audioManifest.musicalAnalysis = { ...analysis(2), drops: [] };
  const before = structuredClone(b); await annotateMusicalVariants(b, selection('90', 'boxing', false));
  const pkg = b.packages[0].package, map = createAuthoredBeatToTimelineMs(pkg.song.timing), route = b.musicalVariants.plans[0];
  assert.equal(route.transitions.length, 2);
  for (const chart of pkg.charts.filter(chart => chart.mode === 'boxing')) {
    const hooks = chart.beats.filter(beat => beat.eventId.startsWith('selected-turn:'));
    assert.deepEqual(hooks.map(beat => beat.type), ['hook_left', 'hook_right']);
    assert.deepEqual(hooks.map(beat => beat.spatialTarget.targetCell % 4), [1, 2]);
    assert.deepEqual(hooks.map(beat => [beat.spatialTarget.sourceCell, beat.spatialTarget.entryDirection]), [[-1, 'right'], [-1, 'left']]);
    hooks.forEach((beat, index) => {
      const visible = map(beat.start) - pkg.source.spawnTiming.reactionTimeMs - 1000;
      assert.ok(visible - 600 >= route.transitions[index].cueTimeMs);
      assert.ok(map(beat.start) + 1000 < route.transitions[index].cutTimeMs);
    });
    for (const start of [2, 80]) assert.deepEqual(chart.beats.find(beat => beat.start === start), before.packages[0].package.charts.find(old => old.chartId === chart.chartId).beats.find(beat => beat.start === start));
  }
  assert.deepEqual(pkg.charts.find(chart => chart.mode === 'flow'), before.packages[0].package.charts.find(chart => chart.mode === 'flow'));
});

test('body, partial held activity and tempo-unfit preparation return valid negative availability without erasing protection', async () => {
  const body = parseBeatMapDifficulty(JSON.stringify({ version: '3.3.0', colorNotes: [{ b: 2, x: 0, y: 0, c: 0, d: 1 }], obstacles: [{ b: 45, d: 10, x: 0, y: 0, w: 1, h: 3 }] }), 'v3');
  for (const [bpm, source] of [[120, {}], [300, { sliders: [{ start: 20, end: 80, cell: 0, tailCell: 1, hand: 'left', direction: 1, tailDirection: 1, headCurveMultiplier: 1, tailCurveMultiplier: 1, midAnchorMode: 0 }] }], [300, body]]) {
    const b = await bundle(bpm, source);
    b.audioManifest.musicalAnalysis = { ...analysis(2), drops: [] };
    const before = structuredClone(b.packages); await annotateMusicalVariants(b, selection('90', 'flow', false));
    assert.deepEqual(b.musicalVariants.plans[0].transitions, []);
    assert.deepEqual(b.packages, before, 'unsafe window never erases protected/outside held events or invents a return');
  }
});
