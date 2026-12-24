import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { musicalTransitionCueDurationsMs } from '../domain/musical-variants.js';
import { rulebookGridPoint } from './selected-rulebook-moments.js';

export const transitionTailMs = 30_000;
const stanceCueMs = musicalTransitionCueDurationsMs.stance;
const spacingMs = 20_000;
// A switch with no Boxing play after it is pointless: keep one only if this
// much play and this many targets follow its end on every difficulty.
export const stanceFollowMs = 4000;
export const stanceFollowTargets = 4;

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

// Play after a stance's end, before the next mode cue or the song end: the
// worst playable chart's seconds to its last target and its target count, on
// every difficulty. Only charts in the stream playing at that time count.
export function stanceFollowUp(packages, modePlan, action, durationMs) {
  const until = Math.min(durationMs, modePlan.transitions.find(cut => cut.cutTimeMs > action.startTimeMs)?.cueTimeMs ?? Infinity);
  const mode = modePlan.transitions.findLast(cut => cut.cutTimeMs <= action.startTimeMs)?.state.mode ?? modePlan.initialState.mode;
  let ms = Infinity, targets = Infinity;
  for (const { package: pkg } of packages) {
    const map = createAuthoredBeatToTimelineMs(pkg.song.timing);
    for (const chart of pkg.charts) {
      if (chart.mode !== mode) continue;
      let count = 0, last = action.endTimeMs;
      for (const beat of chart.beats) {
        const at = map(beat.start);
        if (at < action.endTimeMs || at >= until) continue;
        count++;
        last = Math.max(last, at);
      }
      ms = Math.min(ms, last - action.endTimeMs);
      targets = Math.min(targets, count);
    }
  }
  return { ms, targets };
}

// With no usable phrase, rank real authored grid points by measured energy.
// Equal or missing energy favors the point nearest the middle of the window.
function gridFallback(bundle, from, until, available) {
  const timing = bundle.packages[0].package.song.timing;
  const map = createAuthoredBeatToTimelineMs(timing);
  const analysis = bundle.audioManifest.musicalAnalysis;
  const bins = analysis.energy?.bins ?? [];
  const ms = point => (point.chartSeconds ?? point.sourceSeconds + analysis.timing.audioLeadInSeconds) * 1000;
  const middle = (from + until) / 2;
  const last = rulebookGridPoint(timing, until, 'floor').authoredBeat;
  let best, index = 0;
  for (let beat = rulebookGridPoint(timing, from, 'floor').authoredBeat; beat <= last; beat += 0.25) {
    const timeMs = map(beat);
    if (!available(timeMs)) continue;
    while (index < bins.length && ms(bins[index].end) <= timeMs) index++;
    const bin = bins[index];
    const energy = bin && ms(bin.start) <= timeMs ? bin.rmsRelative : 0;
    if (!best || energy > best.energy || (energy === best.energy && Math.abs(timeMs - middle) < Math.abs(best.timeMs - middle))) {
      best = { authoredBeat: beat, timeMs, energy };
    }
  }
  return best;
}

// The whole warning belongs to Boxing. Never move a mode cut or relax a
// reservation to make a stance fit. Only the first stance in a new Boxing
// span can waive spacing from the previous span.
export function phraseStances(sections, modePlan, durationMs, blocked, bundle = undefined) {
  const actions = [];
  if (!modePlan) return actions;
  const cuts = modePlan.transitions;
  for (let i = 0; i <= cuts.length; i++) {
    const previous = cuts[i - 1], next = cuts[i];
    if ((previous?.state ?? modePlan.initialState).mode !== 'boxing') continue;
    const from = Math.max(30_000, (previous?.cutTimeMs ?? 0) + 8000);
    const until = Math.min(durationMs - transitionTailMs, next?.cueTimeMs ?? next?.cutTimeMs ?? Infinity) - stanceCueMs;
    if (from >= until) continue;
    const available = time => time >= from && time < until &&
      !blocked.some(span => span.startMs <= time + stanceCueMs && time <= span.endMs);
    const phrases = sections.filter(point => available(point.timeMs))
      .sort((a, b) => (b.energy ?? 0) - (a.energy ?? 0) || a.timeMs - b.timeMs);
    const selected = [];
    const last = actions.at(-1)?.startTimeMs ?? -Infinity;
    for (const phrase of phrases) {
      if (phrase.timeMs - last >= spacingMs && selected.every(point => Math.abs(point.timeMs - phrase.timeMs) >= spacingMs)) selected.push(phrase);
    }
    if (!selected.length) {
      const first = phrases[0] ?? (bundle && gridFallback(bundle, from, until, available));
      if (first) selected.push(first);
    }
    for (const { authoredBeat, timeMs: startTimeMs } of selected.sort((a, b) => a.timeMs - b.timeMs)) {
      actions.push({ id: `stance:${authoredBeat}`, actionType: 'stance_switch', authoredBeat,
        targetStance: actions.length % 2 ? 'left-front' : 'right-front', startTimeMs, endTimeMs: startTimeMs + stanceCueMs });
    }
  }
  return actions;
}
