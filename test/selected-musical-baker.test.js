// Normal conversion/annotation/export boundary. Synthetic source-only evidence.
import assert from 'node:assert/strict';
import { suite, test } from '../scripts/run-tests.js';
import { annotateMusicalVariants, collectMusicalVariantReservations } from '../src/pipeline/musical-variants.js';
import { bakeSelectedNinetyPlan, selectedMusicalConfiguration } from '../src/pipeline/selected-musical-baker.js';
import { convertDifficulty, deriveBeatSaberSpawnTiming, validateAuthoredPackage, exportConvertedPackages, createAeroWebContentAuthoringService } from '@aerobeat/web-content-authoring';
import { createAeroContentRuntime } from '@aerobeat/web-content';

const timing = { anchorMs: 0, tempoSegments: [{ startBeat: 0, bpm: 120 }], stopSegments: [], timeSignatureSegments: [{ startBeat: 0, numerator: 4, denominator: 4 }] };
const selection = (lane = '90', mode = 'flow', knees = false) => ({ profile: 'selected-v1', mode, lane, knees });
function analysis(count = 20) {
  return { schema: 'bsgen.musical-analysis', schemaVersion: 1, algorithmVersion: '1.0.0', timing: { audioLeadInSeconds: 0, beatCount: 0 },
    sections: Array.from({ length: count }, (_, index) => ({ id: `s${index}`, start: { chartSeconds: 10 + index * 10 }, strength: 1, confidence: 1, reasons: ['energy_change'] })),
    drops: [{ id: 'knee', chartSeconds: 215, sourceSeconds: 215, strength: 1, confidence: 1, reasons: ['sustained_energy_release'] }],
  };
}
async function bundle() {
  const converted = await convertDifficulty({ colorNotes: [{ start: 2, cell: 0, hand: 'left', direction: 1, angleOffset: 0, sourceIndex: 0 }], bombNotes: [], obstacles: [], sliders: [], burstSliders: [] }, {
    difficulty: 'Hard', songToken: 'selected-normal', songName: 'Synthetic selected normal', bpm: 120, noteJumpMovementSpeed: 10, noteJumpStartBeatOffset: 1,
    spawnTiming: deriveBeatSaberSpawnTiming(120, 10, 1), sourceProvider: 'synthetic', sourceId: 'selected-normal', sourceVersionHash: 'test-v1',
    sourceInfoFormat: 'v2', sourceInfoVersion: '2.1.0', sourceInfoHash: `sha256:${'7'.repeat(64)}`, sourceDifficultyPath: 'Hard.dat',
    sourceBeatmapFormat: 'v3', sourceBeatmapVersion: '3.3.0', sourceDifficultyHash: `sha256:${'7'.repeat(64)}`, notePalette: null,
  });
  const pkg = structuredClone(converted.package); pkg.song.durationSec = 240;
  const checked = await validateAuthoredPackage(pkg); assert.equal(checked.valid, true);
  return { schema: 'aerobeat/generated-converted-charts', version: 1, songFilename: 'song.ogg', packages: [{ difficulty: 'Hard', packageId: pkg.packageId, package: pkg, packageHash: checked.packageHash }],
    audioManifest: { sourceDurationSeconds: 240, edits: { leadSeconds: 0 }, musicalAnalysis: analysis() } };
}

suite('normal selected musical baker');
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
    const b = await bundle(), before = structuredClone(b);
    await annotateMusicalVariants(b, selection(lane));
    const a = b.musicalVariants, route = a.plans.at(-1);
    assert.equal(a.schemaVersion, lane === '90' ? 4 : 3);
    assert.equal(route.variant, lane === '90' ? 'lane-turns' : 'full-circle');
    assert.ok(route.transitions.length >= (lane === '90' ? 2 : 12));
    let heading = 0;
    for (const cut of route.transitions) { const angle = (cut.state.headingDegrees - heading + 540) % 360 - 180; assert.equal(Math.abs(angle), lane === '90' ? 90 : 30); assert.equal(cut.cutTimeMs - cut.cueTimeMs, lane === '90' ? 4500 : 600); heading = cut.state.headingDegrees; }
    assert.equal(a.policy.recoveryMs, lane === '90' ? 2500 : 500, '360 retains existing ordinary recovery, no big-turn grace');
    assert.equal(heading, 0); assert.ok(route.transitions.at(-1).cutTimeMs < a.durationMs);
    assert.deepEqual(b.packages, before.packages); assert.deepEqual(b.audioManifest, before.audioManifest);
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
