import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';

const boxingTargets = new Set([
  'straight_left', 'straight_right', 'hook_left', 'hook_right',
  'uppercut_left', 'uppercut_right', 'guard',
]);

// Mix cuts belong to the incoming mode. Playback suppresses changes in the last 10s.
function scheduledMode(annotations, timing, mode) {
  if (mode !== 'mixed') return () => mode;
  const mix = annotations.plans.find(plan => plan.variant === 'mixed');
  const cuts = mix.transitions.filter(cut => cut.cutTimeMs < annotations.durationMs - 10_000);
  const timelineMs = createAuthoredBeatToTimelineMs(timing);
  return beat => {
    const time = timelineMs(beat.start);
    return cuts.findLast(cut => time >= cut.cutTimeMs)?.state.mode ?? mix.initialState.mode;
  };
}

// One timed drop per cue, shared by both modes, not one per hand or chart.
function kneeTargets(annotations, { knees, hands = ['left', 'right'] }) {
  if (!knees) return 0;
  const plan = annotations.kneePlans.find(p => p.hands.length === hands.length && p.hands.every((hand, i) => hand === hands[i]));
  return plan.cues.length;
}

/** Count scheduled targets on already converted, same-revision packages. */
export function songScoreMetadata(base, selected, selection) {
  const knees = kneeTargets(selected.musicalVariants, selection);
  return Object.fromEntries(selected.packages.map(({ difficulty, package: pkg }) => {
    const original = base.packages.find(entry => entry.difficulty === difficulty)?.package;
    if (!original || original.packageId !== pkg.packageId || original.source?.sourceDifficultyHash !== pkg.source?.sourceDifficultyHash) {
      throw new TypeError(`Missing matching forward chart for ${difficulty}`);
    }
    const forward = original.charts.find(c => c.mode === 'flow').beats.filter(b => b.type === 'note').length;
    const active = scheduledMode(selected.musicalVariants, pkg.song.timing, selection.mode);
    const flow = selection.mode === 'boxing' ? 0 : pkg.charts.find(c => c.mode === 'flow').beats
      .filter(b => b.type === 'note' && active(b) === 'flow').length;
    const boxing = ruleset => pkg.charts.find(c => c.mode === 'boxing' && c.prototype.rulesetId === ruleset);
    const camera = boxing('boxing_collider_v1');
    // Older packages have no dedicated VR stream; gameplay uses the camera chart.
    const xr = boxing('boxing_collider_vr_v1') ?? camera;
    function counts(chart) {
      const punchesAndGuards = selection.mode === 'flow' ? 0 : chart.beats
        .filter(b => boxingTargets.has(b.type) && active(b) === 'boxing').length;
      return { forward, selected: flow + punchesAndGuards + knees };
    }
    return [difficulty, { xr: counts(xr), camera: counts(camera) }];
  }));
}
