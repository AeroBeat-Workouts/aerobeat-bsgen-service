// Inactive sv949 probe. Place beside the phase-private generate.js only.
import {unzipSync, strFromU8} from 'fflate';
import {chartSanity} from '../domain/chart-sanity.js';

const levels = ['Easy','Normal','Hard','Expert','ExpertPlus'];
const valid = n => Number.isFinite(n) && n >= 0;

function seconds(beat, segments) {
  let result = 0;
  for (let i=0; i<segments.length && segments[i].startBeat<beat; i++) {
    result += (Math.min(beat,segments[i+1]?.startBeat ?? Infinity)-segments[i].startBeat)*60/segments[i].bpm;
  }
  if (!valid(result) || result > 86400) throw Error();
  return +result.toFixed(3);
}

export function compareEnds(bundle, zip) {
  if (bundle.packages.length !== 5) throw Error();
  const ends = [];
  const packages = levels.map((difficulty, level) => {
    const p = bundle.packages.find(x=>x.difficulty===difficulty).package;
    const old = p.song.timing;
    if (old.anchorMs !== 0 || old.tempoSegments.length !== 1 || old.tempoSegments[0].startBeat !== 0 || p.charts.length !== 4) throw Error();
    const bpm = old.tempoSegments[0].bpm;
    if (!valid(bpm) || !bpm) throw Error();
    const name = `${difficulty}Standard.dat`;
    const bytes = unzipSync(zip,{filter:f=>f.name===name && f.originalSize<=8*1024*1024})[name];
    const events = JSON.parse(strFromU8(bytes)).bpmEvents;
    if (!Array.isArray(events) || events.length>4095) throw Error();
    const segments = [{startBeat:0,bpm}];
    for (const {b,m} of events) {
      if (!valid(b) || !valid(m) || !m || b<segments.at(-1).startBeat) throw Error();
      if (b===segments.at(-1).startBeat) segments.at(-1).bpm=m;
      else segments.push({startBeat:b,bpm:m});
    }
    for (const [index,chart] of p.charts.entries()) {
      const beat = chart.beats.reduce((end,x)=>Math.max(end,x.start,x.end??x.start),0);
      if (!valid(beat)) throw Error();
      ends.push([level,index,events.length,seconds(beat,old.tempoSegments),seconds(beat,segments)]);
    }
    return {difficulty,package:{charts:p.charts,song:{timing:{...old,tempoSegments:segments}}}};
  });
  return {prior:chartSanity(bundle).problems.length, mapped:chartSanity({packages,audioManifest:bundle.audioManifest}).problems.length, ends};
}
