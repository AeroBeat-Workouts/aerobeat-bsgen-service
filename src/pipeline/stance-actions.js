import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { musicalTransitionCueDurationsMs } from '../domain/musical-variants.js';

export const transitionTailMs = 30_000;

// One shared action list must work on every difficulty. Only count targets
// in the stream actually playing at their center, not a hold's release.
export function sharedLastTargetMs(packages, modePlan) {
  let limit = Infinity;
  for (const { package: pkg } of packages) {
    const map = createAuthoredBeatToTimelineMs(pkg.song.timing);
    let last = -Infinity;
    for (const chart of pkg.charts) {
      for (const beat of chart.beats) {
        const at = map(beat.start);
        if (at <= last) continue;
        const mode = modePlan.transitions.findLast(cut => cut.cutTimeMs <= at)?.state.mode ?? modePlan.initialState.mode;
        if (chart.mode === mode) last = at;
      }
    }
    limit = Math.min(limit, last);
  }
  return limit;
}

// Section starts are snapped to the shared authored clock. The action itself
// is the warning; the athlete changes lead foot at the end of the second.
export function phraseStances(sections, modePlan, durationMs, blocked) {
  const actions = [];
  if (!modePlan) return actions;
  let mode = modePlan.initialState.mode, cut = 0, since = 0;
  for (const { authoredBeat, timeMs: startTimeMs } of sections) {
    while (modePlan.transitions[cut]?.cutTimeMs <= startTimeMs) {
      const transition = modePlan.transitions[cut++];
      mode = transition.state.mode;
      since = transition.cutTimeMs;
    }
    const endTimeMs = startTimeMs + musicalTransitionCueDurationsMs.stance;
    if (mode !== 'boxing' || startTimeMs - since < 8000 || endTimeMs >= durationMs - transitionTailMs ||
        startTimeMs - (actions.at(-1)?.startTimeMs ?? -Infinity) < 20000 ||
        blocked.some(span => span.startMs <= endTimeMs && startTimeMs <= span.endMs)) continue;
    actions.push({ id: `stance:${authoredBeat}`, actionType: 'stance_switch', authoredBeat,
      targetStance: actions.length % 2 ? 'left-front' : 'right-front', startTimeMs, endTimeMs });
  }
  return actions;
}
