import { musicalTransitionCueDurationsMs } from '../domain/musical-variants.js';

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
    if (mode !== 'boxing' || startTimeMs - since < 8000 || endTimeMs + 3000 > durationMs ||
        startTimeMs - (actions.at(-1)?.startTimeMs ?? -Infinity) < 20000 ||
        blocked.some(span => span.startMs <= endTimeMs && startTimeMs <= span.endMs)) continue;
    actions.push({ id: `stance:${authoredBeat}`, actionType: 'stance_switch', authoredBeat,
      targetStance: actions.length % 2 ? 'left-front' : 'right-front', startTimeMs, endTimeMs });
  }
  return actions;
}
