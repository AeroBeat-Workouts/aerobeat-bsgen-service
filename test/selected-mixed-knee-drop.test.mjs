import assert from 'node:assert/strict';
import test from 'node:test';
import { validateMusicalKneePlan } from '@aerobeat/web-content-authoring/musical-variant-annotations';
import { bakeRulebookKnees, bakeRulebookMixed, withoutKnees } from '../src/pipeline/selected-rulebook-body.js';

// Producer scheduling fixtures: knees took every legal Mixed switch.
const durations = { prepareMs: 2000, holdMs: 1000, descentMs: 600, recoveryMs: 800 };
const policy = { cueLeadMs: 2400, recoveryMs: 500 };
const durationMs = 270000;
const moment = (kind, seconds) => ({ id: `${kind}-${seconds}`, kind, timeMs: seconds * 1000, authoredBeat: seconds * 2 });
const moments = (drops, sections) => ({ drops: drops.map(s => moment('drop', s)), sections: sections.map(s => moment('section', s)) });
const touching = (a, b) => a.startMs <= b.endMs && b.startMs <= a.endMs;

test('when knees block every section, Mixed makes the first switch and drops only the overlapping knee', () => {
  const m = moments([40, 70, 100], [40, 100]);
  const knee = bakeRulebookKnees({ moments: m, durationMs, durations });
  assert.deepEqual(knee.windows.map(w => w.sourceCandidateId), ['drop-40', 'drop-70', 'drop-100']);
  const mixed = bakeRulebookMixed({ moments: m, durationMs, blockedWindows: knee.windows, policy });
  assert.deepEqual(mixed.plan.transitions.map(t => [t.sourceCandidateId, t.cueTimeMs, t.cutTimeMs, t.state.mode]),
    [['section-40', 37600, 40000, 'boxing']]);
  assert.deepEqual(mixed.windows, [{ startMs: 37600, endMs: 40500, kind: 'mixed', sourceCandidateId: 'section-40' }]);
  assert.deepEqual(mixed.droppedKneeIds, ['drop-40']);

  const kept = withoutKnees(knee, mixed.droppedKneeIds);
  assert.deepEqual(kept.windows, knee.windows.slice(1));
  assert.ok(kept.windows.every(w => !touching(w, mixed.windows[0])));
  for (const [index, plan] of kept.kneePlans.entries()) {
    validateMusicalKneePlan(plan, durationMs, 5);
    assert.deepEqual(plan.cues.map(c => c.sourceCandidateId), ['drop-70', 'drop-100']);
    assert.deepEqual(plan.reservations.map(r => r.eventId), plan.cues.map(c => c.eventId));
    // Lead, phases and spacing are unchanged; only the left/right alternation restarts.
    assert.deepEqual(plan.cues.map(c => c.phases), knee.kneePlans[index].cues.slice(1).map(c => c.phases));
    assert.deepEqual(plan.cues.map(c => c.endpointSide), ['left', 'right']);
  }
});

test('real Mixed-aware knees can still block the energy fallback; only that knee is dropped', () => {
  // No section lies in the legal Mixed interval, so the knee reschedule has no
  // section cut to protect and the single energy change sits inside a knee.
  const timing = { anchorMs: 0, tempoSegments: [{ startBeat: 0, bpm: 120 }], stopSegments: [],
    timeSignatureSegments: [{ startBeat: 0, numerator: 4, denominator: 4 }] };
  const bins = [0.2, 0.8].map((rmsRelative, i) => ({ rmsRelative,
    start: { sourceSeconds: 47.6 + i * 4 }, end: { sourceSeconds: 51.6 + i * 4 } }));
  const bundle = { packages: [{ package: { song: { timing }, charts: [{ mode: 'boxing', beats: [{ start: 240 }] }] } }],
    audioManifest: { musicalAnalysis: { timing: { audioLeadInSeconds: 0.5 }, energy: { bins } } } };
  const mixedPolicy = { cueLeadMs: 1500, recoveryMs: 1000 };
  const m = moments([28, 52, 76], [20]);
  const knee = bakeRulebookKnees({ moments: m, durationMs: 120000, durations, bundle, mixedPolicy });
  assert.deepEqual(knee.windows.map(w => w.sourceCandidateId), ['drop-28', 'drop-52', 'drop-76']);
  const mixed = bakeRulebookMixed({ moments: m, durationMs: 120000, blockedWindows: knee.windows, policy: mixedPolicy, bundle });
  assert.deepEqual(mixed.plan.transitions.map(t => [t.sourceCandidateKind, t.sourceCandidateId, t.cutTimeMs]), [['authored', 'energy-fallback:1', 52125]]);
  assert.deepEqual(mixed.droppedKneeIds, ['drop-52']);
  const kept = withoutKnees(knee, mixed.droppedKneeIds);
  for (const plan of kept.kneePlans) {
    validateMusicalKneePlan(plan, 120000, 5);
    assert.deepEqual(plan.cues.map(c => c.phases.contactMs), [28000, 76000]);
  }
  assert.ok(kept.windows.every(w => !touching(w, mixed.windows[0])));
});

test('if that switch would leave no knee, the typed Mixed error remains', () => {
  const m = moments([40], [40]);
  const knee = bakeRulebookKnees({ moments: m, durationMs, durations });
  assert.equal(knee.windows.length, 1);
  assert.throws(() => bakeRulebookMixed({ moments: m, durationMs, blockedWindows: knee.windows, policy }),
    /1 eligible real section anchor after knee priority; found 0/);
});
