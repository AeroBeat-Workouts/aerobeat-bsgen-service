import assert from 'node:assert/strict';
import test from 'node:test';
import { validateMusicalKneePlan } from '@aerobeat/web-content-authoring/musical-variant-annotations';
import { validateMusicalVariantAnnotations } from '@aerobeat/web-content-authoring';
import { bakeRulebookKnees, bakeRulebookMixed } from '../src/pipeline/selected-rulebook-body.js';

// Producer scheduling fixtures, not claims about the genuine installed songs.
const durations = { prepareMs: 2000, holdMs: 1000, descentMs: 600, recoveryMs: 800 };
const policy = { cueLeadMs: 2400, recoveryMs: 500, maximumShiftMs: 2000, minimumSpacingMs: 8000, beatStep: 0.25 };
const moment = (kind, seconds, id = `${kind}-${seconds}`) => ({ id, kind, timeMs: seconds * 1000, authoredBeat: seconds * 2, energy: 0.7 });
const moments = (drops = [], sections = []) => ({ drops: drops.map(s => moment('drop', s)), sections: sections.map(s => moment('section', s)) });
const knee = (m, durationMs = 270000) => bakeRulebookKnees({ moments: m, durationMs, durations });
const mixed = (m, blockedWindows = [], durationMs = 270000) => bakeRulebookMixed({ moments: m, durationMs, blockedWindows, policy });
const touching = (a, b) => a.startMs <= b.endMs && b.startMs <= a.endMs;

test('knees schedule three to six genuine drop anchors, twenty-second spacing and all native hand profiles', () => {
  const input = moments([1, 10, 15, 30, 50, 70, 90, 110, 130, 150]);
  const out = knee(input);
  assert.equal(out.unavailable, false);
  assert.equal(out.windows.length, 6);
  assert.deepEqual(out.kneePlans.map(p => p.hands), [['left'], ['left', 'right'], ['right']]);
  for (const plan of out.kneePlans) {
    validateMusicalKneePlan(plan, 270000, 5);
    assert.equal(plan.cues.length, 6);
    assert.deepEqual(plan.durations, durations);
    for (const [index, cue] of plan.cues.entries()) {
      assert.ok(input.drops.some(m => m.id === cue.sourceCandidateId && m.timeMs === cue.phases.contactMs));
      assert.deepEqual(Object.values(cue.phases).slice(1).map((v, i) => v - Object.values(cue.phases)[i]), [2000, 1000, 600, 800]);
      if (index) assert.ok(cue.phases.contactMs - plan.cues[index - 1].phases.contactMs >= 20000);
      assert.deepEqual(plan.reservations[index], { eventId: cue.eventId, hands: plan.hands, startMs: cue.phases.prepareStartMs, endMs: cue.phases.recoveryEndMs });
    }
  }
  for (const plan of out.kneePlans) {
    assert.deepEqual(plan.cues.map(c => c.endpointSide), ['left', 'right', 'left', 'right', 'left', 'right']);
    assert.ok(plan.cues.every(c => c.actionType === `knee_drop_${c.endpointSide}` && c.placement.side === c.endpointSide));
  }
  assert.ok(out.windows.every(w => w.kind === 'knee' && w.endMs - w.startMs === 4400));
});

test('one complete real drop is enough; only zero eligible drops is unavailable', () => {
  const m = moments([3.6]);
  const short = knee(m, 4399);
  assert.equal(short.unavailable, true);
  assert.deepEqual(short.windows, []);
  assert.ok(short.kneePlans.every(p => p.cues.length === 0 && p.reservations.length === 0));
  for (const p of short.kneePlans) validateMusicalKneePlan(p, 4399, 5);
  const exact = knee(m, 4400);
  assert.equal(exact.unavailable, false);
  assert.ok(exact.kneePlans.every(p => p.cues.length === 1 && p.cues[0].endpointSide === 'left'));
  assert.equal(knee(moments([5, 10, 15])).kneePlans[0].cues.length, 1);
  assert.equal(knee(moments([5, 26])).kneePlans[0].cues.length, 2);
  assert.equal(knee(moments([])).unavailable, true);
  assert.equal(knee(moments([1, 2])).unavailable, true);
});

test('Mixed uses actual section anchors, begins Flow and alternates after thirty-second dwell', () => {
  const m = moments([], [0, 10, 29, 30, 40, 59, 60, 89, 90, 120, 150]);
  const out = mixed(m);
  assert.equal(out.unavailable, false);
  assert.deepEqual(out.plan.initialState, { mode: 'flow' });
  assert.deepEqual(out.plan.transitions.map(t => t.cutTimeMs), [30000, 60000, 90000, 120000, 150000]);
  assert.deepEqual(out.plan.transitions.map(t => t.state.mode), ['boxing', 'flow', 'boxing', 'flow', 'boxing']);
  assert.equal(out.plan.cueDurationMs, 2400);
  let last = 0;
  for (const [index, cut] of out.plan.transitions.entries()) {
    assert.ok(cut.cutTimeMs - last >= 30000); last = cut.cutTimeMs;
    const source = m.sections.find(m => m.id === cut.sourceCandidateId);
    assert.equal(cut.sourceCandidateKind, 'section');
    assert.equal(cut.authoredBeat, source.authoredBeat);
    assert.equal(cut.cutTimeMs, source.timeMs);
    assert.equal(cut.cutTimeMs - cut.cueTimeMs, 2400);
    assert.deepEqual(out.windows[index], { startMs: cut.cueTimeMs, endMs: cut.cutTimeMs + 500, kind: 'mixed', sourceCandidateId: cut.sourceCandidateId });
  }
});

test('higher-priority knee windows win, including touching endpoints, without moving or inventing a section', () => {
  const m = moments([], [30, 60, 90, 120]);
  const blocked = [{ startMs: 20000, endMs: 27600, kind: 'knee', sourceCandidateId: 'drop-a' }];
  const out = mixed(m, blocked);
  assert.deepEqual(out.plan.transitions.map(t => t.cutTimeMs), [60000, 90000, 120000]);
  assert.ok(out.windows.every(w => !blocked.some(b => touching(w, b))));
  assert.throws(() => mixed(m, [{ startMs: 0, endMs: 270000 }]), /1 eligible real section anchor after knee priority; found 0/);
});

test('Mixed holds its final thirty seconds, including the exact boundary', () => {
  const m = moments([], [10, 20, 30]);
  for (const durationMs of [30499, 30500, 60000]) {
    const short = mixed(m, [], durationMs);
    assert.equal(short.unavailable, true);
    assert.deepEqual(short.plan.transitions, []);
    assert.deepEqual(short.windows, []);
  }
  const held = mixed(moments([], [30, 60, 61]), [], 90000);
  assert.deepEqual(held.plan.transitions.map(t => t.cutTimeMs), [30000]);
  assert.equal(held.windows.length, 1);
  for (const durationMs of [60001, 270000]) {
    const out = mixed(m, [], durationMs);
    assert.equal(out.unavailable, false);
    assert.deepEqual(out.plan.initialState, { mode: 'flow' });
    assert.deepEqual(out.plan.transitions, [{ id: 'mixed:section:section-30', sourceCandidateId: 'section-30', sourceCandidateKind: 'section',
      cueTimeMs: 27600, cutTimeMs: 30000, authoredBeat: 60, state: { mode: 'boxing' } }]);
    assert.deepEqual(out.windows, [{ startMs: 27600, endMs: 30500, kind: 'mixed', sourceCandidateId: 'section-30' }]);
  }
  assert.throws(() => mixed(moments([], [10, 20])), /1 eligible real section anchor after knee priority; found 0/);
  // Under one dwell of first-switch window with no section is a length limit; with a
  // section there, blocked anchors stay a typed error.
  for (const durationMs of [60501, 89999]) assert.equal(mixed(moments([], [10, 20]), [], durationMs).unavailable, true);
  assert.throws(() => mixed(moments([], [10, 20]), [], 90000), /1 eligible real section anchor after knee priority; found 0/);
  assert.throws(() => mixed(moments([], [31]), [{ startMs: 0, endMs: 70000 }], 70000), /1 eligible real section anchor after knee priority; found 0/);
});

test('joint knees and Mixed use the closed schema5 knee contract with no private window fields', () => {
  const m = moments([10, 35, 55, 75, 110, 135, 160, 185, 210, 235, 260], [0, 20, 30, 40, 60, 90, 120, 150, 180, 210, 240]);
  const k = knee(m), x = mixed(m, k.windows);
  assert.ok(k.kneePlans.every(p => p.cues.length >= 3));
  assert.ok(x.plan.transitions.length >= 2);
  assert.ok(x.windows.every(w => !k.windows.some(k => touching(w, k))));
  const annotation = { schema: 'aerobeat.musical-variants', schemaVersion: 5, plannerVersion: '5.0.0', durationMs: 270000,
    policy, lateJudgementMs: 1000, activityIntervalsMs: [], stanceActions: [],
    chartBindings: [{ packageId: 'fixture-package', packageHash: `sha256:${'a'.repeat(64)}`, chartIds: ['fixture-chart'] }],
    plans: [x.plan], kneePlans: k.kneePlans };
  assert.equal(validateMusicalVariantAnnotations(annotation), annotation);
  assert.equal(Object.hasOwn(annotation, 'windows'), false);
  assert.equal(Object.hasOwn(annotation, 'unavailable'), false);
});

test('scheduling is deterministic, input-immutable and preserves already-snapped times without another lead', () => {
  const m = moments([10, 30, 50, 70], [30, 60, 90]);
  m.drops.reverse(); m.sections.reverse();
  const before = structuredClone(m);
  for (const a of [m.drops, m.sections]) { a.forEach(Object.freeze); Object.freeze(a); }
  Object.freeze(m);
  const a = knee(m), b = knee(before);
  assert.deepEqual(a, b);
  assert.deepEqual(m, before);
  assert.equal(a.kneePlans[0].cues[0].phases.contactMs, 10000);
  const blocked = Object.freeze([]);
  assert.deepEqual(mixed(m, blocked), mixed(before));
  a.kneePlans[0].durations.holdMs = 999;
  assert.equal(a.kneePlans[1].durations.holdMs, 1000);
  assert.equal(durations.holdMs, 1000);
});

test('invalid moments, durations, phase shortening and blocked-window inputs are rejected explicitly', () => {
  const m = moments([10, 30, 50], [30, 60]);
  assert.throws(() => knee(m, NaN), /duration/);
  assert.throws(() => knee(m, -1), /duration/);
  assert.throws(() => bakeRulebookKnees({ moments: m, durationMs: 270000, durations: { ...durations, prepareMs: 1000 } }), /full 2000/);
  assert.throws(() => bakeRulebookKnees({ moments: m, durationMs: 270000, durations: { ...durations, holdMs: 600 } }), /2000\/1000\/600\/800/);
  assert.throws(() => knee({ drops: [{ ...m.drops[0], timeMs: Infinity }], sections: [] }), /Invalid/);
  assert.throws(() => knee({ drops: [m.drops[0], m.drops[0]], sections: [] }), /duplicate/);
  assert.throws(() => mixed({ sections: [{ ...m.sections[0], kind: 'drop' }], drops: [] }), /Invalid/);
  assert.throws(() => mixed(m, [{ startMs: 10, endMs: 0 }]), /blocked windows/);
  assert.throws(() => bakeRulebookMixed({ moments: m, durationMs: 270000, blockedWindows: [], policy: { ...policy, cueLeadMs: -1 } }), /policy/);
});
