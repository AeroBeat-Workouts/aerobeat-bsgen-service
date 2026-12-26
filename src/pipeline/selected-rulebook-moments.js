// Genuine analysis1.0 moments only. No generated beat map or acoustic inference.
import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';

// Invert only the canonical mapper on its quarter-beat grid. A stop is never
// interpolated: nearest means one of the two real mapped grid points.
export function rulebookGridPoint(timing, timeMs, round = 'nearest') {
  const map = createAuthoredBeatToTimelineMs(timing);
  let low = 0, high = 1;
  const at = index => { try { return map(index / 4); } catch (error) { if (error instanceof RangeError) return Infinity; throw error; } };
  while (at(high) < timeMs && high < 2 ** 30) high *= 2;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (at(middle) <= timeMs) low = middle; else high = middle - 1;
  }
  const index = round === 'floor' || Math.abs(at(low) - timeMs) <= Math.abs(at(low + 1) - timeMs) ? low : low + 1;
  return { authoredBeat: index / 4, timeMs: at(index) };
}

const alignedSeconds = (point, analysis) => Number.isFinite(point?.chartSeconds) ? point.chartSeconds : point?.sourceSeconds + analysis.timing.audioLeadInSeconds;
const boundedEnergy = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

// Shared lookup for genuine boundaries and authored buildup grid points. An absent
// bin has no local RMS; only genuine boundaries may fall back to their strength.
export function rulebookEnergyAt(bundle, point) {
  const analysis = bundle.audioManifest.musicalAnalysis;
  const seconds = point => alignedSeconds(point, analysis);
  const time = seconds(point);
  const bin = analysis.energy?.bins?.find(bin => seconds(bin.start) <= time && time < seconds(bin.end));
  return bin ? boundedEnergy(bin.rmsRelative) : undefined;
}

export function readRulebookMoments(bundle, durationMs) {
  const analysis = bundle.audioManifest?.musicalAnalysis;
  if (analysis?.schema !== 'bsgen.musical-analysis' || analysis.schemaVersion !== 1 || analysis.algorithmVersion !== '1.0.0') throw new TypeError('Rulebook requires genuine musical analysis1.0');
  const timing = bundle.packages[0]?.package.song.timing;
  // Aligned chartSeconds already includes lead. Source-only analysis gets exactly
  // its declared lead, never both chartSeconds and the manifest edits again.
  const seconds = point => alignedSeconds(point, analysis);
  const read = (entries, kind) => entries.map(entry => {
    const point = kind === 'section' ? entry.start : entry;
    const sourceMs = seconds(point) * 1000;
    if (!Number.isFinite(sourceMs)) throw new TypeError('Analysis moment lacks finite source/chart time');
    const grid = rulebookGridPoint(timing, sourceMs);
    return { id: entry.id, kind, ...grid, energy: rulebookEnergyAt(bundle, point) ?? boundedEnergy(entry.strength) };
  }).filter(moment => moment.timeMs > 0 && moment.timeMs < durationMs)
    .sort((a, b) => a.timeMs - b.timeMs || a.id.localeCompare(b.id));
  return { drops: read(analysis.drops, 'drop'), sections: read(analysis.sections, 'section') };
}
