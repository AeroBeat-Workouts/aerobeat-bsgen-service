// @ts-check
// Rulebook-v1 body scheduling. These private windows REPLACE conflicting ordinary
// targets in the derived producer; they are not natural-gap or runtime immunity.
const kneeHands = [['left'], ['left', 'right'], ['right']];
const kneeSpacingMs = 20000;
const mixedDwellMs = 30000;
const kneePhases = { prepareMs: 2000, holdMs: 600, descentMs: 600, recoveryMs: 800 };

function duration(value) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('Finite nonnegative song duration required');
}

function orderedMoments(moments, kind) {
  const entries = moments?.[kind === 'drop' ? 'drops' : 'sections'];
  if (!Array.isArray(entries)) throw new TypeError(`Rulebook ${kind} moments required`);
  const ids = new Set();
  for (const entry of entries) {
    if (!entry || entry.kind !== kind || typeof entry.id !== 'string' || !entry.id.length || ids.has(entry.id) ||
        !Number.isFinite(entry.timeMs) || entry.timeMs < 0 || !Number.isFinite(entry.authoredBeat) || entry.authoredBeat < 0) {
      throw new TypeError(`Invalid or duplicate rulebook ${kind} moment`);
    }
    ids.add(entry.id);
  }
  // Inputs are already canonically snapped and lead-aligned. Do not remap them.
  return [...entries].sort((a, b) => a.timeMs - b.timeMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Return the existing native three-profile knee shape and one shared private
 * replacement window per real drop. A long song with insufficient actual anchors
 * is a producer error, not a successful ON-zero or a fabricated fallback.
 */
export function bakeRulebookKnees({ moments, durationMs, durations }) {
  duration(durationMs);
  if (!durations || Object.keys(kneePhases).some(key => durations[key] !== kneePhases[key]) || Object.keys(durations).length !== 4) {
    throw new TypeError('Rulebook knees require full 2000/600/600/800 phases');
  }
  const drops = orderedMoments(moments, 'drop');
  const beforeMs = durations.prepareMs + durations.holdMs + durations.descentMs;
  const tooShort = durationMs < beforeMs + 2 * kneeSpacingMs + durations.recoveryMs;
  const accepted = [];
  if (!tooShort) {
    for (const moment of drops) {
      if (moment.timeMs < beforeMs || moment.timeMs + durations.recoveryMs > durationMs ||
          (accepted.length && moment.timeMs - accepted.at(-1).timeMs < kneeSpacingMs)) continue;
      accepted.push(moment);
      if (accepted.length === 6) break;
    }
    if (accepted.length < 3) throw new RangeError(`Rulebook knees need 3 eligible real drop anchors; found ${accepted.length}`);
  }
  const kneePlans = kneeHands.map(hands => {
    const cues = accepted.map((moment, index) => {
      const contactMs = moment.timeMs;
      const endpointSide = hands.length === 1 ? hands[0] : index % 2 === 0 ? 'left' : 'right';
      return { eventId: `knee:${hands.join('+')}:drop:${moment.id}`, sourceCandidateId: moment.id, hands: [...hands], endpointSide,
        actionType: endpointSide === 'left' ? 'knee_drop_left' : 'knee_drop_right',
        placement: { kind: 'calibrated_upper_reach', side: endpointSide },
        phases: { prepareStartMs: contactMs - beforeMs, holdStartMs: contactMs - durations.holdMs - durations.descentMs,
          descentStartMs: contactMs - durations.descentMs, contactMs, recoveryEndMs: contactMs + durations.recoveryMs } };
    });
    return { hands: [...hands], durations: { ...durations }, cues,
      reservations: cues.map(cue => ({ eventId: cue.eventId, hands: [...hands], startMs: cue.phases.prepareStartMs, endMs: cue.phases.recoveryEndMs })) };
  });
  const windows = accepted.map(moment => ({ startMs: moment.timeMs - beforeMs, endMs: moment.timeMs + durations.recoveryMs,
    kind: 'knee', sourceCandidateId: moment.id }));
  return { kneePlans, windows, unavailable: tooShort };
}

/** Start in Flow; each genuine section switch follows at least30 seconds in its
 * current mode. Knee windows win; no ordinary-chart activity is consulted here.
 */
export function bakeRulebookMixed({ moments, durationMs, blockedWindows, policy }) {
  duration(durationMs);
  if (!policy || !Number.isFinite(policy.cueLeadMs) || policy.cueLeadMs < 0 || !Number.isFinite(policy.recoveryMs) || policy.recoveryMs < 0) {
    throw new TypeError('Explicit finite nonnegative Mixed cue/recovery policy required');
  }
  if (!Array.isArray(blockedWindows) || blockedWindows.some(window => !window || !Number.isFinite(window.startMs) || window.startMs < 0 ||
      !Number.isFinite(window.endMs) || window.endMs < window.startMs)) throw new TypeError('Valid higher-priority blocked windows required');
  const sections = orderedMoments(moments, 'section');
  const firstCutMs = Math.max(mixedDwellMs, policy.cueLeadMs);
  const betweenCutsMs = Math.max(mixedDwellMs, policy.cueLeadMs + policy.recoveryMs);
  const tooShort = durationMs < firstCutMs + betweenCutsMs + policy.recoveryMs;
  const transitions = [], windows = [];
  let previousCutMs = 0;
  if (!tooShort) {
    for (const moment of sections) {
      const cutTimeMs = moment.timeMs, cueTimeMs = cutTimeMs - policy.cueLeadMs, endMs = cutTimeMs + policy.recoveryMs;
      if (cutTimeMs - previousCutMs < mixedDwellMs || cueTimeMs < 0 || endMs > durationMs ||
          (windows.length && cueTimeMs <= windows.at(-1).endMs) ||
          blockedWindows.some(window => window.startMs <= endMs && cueTimeMs <= window.endMs)) continue;
      transitions.push({ id: `mixed:section:${moment.id}`, sourceCandidateId: moment.id, sourceCandidateKind: 'section',
        cueTimeMs, cutTimeMs, authoredBeat: moment.authoredBeat, state: { mode: transitions.length % 2 === 0 ? 'boxing' : 'flow' } });
      windows.push({ startMs: cueTimeMs, endMs, kind: 'mixed', sourceCandidateId: moment.id });
      previousCutMs = cutTimeMs;
    }
    if (transitions.length < 2) throw new RangeError(`Rulebook Mixed needs 2 eligible real section anchors after knee priority; found ${transitions.length}`);
  }
  return { plan: { variant: 'mixed', initialState: { mode: 'flow' }, transitions, cueDurationMs: policy.cueLeadMs }, windows, unavailable: tooShort };
}
