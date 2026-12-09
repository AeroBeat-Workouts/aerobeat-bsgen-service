// Synthetic source regressions, not acoustic, device or installed acceptance.
import assert from 'node:assert/strict';
import { suite, test } from '../scripts/run-tests.js';
import { annotateMusicalVariants, collectMusicalVariantReservations } from '../src/pipeline/musical-variants.js';
import { normalizeMusicalVariants, musicalTransitionCueDurationsMs } from '../src/domain/musical-variants.js';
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
async function bundle(notesByDifficulty = {}, slidersByDifficulty = {}) {
  const packages = [];
  for (const difficulty of ['Hard', 'Expert']) {
    const result = await convertDifficulty({ colorNotes: notesByDifficulty[difficulty] ?? [{ start: 1, cell: 0, hand: 'left', direction: 1, angleOffset: 0, sourceIndex: 0 }], bombNotes: [], obstacles: [], sliders: slidersByDifficulty[difficulty] ?? [], burstSliders: [] }, {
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
test('supplied global activity blocks both hands; approved knee priority makes generated globals yield', async () => {
  const b = await bundle(), s = selection(); s.activityIntervalsMs = [{ startMs: 31000, endMs: 32000 }];
  await annotateMusicalVariants(b, s);
  assert.deepEqual(b.musicalVariants.kneePlans.map(p => p.cues.length), [1, 1, 1], 'recovery-only overlap omitted');
  const global = await bundle(); global.audioManifest.musicalAnalysis = analysis([20, 30]);
  const mixed = selection(); mixed.variants = ['mixed'];
  await annotateMusicalVariants(global, mixed);
  assert.equal(global.musicalVariants.plans[0].transitions.length, 0);
  assert.deepEqual(global.musicalVariants.kneePlans.map(p => p.cues.length), [2, 2, 2]);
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
test('v1 finish-forward stays exact through normal hook: complete four/twelve cycles only and cuts strictly preduration with zero recovery', async () => {
  const b = await bundle(); b.audioManifest.musicalAnalysis = analysis(Array.from({ length: 13 }, (_, i) => 10 + i * 3));
  const s = selection(); s.version = '1.0.0'; delete s.knees;
  s.variants = ['mixed', 'ninety', 'full-circle']; s.policy.recoveryMs = 0;
  await annotateMusicalVariants(b, s);
  assert.deepEqual(b.musicalVariants.plans.map(p => p.transitions.length), [13, 12, 12]);
  for (const p of b.musicalVariants.plans.slice(1)) { assert.deepEqual(p.transitions.at(-1).state, { clockPosition: 12, headingDegrees: 0 }); assert.ok(p.transitions.every(t => t.cutTimeMs < b.musicalVariants.durationMs)); }
  const endpoint = await bundle(); endpoint.audioManifest.musicalAnalysis = analysis([91, 94, 97, 100]);
  await annotateMusicalVariants(endpoint, s);
  assert.deepEqual(endpoint.musicalVariants.plans.map(p => p.transitions.length), [4, 0, 0], 'an endpoint cut cannot complete a directional cycle, even with recovery zero');
});

test('approved v2 knee priority: preserve 68s contact and every profile window before retiming or omitting globals', async () => {
  const configured = () => ({ ...selection(), variants: ['mixed', 'ninety', 'full-circle'],
    policy: { cueLeadMs: 500, recoveryMs: 500, maximumShiftMs: 2000, minimumSpacingMs: 8000, beatStep: 0.25 } });
  const evidence = () => ({ ...analysis([68]), sections: [10, 20, 30, 40, 50, 60, 80, 90].map((s, i) => ({
    id: `section-${i}`, start: { sourceSeconds: s - 0.3, chartSeconds: s, beat: null }, end: { sourceSeconds: s + 0.7, chartSeconds: s + 1, beat: null },
    strength: 0.8, confidence: 0.7, reasons: ['sustained_energy_release'],
  })) });
  const check = async (b, s, counts) => {
    b.audioManifest.musicalAnalysis = evidence();
    b.audioManifest.verify = { kind: 'sha256', sha256: 'e'.repeat(64) }; // synthetic audio identity, not a playable song
    const ordinary = structuredClone(b.packages), audio = structuredClone(b.audioManifest);
    await annotateMusicalVariants(b, s);
    assert.deepEqual(b.packages, ordinary, 'all root-bound ordinary events/hashes remain exact');
    assert.deepEqual(b.audioManifest, audio, 'audio identity, edits and original analyzed times remain exact');
    assert.deepEqual(b.musicalVariants.kneePlans.map(p => p.cues.length), counts);
    for (const p of b.musicalVariants.kneePlans) {
      assert.deepEqual(p.durations, durations);
      for (const cue of p.cues) assert.deepEqual(cue.phases, { prepareStartMs: 64800, holdStartMs: 66800, descentStartMs: 67400, contactMs: 68000, recoveryEndMs: 68800 });
      for (const r of p.reservations) {
        assert.equal(r.startMs, 64800); assert.equal(r.endMs, 68800);
        for (const plan of b.musicalVariants.plans) for (const t of plan.transitions) {
          assert.ok(t.cueTimeMs > r.endMs || t.cutTimeMs + s.policy.recoveryMs < r.startMs, 'every full knee window from every requested profile blocks global both-hand demand');
        }
      }
    }
    return b.musicalVariants;
  };
  const clear = await check(await bundle(), configured(), [1, 1, 1]);
  const shifted = clear.plans.find(p => p.variant === 'mixed').transitions.find(t => t.sourceCandidateId === 'drop-0');
  assert.equal(shifted.cutTimeMs, 69375, 'existing global baker retimes within unchanged 2s maximum shift');
  assert.equal(shifted.cueTimeMs, 68875, 'global preparation starts strictly after knee recovery');
  const ninety = clear.plans.find(p => p.variant === 'ninety');
  assert.equal(ninety.transitions.length, 8);
  assert.deepEqual(ninety.transitions.at(-1).state, { clockPosition: 12, headingDegrees: 0 });
  assert.equal(clear.plans.find(p => p.variant === 'full-circle').transitions.length, 0);

  // Only the OTHER bound difficulty has a left-hand Flow arc in the knee
  // preparation window. All Boxing/Flow charts remain intact. Earlier left/both
  // profiles are empty; the LAST right profile alone accepts a knee, and its
  // full window must still block globals.
  const right = { start: 1, cell: 3, hand: 'right', direction: 1, angleOffset: 0, sourceIndex: 0 };
  const leftArc = { start: 132, end: 134, cell: 0, tailCell: 1, hand: 'left', direction: 1, tailDirection: 1, headCurveMultiplier: 1, tailCurveMultiplier: 1, midAnchorMode: 0 };
  const crossRoot = () => bundle({ Hard: [right], Expert: [right] }, { Expert: [leftArc] });
  const rightOnly = await check(await crossRoot(), configured(), [0, 0, 1]);
  assert.equal(rightOnly.plans.find(p => p.variant === 'mixed').transitions.find(t => t.sourceCandidateId === 'drop-0').cutTimeMs, 69375);
  const noShift = configured(); noShift.policy.maximumShiftMs = 0;
  const omitted = await check(await crossRoot(), noShift, [0, 0, 1]);
  assert.ok(omitted.plans.every(p => p.transitions.every(t => t.sourceCandidateId !== 'drop-0')), 'global opportunity is omitted when unchanged shift policy cannot clear the retained knee');
});

test('typed generation reads approved mode2400/turn600, preserves knees first and reserves all selected global windows', async () => {
  assert.deepEqual(musicalTransitionCueDurationsMs, { mode: 2400, turn: 600, stance: 1000 });
  assert.ok(Object.isFrozen(musicalTransitionCueDurationsMs));
  const b = await bundle(), s = selection();
  s.version = '3.0.0'; s.variants = ['mixed', 'ninety', 'full-circle'];
  s.policy = { cueLeadMs: 2400, recoveryMs: 500, maximumShiftMs: 2000, minimumSpacingMs: 8000, beatStep: 0.25 };
  b.audioManifest.musicalAnalysis = { ...analysis([68]), sections: [10, 20, 30, 40, 50, 60, 80, 90].map((chartSeconds, i) => ({ id: `s-${i}`, start: { chartSeconds }, strength: 1, confidence: 1, reasons: ['energy_change'] })) };
  const ordinary = structuredClone(b.packages), audio = structuredClone(b.audioManifest);
  await annotateMusicalVariants(b, s);
  const a = b.musicalVariants;
  assert.equal(a.schemaVersion, 3); assert.equal(a.plannerVersion, '3.0.0'); assert.deepEqual(a.stanceActions, [], 'no invented stance candidates');
  assert.deepEqual(a.kneePlans.map(p => p.cues.length), [1, 1, 1]);
  const windows = [];
  for (const plan of a.plans) {
    const lead = plan.variant === 'mixed' ? 2400 : 600;
    assert.equal(plan.cueDurationMs, lead);
    for (const t of plan.transitions) { assert.equal(t.cueTimeMs, t.cutTimeMs - lead); windows.push({ start: t.cueTimeMs, end: t.cutTimeMs + s.policy.recoveryMs }); }
    if (plan.variant !== 'mixed' && plan.transitions.length) { assert.equal(plan.transitions.length % (plan.variant === 'ninety' ? 4 : 12), 0); assert.deepEqual(plan.transitions.at(-1).state, { clockPosition: 12, headingDegrees: 0 }); assert.ok(plan.transitions.every(t => t.cutTimeMs < a.durationMs)); }
  }
  windows.sort((x, y) => x.start - y.start);
  for (let i = 1; i < windows.length; i++) assert.ok(windows[i].start > windows[i - 1].end, 'no simultaneous global type preparation/recovery');
  for (const p of a.kneePlans) for (const r of p.reservations) {
    assert.deepEqual([r.startMs, r.endMs], [64800, 68800]);
    assert.ok(windows.every(w => w.end < r.startMs || w.start > r.endMs));
  }
  assert.ok(a.plans.find(p => p.variant === 'mixed').transitions.length > 0);
  assert.ok(a.plans.find(p => p.variant === 'ninety').transitions.length >= 4);
  assert.ok(a.plans.find(p => p.variant === 'mixed').transitions.every(t => t.sourceCandidateId !== 'drop-0'), '2400ms mode window cannot clear knee within2s shift; omit global, not knee');
  assert.deepEqual(b.packages, ordinary); assert.deepEqual(b.audioManifest, audio);
  const fingerprint = input => generatorFingerprint(normalizeRecipe({ bsgenVersion: 'test', weightsHash: 'test', musicalAnalysisVersion: '1.0.0', musicalVariants: input }));
  assert.notEqual(fingerprint(s), fingerprint({ ...s, version: '2.0.0' }), 'typed semantic version never aliases old cached policy');
  assert.throws(() => normalizeMusicalVariants({ ...s, policy: { ...s.policy, cueLeadMs: 500 } }), { code: 'invalid_request' });
});

test('typed finish12 remains hard after omission, including endpoint cuts with zero recovery', async () => {
  for (const variant of ['ninety', 'full-circle']) {
    const s = selection(); s.version = '3.0.0'; s.variants = [variant]; s.policy.cueLeadMs = 2400; s.policy.recoveryMs = 0;
    const b = await bundle();
    b.audioManifest.musicalAnalysis = { ...analysis([]), sections: Array.from({ length: 13 }, (_, i) => ({ id: `s-${i}`, start: { chartSeconds: 10 + i * 3 }, strength: 1, confidence: 1, reasons: ['energy_change'] })) };
    await annotateMusicalVariants(b, s);
    const p = b.musicalVariants.plans[0]; assert.equal(p.transitions.length, 12); assert.deepEqual(p.transitions.at(-1).state, { clockPosition: 12, headingDegrees: 0 });
    b.audioManifest.musicalAnalysis.sections = [91, 94, 97, 100].map((chartSeconds, i) => ({ id: `end-${i}`, start: { chartSeconds }, strength: 1, confidence: 1, reasons: ['energy_change'] }));
    await annotateMusicalVariants(b, s); assert.equal(b.musicalVariants.plans[0].transitions.length, 0, 'a duration-end return cannot complete a heading cycle');
  }
});
