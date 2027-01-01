// @ts-check
// Approved song-modifier rulebook v1. The producer makes real space in a derived
// family; original charts/audio, native judgement and the public DTO are unchanged.
import { validateMusicalVariantAnnotations } from '@aerobeat/web-content-authoring';
import { musicalTransitionCueDurationsMs } from '../domain/musical-variants.js';
import { applySelectedMusicalEdits } from './selected-musical-edits.js';
import { selectedPresentationSpan } from './selected-musical-windows.js';
import { readRulebookMoments } from './selected-rulebook-moments.js';
import { bakeRulebookKnees, bakeRulebookMixed, withoutKnees } from './selected-rulebook-body.js';
import { phraseStances, sharedLastTargetMs, stanceFollowMs, stanceFollowTargets, stanceFollowUp, transitionTailMs } from './stance-actions.js';
import { bakeRulebookLanes, laneCueGapMs } from './selected-rulebook-lanes.js';

export const selectedMusicalReservationPolicy = Object.freeze({ presentationPreludeMs: 1000, nativeEarlyMs: 180 });
export function selectedMusicalConfiguration(selection) {
  return {
    // A difficulty may end its notes before the original audio ends. Genuine
    // selected moves may use that remaining audio, not the shortest chart tail.
    useAudioEndpoint: true,
    // No fixed lane cadence. Each producer enforces its own complete windows;
    // knee spacing is20s and Mixed dwell30s, not this shared lower bound.
    policy: { cueLeadMs: 1500, recoveryMs: 1000, maximumShiftMs: 2000, minimumSpacingMs: 0, beatStep: 0.25 },
    lateJudgementMs: 1000, activityIntervalsMs: [],
    ...(selection.knees ? { knees: { profiles: [['left'], ['left', 'right'], ['right']], durations: { prepareMs: 2000, holdMs: 1000, descentMs: 600, recoveryMs: 800 } } } : {}),
  };
}

/** Private choreography windows are NOT a new transport or runtime immunity. */
export async function bakeSelectedMusicalAnnotations(bundle, selection, configuration, reservations) {
  if (!selection.knees && selection.mode === 'flow' && selection.lane === 'off') return undefined;
  const { durationMs } = reservations;
  const moments = readRulebookMoments(bundle, durationMs);
  const plannedKnee = selection.knees
    ? bakeRulebookKnees({ bundle, moments, durationMs, durations: configuration.knees.durations,
      mixedPolicy: selection.mode === 'mixed' ? configuration.policy : undefined })
    : { kneePlans: undefined, windows: [], unavailable: false };
  if (selection.knees && !plannedKnee.unavailable && (!plannedKnee.kneePlans?.length || plannedKnee.kneePlans.some(plan => plan.cues.length < 1))) throw new TypeError('Rulebook requires at least one real knee strike');
  let baked = await bakeModes(bundle, selection, configuration, moments, durationMs, plannedKnee);
  // In a very short song the knee window can cover every note of a chart. Such a
  // song has no room for a knee strike, like one that is shorter than the window.
  if (plannedKnee.windows.length && hasEmptyChart(baked.result.packages)) {
    const noKnee = { ...withoutKnees(plannedKnee, plannedKnee.windows.map(window => window.sourceCandidateId)), unavailable: true };
    const retry = await bakeModes(bundle, selection, configuration, moments, durationMs, noKnee);
    if (!hasEmptyChart(retry.result.packages)) baked = retry;
  }
  return bindAnnotation(bundle, selection, configuration, reservations, baked.knee, baked.result);
}

const hasEmptyChart = packages => packages.some(entry => entry.package.charts.some(chart => chart.beats.length === 0));

async function bakeModes(bundle, selection, configuration, moments, durationMs, plannedKnee) {
  const bakeMixed = sections => bakeRulebookMixed({ bundle, moments: { ...moments, sections }, durationMs, blockedWindows: plannedKnee.windows, policy: configuration.policy });
  let mixed = selection.mode === 'mixed'
    ? bakeMixed(moments.sections)
    : { plan: undefined, windows: [], unavailable: false };
  if (selection.mode === 'mixed' && !mixed.unavailable && (mixed.plan?.transitions.length ?? 0) < 1) throw new TypeError('Rulebook requires at least one mode switch');
  let knee = withoutKnees(plannedKnee, mixed.droppedKneeIds);
  // Removing a cut changes the active stream and lane preparation. Retry from
  // originals with a strictly shorter prefix, never regenerating rejected cuts.
  let result = await editForModes(bundle, selection, configuration, moments, durationMs, knee, mixed), retried = false;
  while (mixed.plan?.transitions.length && mixed.plan.transitions.at(-1).cutTimeMs >= result.cutoffMs) {
    const tail = new RangeError('Rulebook Mixed needs 1 eligible real section anchor before the final 30 seconds; found 0');
    if (mixed.plan.transitions.length === 1) {
      // The audio cutoff admitted a section the playable-target cutoff rejects.
      // Pick again from sections before that cutoff, so an earlier legal section
      // or, failing one, the measured energy change can apply under the same rules.
      const { cutoffMs } = result, sections = moments.sections.filter(s => s.timeMs < cutoffMs);
      if (retried || mixed.plan.transitions[0].sourceCandidateKind !== 'section') throw tail;
      retried = true;
      // Length was already judged on the first pick; a re-pick that comes back
      // too short means edits removed the anchor, which stays a typed error.
      try { mixed = bakeMixed(sections); } catch { throw tail; }
      if (mixed.unavailable) throw tail;
      knee = withoutKnees(plannedKnee, mixed.droppedKneeIds);
    } else {
      mixed.plan.transitions.pop();
      mixed.windows.pop();
    }
    result = await editForModes(bundle, selection, configuration, moments, durationMs, knee, mixed);
  }
  return { knee, result };
}

async function editForModes(bundle, selection, configuration, moments, durationMs, knee, mixed) {
  const lane = selection.lane !== 'off'
    ? await bakeRulebookLanes({ bundle, selection, configuration, moments, durationMs, blockedWindows: [...knee.windows, ...mixed.windows], mixedPlan: mixed.plan })
    : { plan: undefined, windows: [], editsByPackage: [], unavailable: false };
  if (selection.lane !== 'off' && !lane.unavailable && (lane.plan?.transitions.length ?? 0) < 2) throw new TypeError('Rulebook requires a complete visible lane route');

  // Lane edits already carry their own per-chart windows and hit limits.
  const windows = [...knee.windows, ...mixed.windows];
  const modePlan = selection.mode === 'boxing'
    ? { variant: 'mixed', initialState: { mode: 'boxing' }, transitions: [] } : mixed.plan;
  const editPackages = stanceWindows => Promise.all(bundle.packages.map(async (entry, index) => {
    const laneEdits = lane.editsByPackage[index];
    const declared = entry.package.charts.flatMap(chart => (chart.mode === 'boxing' ? [...windows, ...stanceWindows] : windows).map(window => ({ chartId: chart.chartId, startMs: window.startMs, endMs: window.endMs })));
    if (!declared.length && !laneEdits?.windows.length && !laneEdits?.additions.length) return entry;
    // Replacing a choreography window also removes conflicting original body or
    // held activity as a whole. Never leave half an original action or waive a
    // native collision check. Added preparation is authored after these removals.
    return applySelectedMusicalEdits(entry, [...declared, ...(laneEdits?.windows ?? [])], laneEdits?.additions ?? [],
      beat => selectedPresentationSpan(beat, entry.package, configuration), () => true);
  }));
  let packages = await editPackages([]);
  const endpoint = modePlan ? Math.min(durationMs, sharedLastTargetMs(packages, modePlan)) : durationMs;
  // Block each lane cue..cut plus laneCueGapMs either side, so no stance switch lands near a lane cue.
  const laneGaps = (lane.plan?.transitions ?? []).map(cut => ({ startMs: cut.cueTimeMs - laneCueGapMs, endMs: cut.cutTimeMs + laneCueGapMs }));
  const stanceActions = phraseStances(moments.sections, modePlan, endpoint,
    [...windows, ...lane.windows, ...laneGaps, ...configuration.activityIntervalsMs], bundle);
  const stanceWindows = stanceActions.map(({ startTimeMs, endTimeMs }) => ({ startMs: startTimeMs, endMs: endTimeMs }));
  if (stanceWindows.length) packages = await editPackages(stanceWindows);
  const cutoff = () => Math.min(durationMs, modePlan ? sharedLastTargetMs(packages, modePlan) : Infinity) - transitionTailMs;
  let cutoffMs = cutoff();
  // Restore original punches before judging the Mixed prefix. Removing stance
  // windows can only restore targets, so retained stances stay within bounds.
  const firstLate = stanceActions.findIndex(action => action.endTimeMs >= cutoffMs);
  if (firstLate !== -1) {
    stanceActions.length = firstLate;
    packages = await editPackages(stanceWindows.slice(0, firstLate));
    cutoffMs = cutoff();
  }
  // Drop a switch with too little Boxing play after it and restore its notes.
  // Restoring only adds targets, so kept switches still qualify.
  const kept = stanceActions.filter(action => {
    const { ms, targets } = stanceFollowUp(packages, modePlan, action, durationMs);
    return ms >= stanceFollowMs && targets >= stanceFollowTargets;
  });
  if (kept.length < stanceActions.length) {
    stanceActions.length = 0;
    stanceActions.push(...kept.map((action, index) => ({ ...action, targetStance: index % 2 ? 'left-front' : 'right-front' })));
    packages = await editPackages(stanceActions.map(({ startTimeMs, endTimeMs }) => ({ startMs: startTimeMs, endMs: endTimeMs })));
    cutoffMs = cutoff();
  }
  return { modePlan, lane, packages, stanceActions, cutoffMs };
}

function bindAnnotation(bundle, selection, configuration, { durationMs, chartBindings }, knee, { modePlan, lane, packages, stanceActions }) {
  const plans = [];
  if (modePlan) plans.push({ ...modePlan, cueDurationMs: configuration.policy.cueLeadMs });
  if (lane.plan) plans.push(lane.plan);
  if (!plans.length) plans.push({ variant: 'full-circle', initialState: { clockPosition: 12, headingDegrees: 0 }, transitions: [], cueDurationMs: musicalTransitionCueDurationsMs.turn });
  const v4 = selection.lane !== 'off';
  const { cueLeadMs: removedLead, ...v4Policy } = configuration.policy;
  const annotation = {
    schema: 'aerobeat.musical-variants', schemaVersion: selection.knees ? 5 : v4 ? 4 : 3, plannerVersion: selection.knees ? '5.0.0' : v4 ? '4.0.0' : '3.0.0',
    durationMs, policy: v4 ? v4Policy : { ...configuration.policy }, lateJudgementMs: configuration.lateJudgementMs,
    activityIntervalsMs: configuration.activityIntervalsMs.map(span => ({ ...span })),
    chartBindings: chartBindings.map(binding => ({ ...binding, packageHash: packages.find(entry => entry.packageId === binding.packageId).packageHash })),
    plans, stanceActions, ...(knee.kneePlans ? { kneePlans: knee.kneePlans } : {}),
  };
  validateMusicalVariantAnnotations(annotation);
  bundle.packages = packages;
  return annotation;
}
