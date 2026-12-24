// Run in a disposable phase containing the patched private service.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {strToU8,zipSync} from 'fflate';
import {compareEnds} from './service/src/pipeline/tempo-shadow.mjs';
import {chartSanity} from './service/src/domain/chart-sanity.js';
const levels = ['Easy','Normal','Hard','Expert','ExpertPlus'];
const bundle = {audioManifest:{sourceDurationSeconds:108.4},packages:levels.map(difficulty=>({difficulty,package:{
  song:{timing:{anchorMs:0,tempoSegments:[{startBeat:0,bpm:60}]}},
  charts:Array.from({length:4},(_,i)=>({mode:i===3?'flow':'boxing',beats:[{start:100,end:i===3?115:101}]}))
}}))};
const archive = events=>zipSync(Object.fromEntries(levels.map(d=>[d+'Standard.dat',strToU8(JSON.stringify({bpmEvents:events}))])));
const before = JSON.stringify(bundle);
const result = compareEnds(bundle,archive([{b:95,m:120}]));
assert.equal(result.prior,5);assert.equal(result.mapped,0);assert.deepEqual(result.ends.at(-1),[4,3,1,115,105]);
assert.equal(compareEnds(bundle,archive([])).mapped,5);
for (const events of [[{b:1,m:0}],[{b:2,m:100},{b:1,m:90}],null]) assert.throws(()=>compareEnds(bundle,archive(events)));
assert.equal(JSON.stringify(bundle),before);
assert.equal(chartSanity(bundle).problems.length,5);
assert.equal(process.argv.length,4);
for (const path of process.argv.slice(2)) {
  const manifest = JSON.parse(readFileSync(`${path}/manifest`,'utf8').split('\n').slice(1).join('\n'));
  const body = index=>{
    const bytes=readFileSync(`${path}/${index}.bin`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest.objects[index].sha256);
    return bytes;
  };
  const raw = body(4), base = JSON.parse(gunzipSync(body(5),{maxOutputLength:32<<20}));
  const saved = JSON.stringify(base), start = performance.now();
  const report = compareEnds(base,raw);
  const elapsed = performance.now()-start;
  assert.equal(JSON.stringify(base),saved);assert.equal(report.prior,0);assert.equal(report.mapped,0);
  assert.equal(report.ends.length,20);assert(JSON.stringify(report).length<1024);
  const delta=Math.max(...report.ends.map(x=>Math.abs(x[3]-x[4])));
  assert(delta<0.02);
  console.log({events:report.ends[0][2],delta,elapsed,peakKiB:process.resourceUsage().maxRSS});
}
