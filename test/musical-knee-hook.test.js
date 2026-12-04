// Synthetic source regressions, not acoustic, device or installed acceptance.
import assert from 'node:assert/strict';
import { suite, test } from '../scripts/run-tests.js';
import { annotateMusicalVariants, collectMusicalVariantReservations } from '../src/pipeline/musical-variants.js';
import { normalizeMusicalVariants } from '../src/domain/musical-variants.js';
import { generatorFingerprint, normalizeRecipe } from '../src/domain/identity.js';
import { convertDifficulty, deriveBeatSaberSpawnTiming, validateAuthoredPackage } from '@aerobeat/web-content-authoring';
import { bakeMusicalKneePlan } from '@aerobeat/web-content-authoring/musical-variant-planner';

const durations = { prepareMs: 2000, holdMs: 600, descentMs: 600, recoveryMs: 800 };
const profiles = [['left'], ['left', 'right'], ['right']];
const selection = () => ({ version: '2.0.0', variants: ['ninety'],
  policy: { cueLeadMs: 500, recoveryMs: 500, maximumShiftMs: 0, minimumSpacingMs: 1000, beatStep: 0.25 },
  lateJudgementMs: 1000, activityIntervalsMs: [], knees: { profiles: structuredClone(profiles), durations: { ...durations } } });
const analysis = (times = [20.317, 30.317]) => ({ schema: 'bsgen.musical-analysis', schemaVersion: 1, algorithmVersion: '1.0.0',
  timing: { audioLeadInSeconds: 0.3, beatCount: 0 }, sections: [], drops: times.map((s, i) => ({ id: `drop-${i}`, sourceSeconds: s - 0.3, chartSeconds: s, beat: null, strength: 0.8, confidence: 0.7, reasons: ['sustained_energy_release'] })) });
async function bundle() {
  const packages = [];
  for (const difficulty of ['Hard', 'Expert']) {
    const result = await convertDifficulty({ colorNotes: [{ start: 1, cell: 0, hand: 'left', direction: 1, angleOffset: 0, sourceIndex: 0 }], bombNotes: [], obstacles: [], sliders: [], burstSliders: [] }, {
      difficulty, songToken: 'knee-hook', songName: 'Synthetic knee hook', bpm: 120, noteJumpMovementSpeed: 10, noteJumpStartBeatOffset: 1,
      spawnTiming: deriveBeatSaberSpawnTiming(120, 10, 1), sourceProvider: 'synthetic', sourceId: 'knee-hook', sourceVersionHash: 'test-v1',
      sourceInfoFormat: 'v2', sourceInfoVersion: '2.1.0', sourceInfoHash: `sha256:${'7'.repeat(64)}`, sourceDifficultyPath: `${difficulty}.dat`,
      sourceBeatmapFormat: 'v3', sourceBeatmapVersion: '3.3.0', sourceDifficultyHash: `sha256:${'7'.repeat(64)}`, notePalette: null,
    });
    const pkg = structuredClone(result.package);
    pkg.song.durationSec = 100;
    const checked = await validateAuthoredPackage(pkg);
    assert.equal(checked.valid, true);
    packages.push({ difficulty, packageId: pkg.packageId, packageHash: checked.packageHash, package: pkg });
  }
  return { packages, audioManifest: { sourceDurationSeconds: 100, edits: { leadSeconds: 0.3 }, musicalAnalysis: analysis() } };
}

suite('configured v2 knee hook');
test('all profiles share explicit phases and calibrated reach; contact lead is applied once; ordinary packages unchanged', async () => {
  const b = await bundle(), before = structuredClone(b.packages);
  await annotateMusicalVariants(b, selection());
  assert.deepEqual(b.packages, before);
  const a = b.musicalVariants;
  assert.equal(a.schemaVersion, 2); assert.equal(a.plannerVersion, '2.0.0');
  assert.deepEqual(a.kneePlans.map(p => p.hands), profiles);
  for (const p of a.kneePlans) {
    assert.deepEqual(p.durations, durations); assert.equal(p.cues.length, 2);
    const t = 20.317 * 1000;
    assert.deepEqual(p.cues[0].phases, { prepareStartMs: t - 3200, holdStartMs: t - 1200, descentStartMs: t - 600, contactMs: t, recoveryEndMs: t + 800 });
    assert.deepEqual(p.cues[0].placement, { kind: 'calibrated_upper_reach', side: p.hands[0] });
    assert.equal(p.reservations[0].startMs, t - 3200); assert.equal(p.reservations[0].endMs, t + 800);
  }
  assert.deepEqual(a.kneePlans[1].cues.map(c => c.endpointSide), ['left', 'right']);
  // Seated deliberately has no timing/reach variant in trusted configuration.
  const seated = await bundle(); await annotateMusicalVariants(seated, selection());
  assert.deepEqual(seated.musicalVariants.kneePlans, a.kneePlans);
});
test('union includes other bound package/chart full approach and end; only involved hands conflict', async () => {
  const b = await bundle();
  // Synthetic collector geometry isolates a right-hand span ONLY in the second
  // bound difficulty/variant. Contact 20s is clear, but preparation is occupied.
  b.packages[0].package.charts = [{ chartId: 'selected', beats: [] }];
  b.packages[1].package.charts = [{ chartId: 'other-variant', beats: [{ start: 35, end: 36, hand: 'right', type: 'arc' }] }];
  const before = structuredClone(b);
  const r = collectMusicalVariantReservations(b, selection());
  assert.equal(r.chartBindings.length, 2);
  assert.equal(r.handActivityIntervalsMs.length, 1);
  assert.ok(r.handActivityIntervalsMs[0].startMs < 17500);
  assert.equal(r.handActivityIntervalsMs[0].endMs, 19000);
  for (const hands of profiles) {
    const p = bakeMusicalKneePlan({ analysis: analysis([20]), durationMs: 100000, hands, durations, handActivityIntervalsMs: r.handActivityIntervalsMs });
    assert.equal(p.cues.length, hands.includes('right') ? 0 : 1);
  }
  assert.deepEqual(b, before);
});
test('global scheduled activity and actual selected transitions occupy both hands', async () => {
  const b = await bundle(), s = selection(); s.activityIntervalsMs = [{ startMs: 31000, endMs: 32000 }];
  await annotateMusicalVariants(b, s);
  assert.deepEqual(b.musicalVariants.kneePlans.map(p => p.cues.length), [1, 1, 1], 'recovery-only overlap omitted');
  const global = await bundle(); global.audioManifest.musicalAnalysis = analysis([20, 30]);
  const mixed = selection(); mixed.variants = ['mixed'];
  await annotateMusicalVariants(global, mixed);
  assert.ok(global.musicalVariants.plans[0].transitions.length > 0);
  assert.deepEqual(global.musicalVariants.kneePlans.map(p => p.cues.length), [0, 0, 0]);
});
test('no drops and unsafe/out-of-song drops omit knees without dropping ordinary notes', async () => {
  for (const times of [[], [1, 99.9, 101]]) {
    const b = await bundle(), before = structuredClone(b.packages); b.audioManifest.musicalAnalysis = analysis(times);
    await annotateMusicalVariants(b, selection());
    assert.deepEqual(b.musicalVariants.kneePlans.map(p => p.cues.length), [0, 0, 0]);
    assert.deepEqual(b.packages, before);
  }
});
test('trusted phase tuning changes normal hook output and existing generation identity, not converter identity', async () => {
  const a = selection(), tuned = selection(); tuned.knees.durations.prepareMs = 2500;
  const x = await bundle(), y = await bundle(); await annotateMusicalVariants(x, a); await annotateMusicalVariants(y, tuned);
  assert.equal(x.musicalVariants.kneePlans[0].cues[0].phases.prepareStartMs - y.musicalVariants.kneePlans[0].cues[0].phases.prepareStartMs, 500);
  assert.equal(x.musicalVariants.kneePlans[0].cues[0].phases.contactMs, y.musicalVariants.kneePlans[0].cues[0].phases.contactMs);
  const recipe = s => normalizeRecipe({ bsgenVersion: 'test', weightsHash: 'test', musicalAnalysisVersion: '1.0.0', musicalVariants: s });
  assert.notEqual(generatorFingerprint(recipe(a)), generatorFingerprint(recipe(tuned)));
  for (const key of Object.keys(durations)) { const bad = selection(); bad.knees.durations[key] = 0; assert.throws(() => normalizeMusicalVariants(bad)); }
  const missing = selection(); delete missing.knees; assert.throws(() => normalizeMusicalVariants(missing));
});
test('finish-forward runs through normal hook: complete four/twelve cycles only, Mixed unchanged, cuts strictly preduration with zero recovery', async () => {
  const b = await bundle(); b.audioManifest.musicalAnalysis = analysis(Array.from({ length: 13 }, (_, i) => 10 + i * 3));
  const s = selection(); s.variants = ['mixed', 'ninety', 'full-circle']; s.policy.recoveryMs = 0;
  await annotateMusicalVariants(b, s);
  assert.deepEqual(b.musicalVariants.plans.map(p => p.transitions.length), [13, 12, 12]);
  for (const p of b.musicalVariants.plans.slice(1)) { assert.deepEqual(p.transitions.at(-1).state, { clockPosition: 12, headingDegrees: 0 }); assert.ok(p.transitions.every(t => t.cutTimeMs < b.musicalVariants.durationMs)); }
  const endpoint = await bundle(); endpoint.audioManifest.musicalAnalysis = analysis([91, 94, 97, 100]);
  await annotateMusicalVariants(endpoint, s);
  assert.deepEqual(endpoint.musicalVariants.plans.map(p => p.transitions.length), [4, 0, 0], 'an endpoint cut cannot complete a directional cycle, even with recovery zero');
});
