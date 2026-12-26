// @ts-check
import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';

export function selectedPresentationSpan(beat, pkg, configuration) {
  const map = createAuthoredBeatToTimelineMs(pkg.song.timing);
  return { startMs: Math.max(0, map(beat.start) - Math.max(pkg.source.spawnTiming.reactionTimeMs, 180) - 1000), endMs: map(beat.end ?? beat.start) + configuration.lateJudgementMs };
}
