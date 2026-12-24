// SYNTHETIC source-only normal conversion/export checks; NOT actual-song proof.
import assert from 'node:assert/strict';
import { suite, test } from '../scripts/run-tests.js';
import { annotateMusicalVariants, collectMusicalVariantReservations } from '../src/pipeline/musical-variants.js';
import { selectedMusicalConfiguration } from '../src/pipeline/selected-musical-baker.js';
import { selectedMetadata } from '../src/pipeline/variant-metadata.js';
import { phraseStances, sharedLastTargetMs, stanceFollowUp, stanceFollowMs, stanceFollowTargets } from '../src/pipeline/stance-actions.js';
import { rulebookGridPoint } from '../src/pipeline/selected-rulebook-moments.js';
import { selectedPresentationSpan } from '../src/pipeline/selected-musical-windows.js';
import { applySelectedMusicalEdits } from '../src/pipeline/selected-musical-edits.js';
import { convertDifficulty, deriveBeatSaberSpawnTiming, validateAuthoredPackage, exportConvertedPackages, createAeroWebContentAuthoringService, parseBeatMapDifficulty } from '@aerobeat/web-content-authoring';
import { createAeroContentRuntime } from '@aerobeat/web-content';
import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { selectedMusicalProfilePresetVersion } from '../src/domain/selected-musical-profile.js';
import { normalizeRecipe, generatorFingerprint, recipeConverterFingerprint, converterFingerprint, hashValue } from '../src/domain/identity.js';

const selection = (lane = '90', mode = 'flow', knees = false) => ({ profile: 'selected-v1', mode, lane, knees });
const point = seconds => ({ sourceSeconds: seconds, chartSeconds: seconds, beat: null });
function analysis(durationSec = 300) {
  return { schema: 'bsgen.musical-analysis', schemaVersion: 1, algorithmVersion: '1.0.0', timing: { audioLeadInSeconds: 0, beatCount: 0 },
    sections: Array.from({ length: Math.floor(durationSec / 10) - 1 }, (_, index) => {
      const seconds = 10 + index * 10;
      return { id: `s${index}`, start: point(seconds), end: point(seconds + 10), strength: 1, confidence: 1, reasons: ['sustained_rms_increase'] };
    }),
    drops: [65, 105, 145, 185, 225, 265].filter(seconds => seconds < durationSec).map((seconds, index) => ({ id: `d${index}`, ...point(seconds), strength: 1, confidence: 1, reasons: ['sustained_energy_release'] })),
    // RMS is current energy; high boundary strength/peak must NOT override a calm bin.
    energy: { bins: Array.from({ length: Math.ceil(durationSec / 10) }, (_, index) => ({ start: point(index * 10), end: point((index + 1) * 10), rmsRelative: [0.2, 0.55, 0.9][Math.max(0, index - 1) % 3], peakRelative: 1 })) },
  };
}
async function bundle(bpm = 120, source = {}, durationSec = 300) {
  // A target every second: full native/presentation spans continuously overlap.
  const colorNotes = Array.from({ length: durationSec - 1 }, (_, index) => ({ start: (index + 1) * bpm / 60, cell: 0, hand: 'left', direction: 1, angleOffset: 0, sourceIndex: index }));
  const converted = await convertDifficulty({ colorNotes, bombNotes: [], obstacles: [], sliders: [], burstSliders: [], ...source }, {
    difficulty: 'Hard', songToken: 'selected-normal', songName: 'SYNTHETIC selected rulebook', bpm, noteJumpMovementSpeed: 10, noteJumpStartBeatOffset: 1,
    spawnTiming: deriveBeatSaberSpawnTiming(bpm, 10, 1), sourceProvider: 'synthetic', sourceId: 'selected-normal', sourceVersionHash: 'test-v1',
    sourceInfoFormat: 'v2', sourceInfoVersion: '2.1.0', sourceInfoHash: `sha256:${'7'.repeat(64)}`, sourceDifficultyPath: 'Hard.dat',
    sourceBeatmapFormat: 'v3', sourceBeatmapVersion: '3.3.0', sourceDifficultyHash: `sha256:${'7'.repeat(64)}`, notePalette: null,
  });
  const pkg = structuredClone(converted.package); pkg.song.durationSec = durationSec;
  const checked = await validateAuthoredPackage(pkg); assert.equal(checked.valid, true);
  return { schema: 'aerobeat/generated-converted-charts', version: 1, songFilename: 'song.ogg', packages: [{ difficulty: 'Hard', packageId: pkg.packageId, package: pkg, packageHash: checked.packageHash }],
    audioManifest: { sourceDurationSeconds: durationSec, edits: { leadSeconds: 0 }, musicalAnalysis: analysis(durationSec) } };
}
const overlaps = (a, b) => a.startMs <= b.endMs && b.startMs <= a.endMs;
const delta = (previous, next) => (next - previous + 540) % 360 - 180;
function windows(annotation) {
  return [...(annotation.kneePlans?.[0].reservations ?? []).map(({ startMs, endMs }) => ({ startMs, endMs })),
    ...annotation.plans.flatMap(plan => plan.transitions.map(cut => ({ startMs: cut.cueTimeMs, endMs: cut.cutTimeMs + annotation.policy.recoveryMs,
      laneCutMs: plan.variant === 'lane-turns' ? cut.cutTimeMs : undefined })))];
}
function assertReplacedOriginals(before, derived, profile) {
  const replaced = windows(derived.musicalVariants), config = selectedMusicalConfiguration(profile);
  let removed = 0, retained = 0;
  for (const [index, entry] of before.packages.entries()) for (const chart of entry.package.charts) {
    const final = derived.packages[index].package.charts.find(next => next.chartId === chart.chartId);
    for (const beat of chart.beats) {
      const present = final.beats.some(next => JSON.stringify(next) === JSON.stringify(beat));
      const stanceConflict = chart.mode === 'boxing' && derived.musicalVariants.stanceActions.some(action =>
        overlaps(selectedPresentationSpan(beat, entry.package, config), { startMs: action.startTimeMs, endMs: action.endTimeMs }));
      const conflict = stanceConflict || replaced.some(window => {
        if (!window.laneCutMs || !/^(note|arc|burst|(straight|hook|uppercut)_(left|right))$/.test(beat.type)) {
          return overlaps(selectedPresentationSpan(beat, entry.package, config), window);
        }
        const timing = entry.package.song.timing, map = createAuthoredBeatToTimelineMs(timing);
        const switches = derived.musicalVariants.plans.find(plan => plan.variant === 'mixed')?.transitions;
        const mode = profile.mode === 'mixed' ? switches.findLast(cut => cut.cutTimeMs <= window.laneCutMs)?.state.mode ?? 'flow' : profile.mode;
        const gesture = rulebookGridPoint(timing, window.laneCutMs - 1100, 'floor').timeMs;
        return map(beat.end ?? beat.start) >= gesture - (mode === 'boxing' ? 600 : 250) && map(beat.start) <= window.endMs;
      });
      if (conflict) { assert.equal(present, false, `${chart.chartId} retains original activity inside replacement window`); removed++; }
      else { assert.equal(present, true, `${chart.chartId} changed an outside-window event`); retained++; }
    }
  }
  assert.ok(removed > 0); assert.ok(retained > 0);
}

suite('normal selected musical baker');
test('Flow edit matching consumes equal duplicate beats once each and retains unmatched-event guard', async () => {
  const b = await bundle(), entry = b.packages[0], flow = entry.package.charts.find(chart => chart.mode === 'flow');
  const beat = flow.beats.find(beat => beat.type === 'note');
  const trace = entry.package.conversionTrace.flow[0];
  const event = trace.events.find(event => event.result?.action === 'emit' && JSON.stringify(event.result.beat) === JSON.stringify(beat));
  assert.ok(event);
  flow.beats.push(structuredClone(beat)); flow.beats.sort((a, b) => a.start - b.start);
  trace.events.push(structuredClone(event));
  const windows = [{ chartId: flow.chartId, startMs: beat.start, endMs: beat.start }];
  const spanFor = beat => ({ startMs: beat.start, endMs: beat.end ?? beat.start });
  const edited = await applySelectedMusicalEdits(entry, windows, [], spanFor);
  assert.equal(edited.package.charts.find(chart => chart.mode === 'flow').beats.some(candidate => JSON.stringify(candidate) === JSON.stringify(beat)), false);
  assert.equal(edited.package.conversionTrace.flow[0].events.filter(event => event.result.action === 'drop' && event.result.reason === 'selected-v1 derived song-modifier choreography').length, 2);
  trace.events.pop();
  await assert.rejects(applySelectedMusicalEdits(entry, windows, [], spanFor), { name: 'TypeError', message: 'Normal selected edit requires every replaced event in the original trace' });
});
test('rulebook preset1.2 invalidates only selected final identity, not the analyzed generator', async () => {
  const base = { bsgenVersion: 'fixture', weightsHash: 'a'.repeat(64), stars: [3], musicalAnalysisVersion: '1.0.0' };
  const selected = normalizeRecipe({ ...base, musicalVariants: selection('90', 'flow', true) });
  assert.equal(generatorFingerprint(selected), generatorFingerprint(normalizeRecipe(base)));
  const converter = { converterVersion: 'selected-rulebook-test', profileHash: 'original-normal-converter' };
  const old = converterFingerprint({ ...converter, profileHash: hashValue({ baseProfileHash: converter.profileHash, selectedMusicalProfilePresetVersion: '1.2.3', selection: selected.musicalVariants }) });
  assert.equal(selectedMusicalProfilePresetVersion, '1.2.4');
  assert.notEqual(recipeConverterFingerprint(converter, selected), old);
});
test('both lane routes use closed v4 energy30/60/90 turns and end at12 without a natural quiet gap', async () => {
  for (const lane of ['90', '360']) {
    const profile = selection(lane), b = await bundle(), rawBase = b.packages, before = structuredClone(b);
    const reservations = collectMusicalVariantReservations(b, selectedMusicalConfiguration(profile), { presentationPreludeMs: 1000, nativeEarlyMs: 180 });
    const sorted = [...reservations.occupiedIntervalsMs].sort((a, b) => a.startMs - b.startMs);
    let coveredUntil = sorted[0].endMs;
    for (const span of sorted.slice(1)) { assert.ok(span.startMs <= coveredUntil, 'fixture has no naturally quiet internal gap'); coveredUntil = Math.max(coveredUntil, span.endMs); }
    await annotateMusicalVariants(b, profile);
    const a = b.musicalVariants, route = a.plans.at(-1);
    assert.equal(a.schemaVersion, 4); assert.equal(route.variant, 'lane-turns');
    assert.deepEqual(route.initialState, { clockPosition: 12, headingDegrees: 0 });
    assert.ok(route.transitions.length >= 2);
    let heading = 0; const angles = [];
    for (const cut of route.transitions) {
      angles.push(Math.abs(delta(heading, cut.state.headingDegrees))); heading = cut.state.headingDegrees;
      assert.ok([30, 60, 90].includes(angles.at(-1)));
      if (lane === '90') assert.ok(Math.abs(delta(0, heading)) <= 90);
    }
    assert.deepEqual(angles.slice(0, 3), [30, 60, 90], 'actual RMS bins, NOT peak/boundary strength, control jump size');
    const pkg = b.packages[0].package, map = createAuthoredBeatToTimelineMs(pkg.song.timing);
    const notes = pkg.charts.find(chart => chart.mode === 'flow').beats.filter(beat => beat.type === 'note');
    for (const [index, cut] of route.transitions.slice(1).entries()) {
      const previous = route.transitions[index];
      assert.ok(notes.some(beat => map(beat.start) > previous.cutTimeMs + 1000 && map(beat.start) < cut.cueTimeMs),
        `ordinary play must resume before the next cue at ${cut.cueTimeMs}`);
    }
    assert.equal(heading, 0); assert.ok(route.transitions.at(-1).cutTimeMs <= a.durationMs - 10000);
    assert.equal(a.policy.recoveryMs, 1000); assert.equal(a.policy.minimumSpacingMs, 0);
    assert.deepEqual(rawBase, before.packages); assert.deepEqual(b.audioManifest, before.audioManifest);
    assert.notEqual(b.packages[0].packageHash, before.packages[0].packageHash);
    assert.equal(Object.hasOwn(a, 'kneePlans'), false);
    assertReplacedOriginals(before, b, profile);
  }
});
test('three full knee profiles and Mixed meet counts, spacing, dwell and knee>mode>lane priority', async () => {
  for (const lane of ['90', '360']) {
    const b = await bundle(), before = structuredClone(b), profile = selection(lane, 'mixed', true);
    await annotateMusicalVariants(b, profile);
    const a = b.musicalVariants, mixed = a.plans[0], route = a.plans[1];
    assert.deepEqual(a.plans.map(p => p.variant), ['mixed', 'lane-turns']);
    assert.deepEqual(a.kneePlans.map(p => p.hands), [['left'], ['left', 'right'], ['right']]);
    for (const plan of a.kneePlans) {
      assert.ok(plan.cues.length >= 3 && plan.cues.length <= 6);
      assert.equal(a.schemaVersion, 5); assert.equal(a.plannerVersion, '5.0.0');
      assert.deepEqual(plan.cues.map(c => c.endpointSide), plan.cues.map((_, i) => i % 2 ? 'right' : 'left'));
      assert.deepEqual(plan.durations, { prepareMs: 2000, holdMs: 1000, descentMs: 600, recoveryMs: 800 });
      for (const [index, cue] of plan.cues.entries()) {
        const p = cue.phases;
        assert.deepEqual([p.holdStartMs - p.prepareStartMs, p.descentStartMs - p.holdStartMs, p.contactMs - p.descentStartMs, p.recoveryEndMs - p.contactMs], [2000, 1000, 600, 800]);
        if (index) assert.ok(p.contactMs - plan.cues[index - 1].phases.contactMs >= 20000);
      }
    }
    assert.ok(mixed.transitions.length >= 2); assert.deepEqual(mixed.initialState, { mode: 'flow' });
    let last = 0;
    for (const [index, cut] of mixed.transitions.entries()) {
      assert.ok(cut.cutTimeMs - last >= 30000); last = cut.cutTimeMs;
      assert.equal(cut.state.mode, index % 2 ? 'flow' : 'boxing');
      assert.equal(cut.cutTimeMs - cut.cueTimeMs, 1500);
      assert.equal(cut.cutTimeMs + a.policy.recoveryMs - cut.cueTimeMs, 2500);
    }
    const knees = a.kneePlans[0].reservations, modes = mixed.transitions.map(cut => ({ startMs: cut.cueTimeMs, endMs: cut.cutTimeMs + a.policy.recoveryMs }));
    assert.ok(modes.every(w => !knees.some(k => overlaps(w, k))));
    assert.ok(route.transitions.every(cut => ![...knees, ...modes].some(w => overlaps(w, { startMs: cut.cueTimeMs, endMs: cut.cutTimeMs + a.policy.recoveryMs }))));
    assertReplacedOriginals(before, b, profile);
  }
});
test('laneoff keeps ordinary transport when no move is requested, and carries positive knee/Mixed-only plans', async () => {
  for (const mode of ['flow', 'boxing']) {
    const b = await bundle(), before = structuredClone(b);
    const ordinary = structuredClone(b);
    await annotateMusicalVariants(ordinary, selection('off', mode, false));
    if (mode === 'flow') assert.deepEqual(ordinary, before);
    else {
      const { schemaVersion, plans, stanceActions } = ordinary.musicalVariants;
      assert.equal(schemaVersion, 3);
      assert.deepEqual(plans.map(p => [p.variant, p.initialState.mode, p.transitions]), [['mixed', 'boxing', []]]);
      assert.ok(stanceActions.length >= 2);
      assert.deepEqual(stanceActions.slice(0, 2).map(a => a.targetStance), ['right-front', 'left-front']);
      assert.ok(stanceActions.every(a => a.endTimeMs - a.startTimeMs === 1000));
    }
    await annotateMusicalVariants(b, selection('off', mode, true));
    assert.equal(b.musicalVariants.schemaVersion, 5);
    if (mode === 'boxing') {
      assert.deepEqual(b.musicalVariants.plans, ordinary.musicalVariants.plans);
      assert.ok(b.musicalVariants.stanceActions.length >= 1);
    } else {
      assert.deepEqual(b.musicalVariants.plans, [{ variant: 'full-circle', cueDurationMs: 600, initialState: { clockPosition: 12, headingDegrees: 0 }, transitions: [] }]);
    }
    assert.ok(b.musicalVariants.kneePlans.every(p => p.cues.length >= 3));
    assert.notEqual(b.packages[0].packageHash, before.packages[0].packageHash);
  }
  const b = await bundle(); await annotateMusicalVariants(b, selection('off', 'mixed', false));
  assert.deepEqual(b.musicalVariants.plans.map(p => p.variant), ['mixed']); assert.ok(b.musicalVariants.plans[0].transitions.length >= 2);
  assert.equal(Object.hasOwn(b.musicalVariants, 'kneePlans'), false);
});
test('SYNTHETIC Mixed accepts exactly one genuine section switch without a Flow fallback', async () => {
  const b = await bundle(), profile = selection('off', 'mixed', false);
  b.audioManifest.musicalAnalysis.sections = b.audioManifest.musicalAnalysis.sections.filter(section => section.id === 's2');
  const before = structuredClone(b);
  await annotateMusicalVariants(b, profile);
  const annotation = b.musicalVariants, mixed = annotation.plans[0];
  assert.deepEqual(annotation.plans.map(plan => plan.variant), ['mixed']);
  assert.deepEqual(mixed.initialState, { mode: 'flow' });
  assert.equal(mixed.transitions.length, 1);
  const [cut] = mixed.transitions;
  assert.deepEqual([cut.id, cut.sourceCandidateId, cut.sourceCandidateKind, cut.cutTimeMs, cut.state.mode],
    ['mixed:section:s2', 's2', 'section', 30000, 'boxing']);
  assert.equal(cut.cueTimeMs, 28500);
  assert.ok(cut.cutTimeMs + annotation.policy.recoveryMs <= annotation.durationMs);
  assert.equal(Object.hasOwn(annotation, 'kneePlans'), false);
  assert.deepEqual(b.audioManifest, before.audioManifest);
  assertReplacedOriginals(before, b, profile);
  const entry = b.packages[0], checked = await validateAuthoredPackage(entry.package);
  assert.equal(checked.valid, true); assert.equal(checked.packageHash, entry.packageHash);
});
test('one drop suffices, zero drops falls back and Mixed can use measured energy without a section', async () => {
  const short = await bundle(120, {}, 30);
  short.audioManifest.musicalAnalysis.drops = [{ id: 'short-real-shaped-drop', ...point(10), strength: 1, confidence: 1, reasons: ['sustained_energy_release'] }];
  await annotateMusicalVariants(short, selection('off', 'mixed', true));
  assert.deepEqual(short.musicalVariants.plans[0].transitions, []);
  assert.ok(short.musicalVariants.kneePlans.every(p => p.cues.length === 1));
  const oneDrop = await bundle(); oneDrop.audioManifest.musicalAnalysis.drops.length = 1;
  await annotateMusicalVariants(oneDrop, selection('off', 'flow', true));
  assert.ok(oneDrop.musicalVariants.kneePlans.every(p => p.cues.length === 1));
  const missingDrops = await bundle(); missingDrops.audioManifest.musicalAnalysis.drops.length = 0;
  await annotateMusicalVariants(missingDrops, selection('off', 'flow', true));
  assert.ok(missingDrops.musicalVariants.kneePlans.every(p => p.cues.length >= 1));
  const missingSections = await bundle(); missingSections.audioManifest.musicalAnalysis.sections.length = 1;
  await annotateMusicalVariants(missingSections, selection('off', 'mixed', false));
  const cuts = missingSections.musicalVariants.plans[0].transitions;
  assert.equal(cuts.length, 1);
  assert.equal(cuts[0].sourceCandidateKind, 'authored');
  assert.match(cuts[0].sourceCandidateId, /^energy-fallback:\d+$/);
});
test('stance end must precede the final thirty seconds of audio', () => {
  const plan = { initialState: { mode: 'boxing' }, transitions: [] };
  const actions = duration => phraseStances([{ timeMs: 30000, authoredBeat: 60 }], plan, duration, []);
  assert.equal(actions(61001)[0].endTimeMs, 31000);
  assert.deepEqual(actions(61000), []);
});
test('shared stance limit counts only active centers on every difficulty, including a cut instant', async () => {
  const b = await bundle(120, {}, 60);
  const level = (flow, boxing) => ({ package: { song: b.packages[0].package.song, charts: [
    { mode: 'flow', beats: flow }, { mode: 'boxing', beats: boxing },
  ] } });
  const levels = [level([], [{ start: 96 }]), level([{ start: 58 }, { start: 104 }], [{ start: 60, end: 90 }])];
  const plan = { initialState: { mode: 'flow' }, transitions: [{ cutTimeMs: 30000, state: { mode: 'boxing' } }] };
  assert.equal(sharedLastTargetMs(levels, plan), 30000);
  assert.equal(sharedLastTargetMs([...levels, level([{ start: 100 }], [])], plan), -Infinity);
});
test('stance follow-up counts the worst difficulty, only the playing stream, before the next mode cue', async () => {
  const b = await bundle(120, {}, 60);
  const level = (flow, boxing) => ({ package: { song: b.packages[0].package.song, charts: [
    { mode: 'flow', beats: flow }, { mode: 'boxing', beats: boxing } ] } });
  const plan = { initialState: { mode: 'flow' }, transitions: [
    { cueTimeMs: 28500, cutTimeMs: 30000, state: { mode: 'boxing' } }, { cueTimeMs: 48500, cutTimeMs: 50000, state: { mode: 'flow' } }] };
  const action = { startTimeMs: 35000, endTimeMs: 36000 };
  // Beats are half-seconds: 72 = 36 s. Flow beats and beats from the 48.5 s cue on do not count.
  const rich = level([{ start: 80 }], [72, 74, 76, 80, 90, 96, 100].map(start => ({ start })));
  assert.deepEqual(stanceFollowUp([rich], plan, action, 60000), { ms: 12000, targets: 6 });
  const sparse = level([], [{ start: 74 }, { start: 78 }]);
  assert.deepEqual(stanceFollowUp([rich, sparse], plan, action, 60000), { ms: 3000, targets: 2 });
  // Each Boxing chart in a difficulty plays on its own: two sparse charts do not add up.
  const split = { package: { song: rich.package.song, charts: [{ mode: 'boxing', beats: [{ start: 74 }, { start: 90 }] }, { mode: 'boxing', beats: [{ start: 76 }, { start: 96 }] }] } };
  assert.deepEqual(stanceFollowUp([split], plan, action, 60000), { ms: 9000, targets: 2 });
  assert.deepEqual([stanceFollowMs, stanceFollowTargets], [4000, 4]);
});
test('Mixed drops a stance switch with no Boxing play before the next mode cut and keeps one with play after it', async () => {
  // SYNTHETIC: cuts at 30 s (Boxing), 60 s (Flow) and 90 s (Boxing). The only
  // first-span phrase is 56.5 s, which ends 1 s before the 58.5 s Flow cue.
  const b = await bundle(120, {}, 150), at = seconds => ({ sourceSeconds: seconds, chartSeconds: seconds, beat: null });
  b.audioManifest.musicalAnalysis = { ...analysis(150),
    sections: [30, 56.5, 60, 90, 100].map((seconds, index) => ({ id: `section-${index}`, start: at(seconds), end: at(seconds + 1), strength: 1, confidence: 1, reasons: ['sustained_spectral_band_change'] })),
    drops: [] };
  const before = structuredClone(b), profile = selection('off', 'mixed');
  await annotateMusicalVariants(b, profile);
  const v = b.musicalVariants;
  assert.deepEqual(v.plans[0].transitions.map(c => [c.cutTimeMs, c.state.mode]), [[30000, 'boxing'], [60000, 'flow'], [90000, 'boxing']]);
  assert.deepEqual(v.stanceActions.map(a => [a.startTimeMs, a.targetStance]), [[100000, 'right-front']]);
  for (const action of v.stanceActions) {
    const { ms, targets } = stanceFollowUp(b.packages, v.plans[0], action, v.durationMs);
    assert.ok(ms >= stanceFollowMs && targets >= stanceFollowTargets);
  }
  // The dropped switch's notes are restored; only kept windows remove notes.
  assertReplacedOriginals(before, b, profile);
});
test('Boxing and Mixed restore punches under cancelled stances and cuts on extended audio', async () => {
  for (const mode of ['boxing', 'mixed']) {
    const b = await bundle(120, {}, 72);
    b.audioManifest.sourceDurationSeconds = 130;
    b.audioManifest.musicalAnalysis = analysis(130);
    const before = structuredClone(b), profile = selection('off', mode);
    await annotateMusicalVariants(b, profile);
    assert.deepEqual(b.musicalVariants.stanceActions.map(a => a.endTimeMs), mode === 'mixed' ? [40000] : [31000]);
    if (mode === 'mixed') assert.deepEqual(b.musicalVariants.plans[0].transitions.map(c => c.cutTimeMs), [30000]);
    assertReplacedOriginals(before, b, profile);
  }
});
test('Mixed is too short when the playable first-switch window holds no section or energy change', async () => {
  // Shaped like the real 560f map: targets end at 60 s, audio runs on, and
  // the only legal first-switch window [30 s, 30.7 s) holds no anchor.
  const b = await bundle(120, {}, 61);
  b.audioManifest.sourceDurationSeconds = 62.7;
  const a = analysis(62.7);
  a.sections = [1.7, 4.7, 24.7, 45.7, 59.7].map((seconds, index) => ({ id: `s${index}`, start: point(seconds), end: point(seconds + 1), strength: 1, confidence: 1, reasons: ['sustained_rms_increase'] }));
  b.audioManifest.musicalAnalysis = a;
  for (const knees of [false, true]) {
    const copy = structuredClone(b), profile = selection('off', 'mixed', knees);
    await annotateMusicalVariants(copy, profile);
    assert.deepEqual(copy.musicalVariants.plans.find(plan => plan.variant === 'mixed').transitions, []);
    const metadata = selectedMetadata(copy, { musicalVariants: profile });
    assert.equal(metadata.modeSwitchesAvailable, false);
    assert.equal(metadata.message, 'Song is too short for mode switches');
  }
  // A long song whose anchors are merely missing keeps the typed error.
  const long = await bundle();
  long.audioManifest.musicalAnalysis.sections = [];
  long.audioManifest.musicalAnalysis.energy.bins = [];
  await assert.rejects(() => annotateMusicalVariants(long, selection('off', 'mixed')), /1 eligible real section anchor after knee priority; found 0/);
});
test('a section after the playable Boxing cutoff does not suppress the one legal energy change', async () => {
  // Targets end at 70 s, so a first Boxing cut must be before 40 s even though audio runs to 130 s.
  const b = await bundle(120, {}, 71);
  b.audioManifest.sourceDurationSeconds = 130;
  b.audioManifest.musicalAnalysis = analysis(130);
  b.audioManifest.musicalAnalysis.sections = b.audioManifest.musicalAnalysis.sections.filter(s => s.start.chartSeconds < 30 || s.start.chartSeconds >= 50);
  for (const knees of [false, true]) {
    const copy = structuredClone(b);
    await annotateMusicalVariants(copy, selection('off', 'mixed', knees));
    const [cut, ...rest] = copy.musicalVariants.plans[0].transitions;
    assert.deepEqual(rest, []);
    assert.equal(cut.sourceCandidateKind, 'authored');
    assert.match(cut.sourceCandidateId, /^energy-fallback:/);
    assert.ok(cut.cutTimeMs >= 30000 && cut.cutTimeMs < 40000, String(cut.cutTimeMs));
  }
});
test('the tail retry keeps an earlier legal section and gives up only its overlapping knee', async () => {
  // Targets end at 70 s. The 35 s section is legal but knee-blocked; later sections are past the playable cutoff.
  const b = await bundle(120, {}, 71);
  b.audioManifest.sourceDurationSeconds = 130;
  const a = analysis(130);
  a.sections = a.sections.filter(s => s.start.chartSeconds < 30 || s.start.chartSeconds >= 50);
  a.sections.push({ id: 'early', start: point(35), end: point(36), strength: 1, confidence: 1, reasons: ['sustained_rms_increase'] });
  a.drops = [{ id: 'd-early', ...point(36), strength: 1, confidence: 1, reasons: ['sustained_energy_release'] },
    ...[60, 85].map((seconds, index) => ({ id: `d-late${index}`, ...point(seconds), strength: 1, confidence: 1, reasons: ['sustained_energy_release'] }))];
  b.audioManifest.musicalAnalysis = a;
  await annotateMusicalVariants(b, selection('off', 'mixed', true));
  assert.deepEqual(b.musicalVariants.plans[0].transitions.map(c => [c.sourceCandidateKind, c.sourceCandidateId, c.cutTimeMs]), [['section', 'early', 35000]]);
  for (const plan of b.musicalVariants.kneePlans) assert.deepEqual(plan.cues.map(c => c.sourceCandidateId), ['d-late0', 'd-late1']);
});
test('a knee removing the final targets can invalidate an otherwise legal Mixed cut', async () => {
  const b = await bundle(120, {}, 66);
  b.audioManifest.sourceDurationSeconds = 80;
  b.audioManifest.musicalAnalysis = analysis(80);
  const withoutKnees = structuredClone(b);
  await annotateMusicalVariants(withoutKnees, selection('off', 'mixed'));
  assert.deepEqual(withoutKnees.musicalVariants.plans[0].transitions.map(c => c.cutTimeMs), [30000]);
  await assert.rejects(() => annotateMusicalVariants(b, selection('off', 'mixed', true)), { name: 'RangeError', message: 'Rulebook Mixed needs 1 eligible real section anchor before the final 30 seconds; found 0' });
});
test('1a1b2-shaped: a knee removing late targets re-picks an earlier energy cut', async () => {
  // SYNTHETIC: no section in the switch window, so Mixed uses the energy
  // fallback. The 88 s knee removes the last targets, so the strongest change
  // (56 s) falls inside the final 30 seconds; the earlier 50 s change is legal.
  const b = await bundle(120, {}, 90), at = seconds => ({ sourceSeconds: seconds, chartSeconds: seconds, beat: null });
  b.audioManifest.musicalAnalysis = { ...analysis(90),
    sections: [2, 12, 88].map((seconds, index) => ({ id: `section-${index}`, start: at(seconds), end: at(seconds + 1), strength: 1, confidence: 1, reasons: ['sustained_spectral_band_change'] })),
    drops: [],
    energy: { bins: Array.from({ length: 45 }, (_, index) => ({ start: at(index * 2), end: at(index * 2 + 2),
      rmsRelative: index === 25 ? 0.7 : index === 26 ? 0.6 : index === 28 ? 0 : 0.5, peakRelative: 1 })) } };
  const plain = structuredClone(b);
  await annotateMusicalVariants(plain, selection('off', 'mixed'));
  assert.deepEqual(plain.musicalVariants.plans[0].transitions.map(c => [c.sourceCandidateId, c.cutTimeMs]), [['energy-fallback:28', 56000]]);
  await annotateMusicalVariants(b, selection('off', 'mixed', true));
  const v = b.musicalVariants, [cut] = v.plans[0].transitions;
  assert.equal(v.plans[0].transitions.length, 1);
  assert.deepEqual([cut.sourceCandidateId, cut.sourceCandidateKind, cut.cutTimeMs], ['energy-fallback:25', 'authored', 50000]);
  assert.ok(cut.cutTimeMs < sharedLastTargetMs(b.packages, v.plans[0]) - 30000);
  assert.deepEqual(v.kneePlans[0].cues.map(c => c.sourceCandidateId), ['section-1', 'section-2']);
});
test('a section past the edited cutoff re-picks the bounded energy fallback', async () => {
  // SYNTHETIC: the only switch-window section (56 s) is legal on the original
  // charts. The 88 s knee removes the last targets, so the re-pick drops that
  // section and falls through to the energy fallback. Bounded by the edited
  // cutoff, it skips the strongest change (56 s) for the legal earlier 50 s one.
  const b = await bundle(120, {}, 90), at = seconds => ({ sourceSeconds: seconds, chartSeconds: seconds, beat: null });
  b.audioManifest.musicalAnalysis = { ...analysis(90),
    sections: [2, 12, 56, 88].map((seconds, index) => ({ id: `section-${index}`, start: at(seconds), end: at(seconds + 1), strength: 1, confidence: 1, reasons: ['sustained_spectral_band_change'] })),
    drops: [],
    energy: { bins: Array.from({ length: 45 }, (_, index) => ({ start: at(index * 2), end: at(index * 2 + 2),
      rmsRelative: index === 25 ? 0.7 : index === 26 ? 0.6 : index === 28 ? 0 : 0.5, peakRelative: 1 })) } };
  const plain = structuredClone(b);
  await annotateMusicalVariants(plain, selection('off', 'mixed'));
  assert.deepEqual(plain.musicalVariants.plans[0].transitions.map(c => [c.sourceCandidateId, c.sourceCandidateKind, c.cutTimeMs]), [['section-2', 'section', 56000]]);
  await annotateMusicalVariants(b, selection('off', 'mixed', true));
  const v = b.musicalVariants, transitions = v.plans[0].transitions;
  assert.deepEqual(transitions.map(c => [c.sourceCandidateId, c.sourceCandidateKind, c.cutTimeMs]), [['energy-fallback:25', 'authored', 50000]]);
  const cutoffMs = sharedLastTargetMs(b.packages, v.plans[0]) - 30000;
  assert.ok(transitions[0].cutTimeMs < cutoffMs && cutoffMs <= 56000);
  assert.deepEqual(v.kneePlans[0].cues.map(c => c.sourceCandidateId), ['section-1', 'section-3']);
});
test('a tail rejection of an energy cut names the energy fallback', async () => {
  // SYNTHETIC: as above, but the only energy change lies past the edited cutoff.
  const b = await bundle(120, {}, 90), at = seconds => ({ sourceSeconds: seconds, chartSeconds: seconds, beat: null });
  b.audioManifest.musicalAnalysis = { ...analysis(90),
    sections: [2, 12, 88].map((seconds, index) => ({ id: `section-${index}`, start: at(seconds), end: at(seconds + 1), strength: 1, confidence: 1, reasons: ['sustained_spectral_band_change'] })),
    drops: [],
    energy: { bins: Array.from({ length: 45 }, (_, index) => ({ start: at(index * 2), end: at(index * 2 + 2), rmsRelative: index >= 28 ? 0 : 0.5, peakRelative: 1 })) } };
  const plain = structuredClone(b);
  await annotateMusicalVariants(plain, selection('off', 'mixed'));
  assert.deepEqual(plain.musicalVariants.plans[0].transitions.map(c => c.sourceCandidateId), ['energy-fallback:28']);
  await assert.rejects(() => annotateMusicalVariants(b, selection('off', 'mixed', true)),
    { name: 'RangeError', message: 'Rulebook Mixed needs 1 eligible energy-fallback cut before the final 30 seconds; found 0' });
});
test('SYNTHETIC Mixed respects both aligned audio and native targets with a thirty-second tail', async () => {
  // Real-shaped a83b section timing only: these native charts/audio bytes are
  // SYNTHETIC, not actual-song or installed-generation evidence.
  const b = await bundle(120, {}, 294), profile = selection('off', 'mixed', false);
  const sourceDurationSeconds = 301.011973, leadSeconds = 0.05;
  const alignedPoint = sourceSeconds => ({ sourceSeconds, chartSeconds: sourceSeconds + leadSeconds, beat: null });
  const starts = [0, 2, 11, 228.5, 238, 294.5];
  b.audioManifest.sourceDurationSeconds = sourceDurationSeconds;
  b.audioManifest.edits.leadSeconds = leadSeconds;
  b.audioManifest.musicalAnalysis = {
    ...analysis(sourceDurationSeconds),
    timing: { audioLeadInSeconds: leadSeconds, beatCount: 0 },
    sections: starts.map((seconds, index) => ({
      id: `section-${String(index).padStart(4, '0')}`,
      start: alignedPoint(seconds), end: alignedPoint(starts[index + 1] ?? sourceDurationSeconds),
      strength: 1, confidence: 1, reasons: [index ? 'sustained_spectral_band_change' : 'source_start'],
    })),
    drops: [], energy: { bins: [] },
  };
  const originalPackages = b.packages, before = structuredClone(b);
  const config = selectedMusicalConfiguration(profile);
  assert.equal(config.useAudioEndpoint, true);
  assert.equal(Object.hasOwn(config, 'knees'), false);
  assert.equal(collectMusicalVariantReservations(b, config).durationMs, 301061.973);
  const { useAudioEndpoint, ...legacyConfig } = config;
  assert.equal(collectMusicalVariantReservations(b, legacyConfig).durationMs, 294000);
  for (const durationSec of [0, -1, NaN, Infinity]) {
    const invalid = structuredClone(b); invalid.packages[0].package.song.durationSec = durationSec;
    for (const configuration of [config, legacyConfig]) {
      assert.throws(() => collectMusicalVariantReservations(invalid, configuration), { name: 'RangeError', message: 'Invalid authored song duration' });
    }
  }
  const original = before.packages[0].package, map = createAuthoredBeatToTimelineMs(original.song.timing);
  const lastNoteMs = Math.max(...original.charts.flatMap(chart => chart.beats.map(beat => map(beat.end ?? beat.start))));
  assert.equal(lastNoteMs, 293000);
  await annotateMusicalVariants(b, profile);
  const annotation = b.musicalVariants, mixed = annotation.plans[0];
  assert.equal(annotation.durationMs, 301061.973);
  assert.deepEqual(annotation.plans.map(plan => plan.variant), ['mixed'], 'no silent Flow or invented lane fallback');
  assert.deepEqual(mixed.initialState, { mode: 'flow' });
  assert.deepEqual(mixed.transitions.map(cut => [cut.id, cut.sourceCandidateId, cut.sourceCandidateKind, cut.cutTimeMs, cut.state.mode]), [
    ['mixed:section:section-0003', 'section-0003', 'section', 228500, 'boxing'],
  ]);
  for (const [index, cut] of mixed.transitions.entries()) {
    assert.ok(cut.cutTimeMs - (mixed.transitions[index - 1]?.cutTimeMs ?? 0) >= 30000);
    assert.equal(cut.cueTimeMs, cut.cutTimeMs - 1500);
    assert.ok(cut.cutTimeMs + annotation.policy.recoveryMs <= annotation.durationMs);
  }
  // Extending audio alone cannot legalize an anchor beyond the last target.
  const longer = structuredClone(before);
  longer.audioManifest.sourceDurationSeconds = 330;
  longer.audioManifest.musicalAnalysis.sections.at(-1).end = alignedPoint(330);
  await annotateMusicalVariants(longer, profile);
  assert.deepEqual(longer.musicalVariants.plans[0].transitions, mixed.transitions);
  assert.deepEqual(longer.packages, b.packages);
  assert.equal(Object.hasOwn(annotation, 'kneePlans'), false);
  assert.deepEqual(annotation.activityIntervalsMs, []);
  assert.deepEqual(annotation.stanceActions, [{ id: 'stance:476', actionType: 'stance_switch', authoredBeat: 476,
    startTimeMs: 238000, endTimeMs: 239000, targetStance: 'right-front' }]);
  assert.deepEqual(originalPackages, before.packages);
  assert.deepEqual(b.audioManifest, before.audioManifest);
  assertReplacedOriginals(before, b, profile);
  for (const [index, entry] of b.packages.entries()) {
    assert.equal(entry.package.song.durationSec, 294, 'do not extend native song duration to manufacture an anchor');
    const checked = await validateAuthoredPackage(entry.package);
    assert.equal(checked.valid, true); assert.equal(checked.packageHash, entry.packageHash);
    assert.notEqual(entry.packageHash, before.packages[index].packageHash);
  }
  // The exporter and receiving authoring path must keep the guarded plan.
  const song = new TextEncoder().encode('SYNTHETIC audio-tail transport bytes, not music');
  const [exported] = await exportConvertedPackages({ bundle: b, song });
  const authoring = createAeroWebContentAuthoringService(), content = createAeroContentRuntime({ persistenceResolver: authoring });
  try {
    const imported = await authoring.importPackage(exported.bytes), handle = imported.defaultPackage.handle;
    await content.loadPersistenceHandle(handle);
    assert.equal(content.getSnapshot().state, 'ready');
    assert.deepEqual(JSON.parse(JSON.stringify(content.getMusicalVariants().plans)), annotation.plans);
    assert.equal(content.getMusicalVariants().durationMs, 301061.973);
    assert.equal(Object.hasOwn(content.getMusicalVariants(), 'kneePlans'), false);
    assert.deepEqual((await authoring.exportPackage(handle)).bytes, exported.bytes);
  } finally { content.destroy(); authoring.destroy(); }
});
test('selected collection still reserves full sky/native/body spans without changing legacy collection', async () => {
  const b = await bundle(), config = selectedMusicalConfiguration(selection());
  b.packages[0].package.charts = [{ chartId: 'ordinary-held', beats: [{ start: 40, end: 44, hand: 'left' }] }, { chartId: 'body', beats: [{ start: 60, end: 64, type: 'obstacle' }] }];
  const before = structuredClone(b), old = collectMusicalVariantReservations(b, config);
  const selected = collectMusicalVariantReservations(b, config, { presentationPreludeMs: 1000, nativeEarlyMs: 180 });
  assert.equal(selected.occupiedIntervalsMs[0].startMs, old.occupiedIntervalsMs[0].startMs - 1000);
  assert.equal(selected.occupiedIntervalsMs[0].endMs, 23000);
  assert.deepEqual(selected.handActivityIntervalsMs[1].hands, ['left', 'right']);
  assert.equal(selected.handActivityIntervalsMs[1].endMs, 33000); assert.deepEqual(b, before);
});
test('public export→authoring import→content load/reload forwards native lane/body annotation exactly', async () => {
  for (const profile of [selection('90', 'mixed', true), selection('360', 'mixed', true), selection('off', 'flow', true), selection('off', 'boxing', true)]) {
    const b = await bundle(); await annotateMusicalVariants(b, profile);
    const song = new TextEncoder().encode('SYNTHETIC local transport bytes, not music');
    const [exported] = await exportConvertedPackages({ bundle: b, song });
    const authoring = createAeroWebContentAuthoringService(), content = createAeroContentRuntime({ persistenceResolver: authoring });
    try {
      const imported = await authoring.importPackage(exported.bytes), handle = imported.defaultPackage.handle;
      await content.loadPersistenceHandle(handle); assert.equal(content.getSnapshot().state, 'ready');
      const loaded = content.getMusicalVariants();
      assert.deepEqual(JSON.parse(JSON.stringify(loaded.plans)), b.musicalVariants.plans);
      assert.deepEqual(JSON.parse(JSON.stringify(loaded.kneePlans)), b.musicalVariants.kneePlans);
      assert.ok(Object.isFrozen(loaded)); await content.reload();
      assert.deepEqual(JSON.parse(JSON.stringify(content.getMusicalVariants())), JSON.parse(JSON.stringify(loaded)));
      assert.deepEqual((await authoring.exportPackage(handle)).bytes, exported.bytes);
    } finally { content.destroy(); authoring.destroy(); }
  }
});
test('Flow emits one native four-note double-arm swing per cut and derived normal score hash changes', async () => {
  const b = await bundle(), raw = b.packages, before = structuredClone(b), profile = selection('90');
  await annotateMusicalVariants(b, profile);
  const pkg = b.packages[0].package, map = createAuthoredBeatToTimelineMs(pkg.song.timing), route = b.musicalVariants.plans[0];
  const flow = pkg.charts.find(c => c.mode === 'flow');
  const added = pkg.conversionTrace.flow[0].events.filter(e => e.result.action === 'emit' && e.result.reason?.startsWith('selected-v1')).map(e => e.result.beat);
  assert.equal(added.length, route.transitions.length * 4);
  let heading = 0;
  for (const [index, cut] of route.transitions.entries()) {
    const right = delta(heading, cut.state.headingDegrees) > 0; heading = cut.state.headingDegrees;
    const prep = added.slice(index * 4, index * 4 + 4);
    const swing = right ? [['right', 6], ['left', 10], ['right', 7], ['left', 11]] : [['left', 5], ['right', 9], ['left', 4], ['right', 8]];
    assert.deepEqual(prep.map(beat => [beat.hand, beat.placement]), swing);
    assert.ok(prep.every(beat => beat.direction === (right ? 3 : 2)));
    assert.equal(new Set(prep.map(beat => beat.start)).size, 1);
    for (const beat of prep) {
      assert.ok(map(beat.start) - pkg.source.spawnTiming.reactionTimeMs - 1000 >= cut.cueTimeMs);
      assert.ok(map(beat.start) + 1000 < cut.cutTimeMs);
    }
    for (const beat of flow.beats) assert.ok(cut.cutTimeMs < map(beat.start) - 180 || cut.cutTimeMs > map(beat.end ?? beat.start) + 1000, 'native CUT exclusion remains inclusive');
  }
  assert.deepEqual(raw, before.packages); assert.deepEqual(b.audioManifest, before.audioManifest);
  assertReplacedOriginals(before, b, profile);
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
    // Normal import can rebind package hashes. Choreography must still forward
    // exactly after importing base and derived through the same service.
    const loaded = JSON.parse(JSON.stringify(content.getMusicalVariants()));
    assert.deepEqual(loaded.plans, b.musicalVariants.plans);
    assert.deepEqual(loaded.kneePlans, b.musicalVariants.kneePlans);
    await content.reload(); assert.equal(content.getSnapshot().state, 'ready');
  } finally { content.destroy(); authoring.destroy(); }
});
test('Boxing has600ms rest and canonical hook with full native bounds before every lane cut', async () => {
  const b = await bundle(), before = structuredClone(b), profile = selection('360', 'boxing'); await annotateMusicalVariants(b, profile);
  const pkg = b.packages[0].package, map = createAuthoredBeatToTimelineMs(pkg.song.timing), route = b.musicalVariants.plans.find(plan => plan.variant === 'lane-turns');
  assert.deepEqual(b.musicalVariants.plans[0].initialState, { mode: 'boxing' });
  assert.equal(b.musicalVariants.plans[0].transitions.length, 0);
  for (const chart of pkg.charts.filter(c => c.mode === 'boxing')) {
    const hooks = chart.beats.filter(beat => beat.eventId.startsWith('rulebook-turn:'));
    assert.equal(hooks.length, route.transitions.length);
    let heading = 0;
    hooks.forEach((beat, index) => {
      const cut = route.transitions[index], right = delta(heading, cut.state.headingDegrees) > 0; heading = cut.state.headingDegrees;
      assert.equal(beat.type, right ? 'hook_left' : 'hook_right');
      assert.equal(beat.spatialTarget.targetCell % 4, right ? 1 : 2);
      assert.deepEqual([beat.spatialTarget.sourceCell, beat.spatialTarget.entryDirection], [-1, right ? 'right' : 'left']);
      const visible = map(beat.start) - pkg.source.spawnTiming.reactionTimeMs - 1000;
      assert.ok(visible - 600 >= cut.cueTimeMs);
      assert.ok(map(beat.start) + 1000 < cut.cutTimeMs);
    });
  }
  assertReplacedOriginals(before, b, profile);
});
test('approved producer replaces no-eventId body checkpoint traces and whole held conflicts without skipping activity', async () => {
  const { obstacles } = parseBeatMapDifficulty(JSON.stringify({ version: '3.3.0', colorNotes: [{ b: 2, x: 0, y: 0, c: 0, d: 1 }], obstacles: [
    { b: 123, d: 2, x: 0, y: 2, w: 1, h: 3 }, // weave-right intersects first knee preparation
    { b: 203, d: 2, x: 3, y: 2, w: 1, h: 3 }, // weave-left intersects second knee preparation
    { b: 283, d: 2, x: 0, y: 2, w: 4, h: 3 }, // squat intersects third knee preparation
  ] }), 'v3');
  const b = await bundle(120, {
    obstacles,
    sliders: [{ start: 120, end: 150, cell: 0, tailCell: 1, hand: 'left', direction: 1, tailDirection: 1, headCurveMultiplier: 1, tailCurveMultiplier: 1, midAnchorMode: 0 }],
  });
  const originalPackages = b.packages, before = structuredClone(b), profile = selection('off', 'mixed', true);
  const original = before.packages[0].package;
  const checkpoints = original.conversionTrace.boxing.flatMap(trace => {
    const events = trace.events.filter(event => event.action === 'emit' && event.kind === 'obstacle_checkpoint');
    assert.equal(events.length, 3, 'each Boxing variant genuinely emits all three source body checkpoints');
    return events.map(event => {
      assert.equal(Object.hasOwn(event, 'eventId'), false, 'real canonical checkpoint trace shape has NO beat eventId');
      const chart = original.charts.find(chart => chart.chartId === trace.chartId);
      const beat = chart.beats.find(beat => beat.type === event.type && beat.start === event.start && beat.end === event.end && JSON.stringify(beat.sourceEventIds) === JSON.stringify(event.sourceEventIds));
      assert.equal(typeof beat?.eventId, 'string', 'authored body beat has an ID even though its trace omits it');
      return { chartId: trace.chartId, event, beat };
    });
  });
  assert.deepEqual([...new Set(checkpoints.map(item => item.beat.type))].sort(), ['squat', 'weave_left', 'weave_right']);
  const held = original.charts.find(chart => chart.mode === 'flow').beats.filter(beat => beat.type === 'arc' && beat.end > beat.start);
  assert.ok(held.length > 0, 'fixture contains a real converted held arc, not a hand-written authored beat');
  await annotateMusicalVariants(b, profile);
  const replaced = windows(b.musicalVariants), config = selectedMusicalConfiguration(profile), final = b.packages[0].package;
  for (const { chartId, event, beat } of checkpoints) {
    assert.ok(replaced.some(window => overlaps(selectedPresentationSpan(beat, original, config), window)));
    assert.equal(final.charts.find(chart => chart.chartId === chartId).beats.some(next => next.eventId === beat.eventId), false);
    const events = final.conversionTrace.boxing.find(trace => trace.chartId === chartId).events;
    const sameSource = next => next.start === event.start && next.end === event.end && JSON.stringify(next.sourceEventIds) === JSON.stringify(event.sourceEventIds);
    assert.ok(events.some(next => sameSource(next) && next.action === 'drop' && next.reason.startsWith('selected-v1')), 'checkpoint emission becomes an existing normal trace drop');
    assert.equal(events.some(next => sameSource(next) && next.action === 'emit' && next.kind === 'obstacle_checkpoint'), false);
  }
  for (const beat of held) {
    assert.ok(replaced.some(window => overlaps(selectedPresentationSpan(beat, original, config), window)));
    assert.equal(final.charts.find(chart => chart.mode === 'flow').beats.some(next => next.type === beat.type && next.start === beat.start && next.end === beat.end), false, 'remove entire held event, never a partial remnant');
  }
  assertReplacedOriginals(before, b, profile);
  for (const entry of b.packages) {
    const checked = await validateAuthoredPackage(entry.package);
    assert.equal(checked.valid, true); assert.equal(checked.packageHash, entry.packageHash);
    assert.notEqual(entry.packageHash, before.packages.find(old => old.packageId === entry.packageId).packageHash);
  }
  assert.deepEqual(originalPackages, before.packages);
  assert.deepEqual(b.audioManifest, before.audioManifest);
});
