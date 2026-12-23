import {createRequire} from 'node:module';

// Generated v3 Standard charts only. Compare the same final gameplay beat
// on the converter's constant clock and the exported piecewise tempo map.
// No lead is added: generated beat positions already include it.
export function endClocks(chart, bpm) {
  const valid = n => Number.isFinite(n) && n >= 0;
  if (!valid(bpm) || !bpm || !Array.isArray(chart.bpmEvents)) throw Error('invalid tempo');
  let end = 0;
  for (const key of ['colorNotes','bombNotes','obstacles','sliders','burstSliders']) {
    for (const item of chart[key] ?? []) {
      const slider = key === 'sliders' || key === 'burstSliders';
      const tail = key === 'obstacles' ? item.b + item.d : slider ? item.tb : item.b;
      if (!valid(item.b) || !valid(tail) || tail < item.b) throw Error('invalid beat');
      end = Math.max(end, tail);
    }
  }
  let beat = 0, seconds = 0, rate = bpm;
  for (const {b, m} of chart.bpmEvents) {
    if (!valid(b) || b < beat || !valid(m) || !m) throw Error('invalid event');
    if (b > end) break;
    seconds += (b - beat) * 60 / rate;
    beat = b;
    rate = m;
  }
  const flat = end * 60 / bpm, mapped = seconds + (end - beat) * 60 / rate;
  if (!valid(flat) || !valid(mapped)) throw Error('invalid end');
  return [chart.bpmEvents.length, flat.toFixed(3), mapped.toFixed(3)];
}

export function tempoDiagnostic(bytes) {
  const {unzipSync, strFromU8} = createRequire(new URL('../service/package.json', import.meta.url))('fflate');
  const levels = ['Easy','Normal','Hard','Expert','ExpertPlus'];
  const names = new Set(['Info.dat', ...levels.map(level => `${level}Standard.dat`)]);
  const entries = unzipSync(bytes, {filter: f => names.has(f.name) && f.originalSize <= 8 * 1024 * 1024});
  const read = name => JSON.parse(strFromU8(entries[name]));
  const bpm = read('Info.dat')._beatsPerMinute;
  return 'generated(events/flatSec/mappedSec) ' + levels.map(level =>
    `${level}=${endClocks(read(`${level}Standard.dat`), bpm).join('/')}`).join(' ');
}
