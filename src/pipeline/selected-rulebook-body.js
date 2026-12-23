// @ts-check
import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { rulebookGridPoint } from './selected-rulebook-moments.js';
import { sharedLastTargetMs, transitionTailMs } from './stance-actions.js';
// Rulebook-v1 body scheduling. These private windows REPLACE conflicting ordinary
// targets in the derived producer; they are not natural-gap or runtime immunity.
const kneeHands = [['left'], ['left', 'right'], ['right']];
const kneeSpacingMs = 20000;
const mixedDwellMs = 30000;
// Rings/grab, then a full READY second, one strike, then a short respite.
const kneePhases = { prepareMs: 2000, holdMs: 1000, descentMs: 600, recoveryMs: 800 };
const beforeMs = kneePhases.prepareMs + kneePhases.holdMs + kneePhases.descentMs;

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

// Use one snapped energy peak, or a strong beat near the midpoint. Check both
// sides of a protected switch so an otherwise empty song can still have a knee.
function fallbackKnee(bundle, durationMs, eligible, protectedCut) {
  const timing = bundle.packages[0].package.song.timing;
  const analysis = bundle.audioManifest.musicalAnalysis;
  const seconds = point => point.chartSeconds ?? point.sourceSeconds + analysis.timing.audioLeadInSeconds;
  const bins = (analysis.energy?.bins ?? []).filter(bin => bin.rmsRelative > 0)
    .sort((a, b) => b.rmsRelative - a.rmsRelative);
  for (const bin of bins) {
    const point = rulebookGridPoint(timing, (seconds(bin.start) + seconds(bin.end)) * 500);
    if (eligible(point.timeMs)) return { ...point, kind: 'energy', id: `energy-${point.authoredBeat}` };
  }
  const map = createAuthoredBeatToTimelineMs(timing);
  const middle = Math.max(beforeMs, durationMs / 2);
  const targets = [middle];
  if (protectedCut) targets.push(protectedCut.startMs - kneePhases.recoveryMs, protectedCut.endMs + beforeMs);
  const candidates = [];
  for (const target of targets) {
    const beat = rulebookGridPoint(timing, target, 'floor').authoredBeat;
    const downbeat = Math.floor(beat / 4) * 4;
    for (const authoredBeat of [downbeat, downbeat + 4, downbeat - 4]) {
      if (authoredBeat < 0) continue;
      const timeMs = map(authoredBeat);
      if (eligible(timeMs)) candidates.push({ authoredBeat, timeMs, kind: 'grid', id: `grid-${authoredBeat}` });
    }
  }
  return candidates.sort((a, b) => Math.abs(a.timeMs - middle) - Math.abs(b.timeMs - middle))[0];
}

/** Schedule all three native hand profiles from the same contact times. */
export function bakeRulebookKnees({ moments, durationMs, durations, bundle = undefined, mixedPolicy = undefined }) {
  duration(durationMs);
  if (!durations || Object.keys(kneePhases).some(key => durations[key] !== kneePhases[key]) || Object.keys(durations).length !== 4) {
    throw new TypeError('Rulebook knees require full 2000/1000/600/800 phases');
  }
  const drops = orderedMoments(moments, 'drop');
  const sections = orderedMoments(moments, 'section');
  const conflicts = (timeMs, cut) => timeMs - beforeMs <= cut.endMs && timeMs + durations.recoveryMs >= cut.startMs;
  function schedule(protectedCut = undefined) {
    const eligible = timeMs => timeMs >= beforeMs && timeMs + durations.recoveryMs <= durationMs &&
      (!protectedCut || !conflicts(timeMs, protectedCut));
    const accepted = [];
    for (const candidates of [drops, sections]) {
      for (const moment of candidates) {
        if (!eligible(moment.timeMs) || (accepted.length && moment.timeMs - accepted.at(-1).timeMs < kneeSpacingMs)) continue;
        accepted.push(moment);
        if (accepted.length === 6) break;
      }
      if (accepted.length) return accepted;
    }
    const fallback = bundle && durationMs >= beforeMs + durations.recoveryMs && fallbackKnee(bundle, durationMs, eligible, protectedCut);
    return fallback ? [fallback] : [];
  }
  let accepted = schedule();
  if (mixedPolicy && accepted.length) {
    // Keep knee priority unless it would eliminate every legal first switch.
    // Reschedule from the original list so a formerly too-close drop can win.
    const cuts = sections.filter(({ timeMs }) => timeMs >= mixedDwellMs && timeMs < durationMs - transitionTailMs &&
      timeMs >= mixedPolicy.cueLeadMs && timeMs + mixedPolicy.recoveryMs <= durationMs)
      .map(({ timeMs }) => ({ startMs: timeMs - mixedPolicy.cueLeadMs, endMs: timeMs + mixedPolicy.recoveryMs }));
    if (cuts.length && cuts.every(cut => accepted.some(moment => conflicts(moment.timeMs, cut)))) accepted = schedule(cuts[0]);
  }
  const kneePlans = kneeHands.map(hands => {
    const cues = accepted.map((moment, index) => {
      const contactMs = moment.timeMs;
      // The grab-hand profile does not choose the striking knee.
      const endpointSide = index % 2 === 0 ? 'left' : 'right';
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
  return { kneePlans, windows, unavailable: accepted.length === 0 };
}

/** Remove whole knee cues by source; later cues keep their timing and re-alternate sides. */
export function withoutKnees(knee, sourceIds) {
  if (!sourceIds?.length) return knee;
  const drop = new Set(sourceIds);
  const kneePlans = knee.kneePlans.map(plan => {
    const cues = plan.cues.filter(cue => !drop.has(cue.sourceCandidateId)).map((cue, index) => {
      const endpointSide = index % 2 === 0 ? 'left' : 'right';
      return { ...cue, endpointSide, actionType: endpointSide === 'left' ? 'knee_drop_left' : 'knee_drop_right',
        placement: { kind: 'calibrated_upper_reach', side: endpointSide } };
    });
    const kept = new Set(cues.map(cue => cue.eventId));
    return { ...plan, cues, reservations: plan.reservations.filter(r => kept.has(r.eventId)) };
  });
  return { ...knee, kneePlans, windows: knee.windows.filter(window => !drop.has(window.sourceCandidateId)) };
}

function playableCutoffMs(bundle, cutoffMs) {
  if (!bundle?.packages?.length) return cutoffMs;
  return Math.min(cutoffMs, sharedLastTargetMs(bundle.packages, { initialState: { mode: 'boxing' }, transitions: [] }) - transitionTailMs);
}

// Only when the legal interval contains no section, use the strongest
// measured change between adjacent energy bins on the authored grid.
function energyCut(bundle, firstCutMs, cutoffMs, blockedWindows, policy, playableMs = Infinity) {
  const analysis = bundle?.audioManifest?.musicalAnalysis;
  const bins = analysis?.energy?.bins ?? [];
  if (bins.length < 2) return;
  // A single fallback ends in Boxing. Bound it by every level's last punch,
  // not by a silent audio tail. The edited packages are checked again later;
  // a re-pick passes their tighter cutoff as playableMs.
  const latest = Math.min(playableCutoffMs(bundle, cutoffMs), playableMs);
  let best, strongest = 0;
  for (let i = 1; i < bins.length; i++) {
    const { start, rmsRelative } = bins[i];
    const previous = bins[i - 1].rmsRelative;
    if (!Number.isFinite(previous) || !Number.isFinite(rmsRelative)) continue;
    const change = Math.abs(rmsRelative - previous);
    if (change <= strongest) continue;
    const seconds = Number.isFinite(start?.chartSeconds) ? start.chartSeconds : start?.sourceSeconds + analysis.timing.audioLeadInSeconds;
    if (!Number.isFinite(seconds)) continue;
    const point = rulebookGridPoint(bundle.packages[0].package.song.timing, seconds * 1000);
    const cue = point.timeMs - policy.cueLeadMs, end = point.timeMs + policy.recoveryMs;
    if (point.timeMs < firstCutMs || point.timeMs >= latest || end > cutoffMs + transitionTailMs ||
        blockedWindows.some(w => w.startMs <= end && cue <= w.endMs)) continue;
    strongest = change;
    best = { ...point, kind: 'authored', id: `energy-fallback:${i}` };
  }
  return best;
}

/** Start in Flow; preserve 30 seconds of dwell and the final 30 seconds. */
export function bakeRulebookMixed({ moments, durationMs, blockedWindows, policy, bundle = undefined, playableMs = Infinity }) {
  duration(durationMs);
  if (!policy || !Number.isFinite(policy.cueLeadMs) || policy.cueLeadMs < 0 || !Number.isFinite(policy.recoveryMs) || policy.recoveryMs < 0) {
    throw new TypeError('Explicit finite nonnegative Mixed cue/recovery policy required');
  }
  if (!Array.isArray(blockedWindows) || blockedWindows.some(window => !window || !Number.isFinite(window.startMs) || window.startMs < 0 ||
      !Number.isFinite(window.endMs) || window.endMs < window.startMs)) throw new TypeError('Valid higher-priority blocked windows required');
  const sections = orderedMoments(moments, 'section');
  const firstCutMs = Math.max(mixedDwellMs, policy.cueLeadMs);
  const cutoffMs = durationMs - transitionTailMs;
  // A first-switch window shorter than one dwell that holds no section and no
  // legal energy change, even ignoring knees, is a length limit, not an error.
  const latestMs = firstCutMs < cutoffMs ? playableCutoffMs(bundle, cutoffMs) : cutoffMs;
  const tooShort = firstCutMs >= cutoffMs || durationMs < firstCutMs + policy.recoveryMs ||
    (latestMs - firstCutMs < mixedDwellMs && !sections.some(s => s.timeMs >= firstCutMs && s.timeMs < latestMs) &&
      !energyCut(bundle, firstCutMs, cutoffMs, [], policy));
  function pick(blocked) {
    const candidates = [...sections], transitions = [], windows = [];
    let previousCutMs = 0;
    if (!sections.some(s => s.timeMs >= firstCutMs && s.timeMs < cutoffMs)) {
      const fallback = energyCut(bundle, firstCutMs, cutoffMs, blocked, policy, playableMs);
      if (fallback) candidates.push(fallback);
    }
    for (const moment of candidates) {
      const cutTimeMs = moment.timeMs, cueTimeMs = cutTimeMs - policy.cueLeadMs, endMs = cutTimeMs + policy.recoveryMs;
      if (cutTimeMs >= cutoffMs || cutTimeMs - previousCutMs < mixedDwellMs || cueTimeMs < 0 || endMs > durationMs ||
          (windows.length && cueTimeMs <= windows.at(-1).endMs) ||
          blocked.some(window => window.startMs <= endMs && cueTimeMs <= window.endMs)) continue;
      transitions.push({ id: `mixed:${moment.kind}:${moment.id}`, sourceCandidateId: moment.id, sourceCandidateKind: moment.kind,
        cueTimeMs, cutTimeMs, authoredBeat: moment.authoredBeat, state: { mode: transitions.length % 2 === 0 ? 'boxing' : 'flow' } });
      windows.push({ startMs: cueTimeMs, endMs, kind: 'mixed', sourceCandidateId: moment.id });
      previousCutMs = cutTimeMs;
    }
    return { transitions, windows };
  }
  let transitions = [], windows = [], droppedKneeIds = [];
  if (!tooShort) {
    ({ transitions, windows } = pick(blockedWindows));
    if (!transitions.length) {
      // Knees took every legal switch. Make the first one anyway and give up
      // only the knee(s) touching its cue-to-recovery span, never every knee.
      const knees = blockedWindows.filter(window => window.kind === 'knee');
      const retry = pick(blockedWindows.filter(window => window.kind !== 'knee'));
      const cut = retry.windows[0];
      const dropped = cut ? knees.filter(window => window.startMs <= cut.endMs && cut.startMs <= window.endMs) : [];
      if (dropped.length && dropped.length < knees.length) {
        transitions = retry.transitions.slice(0, 1);
        windows = retry.windows.slice(0, 1);
        droppedKneeIds = dropped.map(window => window.sourceCandidateId);
      }
    }
    if (transitions.length < 1) throw new RangeError(`Rulebook Mixed needs 1 eligible real section anchor after knee priority; found ${transitions.length}`);
  }
  return { plan: { variant: 'mixed', initialState: { mode: 'flow' }, transitions, cueDurationMs: policy.cueLeadMs }, windows, droppedKneeIds, unavailable: tooShort };
}
