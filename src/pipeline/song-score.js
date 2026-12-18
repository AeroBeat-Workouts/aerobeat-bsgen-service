import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';

const boxingTargets = new Set([
  'straight_left', 'straight_right', 'hook_left', 'hook_right',
  'uppercut_left', 'uppercut_right', 'guard',
]);
const chronological = (a, b) => a - b;

// Mix cuts belong to the incoming mode. Playback suppresses changes in the last 10s.
function scheduledMode(annotations, mode) {
  if (mode !== 'mixed') return () => mode;
  const mix = annotations.plans.find(plan => plan.variant === 'mixed');
  const cuts = mix.transitions.filter(cut => cut.cutTimeMs < annotations.durationMs - 10_000);
  return time => cuts.findLast(cut => time >= cut.cutTimeMs)?.state.mode ?? mix.initialState.mode;
}

// One timed drop per cue, shared by both modes, not one per hand or chart.
function kneeTargets(annotations, { knees, hands = ['left', 'right'] }) {
  if (!knees) return [];
  const plan = annotations.kneePlans.find(p => p.hands.length === hands.length && p.hands.every((hand, i) => hand === hands[i]));
  return plan.cues.map(cue => cue.phases.contactMs).sort(chronological);
}

function flowTimes(pkg, timelineMs) {
  return pkg.charts.find(c => c.mode === 'flow').beats
    .filter(b => b.type === 'note').map(b => timelineMs(b.start));
}

/** Count scheduled targets on already converted, same-revision packages. */
export function songScoreMetadata(base, selected, selection) {
  const kneeMs = kneeTargets(selected.musicalVariants, selection);
  const active = scheduledMode(selected.musicalVariants, selection.mode);
  return Object.fromEntries(selected.packages.map(({ difficulty, package: pkg }) => {
    const original = base.packages.find(entry => entry.difficulty === difficulty)?.package;
    if (!original || original.packageId !== pkg.packageId || original.source?.sourceDifficultyHash !== pkg.source?.sourceDifficultyHash) {
      throw new TypeError(`Missing matching forward chart for ${difficulty}`);
    }
    const forwardMs = flowTimes(original, createAuthoredBeatToTimelineMs(original.song.timing)).sort(chronological);
    const timelineMs = createAuthoredBeatToTimelineMs(pkg.song.timing);
    const flow = selection.mode === 'boxing' ? [] : flowTimes(pkg, timelineMs).filter(time => active(time) === 'flow');
    const boxing = ruleset => pkg.charts.find(c => c.mode === 'boxing' && c.prototype.rulesetId === ruleset);
    const camera = boxing('boxing_collider_v1');
    // Older packages have no dedicated VR stream; gameplay uses the camera chart.
    const xr = boxing('boxing_collider_vr_v1') ?? camera;
    function counts(chart) {
      const punchesAndGuards = selection.mode === 'flow' ? [] : chart.beats
        .filter(b => boxingTargets.has(b.type)).map(b => timelineMs(b.start)).filter(time => active(time) === 'boxing');
      const selectedMs = [...flow, ...punchesAndGuards, ...kneeMs].sort(chronological);
      return { forward: forwardMs.length, selected: selectedMs.length, forwardMs, selectedMs, kneeMs };
    }
    return [difficulty, { xr: counts(xr), camera: counts(camera) }];
  }));
}
