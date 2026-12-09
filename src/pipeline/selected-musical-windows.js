// @ts-check
// Bounded normal big-turn preparation. The public musical planner still chooses
// candidates/grid times; these helpers only fit/edit the approved preparation.
import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { canonicalHookTemplates, createFlowTurnPairs, createBoxingTurnHook } from '../prototype/turn-gestures.js';
import { applySelectedMusicalEdits } from './selected-musical-edits.js';

const ordinary = beat => ['note', 'arc', 'burst'].includes(beat.type) || /^(straight|hook|uppercut)_(left|right)$/.test(beat.type);
const overlaps = (a, b) => a.startMs <= b.endMs && b.startMs <= a.endMs;

export function mapSelectedNinetyRoute(candidates, durationMs) {
  const cuts = candidates.filter(cut => cut.cutTimeMs < durationMs);
  cuts.length -= cuts.length % 2;
  return { variant: 'lane-turns', initialState: { clockPosition: 12, headingDegrees: 0 }, transitions: cuts.map((cut, index) => {
    const clockPosition = index % 2 === 1 ? 12 : Math.floor(index / 2) % 2 === 0 ? 3 : 9;
    return { ...cut, id: `lane-turns:${cut.sourceCandidateKind}:${cut.sourceCandidateId}`, state: { clockPosition, headingDegrees: clockPosition === 12 ? 0 : clockPosition * 30 } };
  }) };
}

export function selectedPresentationSpan(beat, pkg, configuration) {
  const map = createAuthoredBeatToTimelineMs(pkg.song.timing);
  return { startMs: Math.max(0, map(beat.start) - Math.max(pkg.source.spawnTiming.reactionTimeMs, 180) - 1000), endMs: map(beat.end ?? beat.start) + configuration.lateJudgementMs };
}

export function selectedBigTurnProtectedSpans(bundle, configuration, kneePlans, mixedPlan) {
  return [...configuration.activityIntervalsMs, ...(kneePlans ?? []).flatMap(plan => plan.reservations.map(({ startMs, endMs }) => ({ startMs, endMs }))),
    ...bundle.packages.flatMap(entry => entry.package.charts.flatMap(chart => chart.beats.filter(beat => !ordinary(beat)).map(beat => selectedPresentationSpan(beat, entry.package, configuration)))),
    ...(mixedPlan?.transitions ?? []).map(cut => ({ startMs: cut.cueTimeMs, endMs: cut.cutTimeMs + configuration.policy.recoveryMs }))];
}

function modeAt(selection, mixedPlan, timeMs) {
  if (selection.mode !== 'mixed') return selection.mode;
  let mode = 'flow';
  for (const cut of mixedPlan?.transitions ?? []) if (cut.cutTimeMs <= timeMs) mode = cut.state.mode; else break;
  return mode;
}

// Canonical bounded edit-grid lookup, not a musical opportunity detector. Stops
// and tempo changes use the SAME contract mapper; never interpolate inside stops.
function beatAtOrBefore(map, ms, step) {
  let low = 0, high = 1000000;
  const time = index => { try { return map(index * step); } catch (error) { if (error instanceof RangeError) return Infinity; throw error; } };
  while (low < high) { const middle = Math.ceil((low + high) / 2); if (time(middle) <= ms) low = middle; else high = middle - 1; }
  return low * step;
}

/** Drop only candidates whose complete native/presentation/body fit is unsafe.
 * No1180 inter-note constraint: native guarding excludes the CUT from each
 * event's full window, not overlapping preparation note eligibility windows.
 */
export async function fitSelectedBigTurnWindows(bundle, selection, configuration, kneePlans, mixedPlan, candidates, durationMs) {
  const protectedSpans = selectedBigTurnProtectedSpans(bundle, configuration, kneePlans, mixedPlan);
  const hooks = await Promise.all(bundle.packages.map(entry => canonicalHookTemplates(entry.package)));
  function prepare(cut, direction, ordinal) {
    const window = { startMs: cut.cueTimeMs, endMs: cut.cutTimeMs + 2500 };
    if (protectedSpans.some(span => overlaps(span, window))) return null;
    const mode = modeAt(selection, mixedPlan, cut.cueTimeMs);
    if (modeAt(selection, mixedPlan, window.endMs) !== mode) return null;
    const edits = [];
    for (const [packageIndex, entry] of bundle.packages.entries()) {
      const pkg = entry.package, map = createAuthoredBeatToTimelineMs(pkg.song.timing);
      // Last preparation note's entire +1000late window finishes BEFORE the cut.
      const lastBeat = beatAtOrBefore(map, cut.cutTimeMs - 1100, configuration.policy.beatStep);
      const windows = [], additions = [];
      for (const [chartIndex, chart] of pkg.charts.entries()) {
        if (chart.mode !== mode) continue;
        let notes;
        if (mode === 'flow') {
          const beats = Array.from({ length: 4 }, (_, index) => lastBeat - (3 - index) * 2);
          if (beats[0] < 0) return null;
          notes = createFlowTurnPairs({ direction, beats });
        } else notes = [createBoxingTurnHook(hooks[packageIndex], { direction, beat: lastBeat,
          eventId: `selected-turn:${chartIndex}:${ordinal}:${direction}`, sourceEventIds: [`selected-turn:${ordinal}:${cut.sourceCandidateKind}`] })];
        for (const beat of notes) {
          const span = selectedPresentationSpan(beat, pkg, configuration);
          if (span.startMs < window.startMs || span.endMs >= cut.cutTimeMs) return null;
        }
        if (mode === 'boxing' && selectedPresentationSpan(notes[0], pkg, configuration).startMs - 600 < window.startMs) return null;
        // Never erase a held activity whose required interval extends outside
        // the declared window. Body/guard/knee intervals were protected above.
        for (const beat of chart.beats) if (ordinary(beat)) {
          const span = selectedPresentationSpan(beat, pkg, configuration);
          if (overlaps(span, window) && (beat.type === 'arc' || beat.type === 'burst') && (span.startMs < window.startMs || span.endMs > window.endMs)) return null;
        }
        windows.push({ chartId: chart.chartId, ...window });
        for (const beat of notes) additions.push({ chartId: chart.chartId, beat });
      }
      edits.push({ windows, additions });
    }
    return edits;
  }
  // Timing fit is direction-independent. Remap retained musical opportunities to
  // complete genuine90out-return pairs; never keep an unfinished route/reset.
  const accepted = candidates.filter((cut, index) => prepare(cut, 'right', index) !== null);
  const plan = mapSelectedNinetyRoute(accepted, durationMs);
  const edits = bundle.packages.map(() => ({ windows: [], additions: [] }));
  let heading = 0;
  for (const [index, cut] of plan.transitions.entries()) {
    const angle = (cut.state.headingDegrees - heading + 540) % 360 - 180;
    const prepared = prepare(cut, angle > 0 ? 'right' : 'left', index);
    if (!prepared) throw new TypeError('Retained selected preparation changed its complete timing fit');
    prepared.forEach((entry, packageIndex) => { edits[packageIndex].windows.push(...entry.windows); edits[packageIndex].additions.push(...entry.additions); });
    heading = cut.state.headingDegrees;
  }
  const packages = await Promise.all(bundle.packages.map((entry, index) => {
    const { windows, additions } = edits[index];
    return windows.length ? applySelectedMusicalEdits(entry, windows, additions, beat => selectedPresentationSpan(beat, entry.package, configuration)) : entry;
  }));
  return { plan, packages };
}
