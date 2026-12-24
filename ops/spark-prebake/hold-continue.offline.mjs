import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {stageEligible} from './gpu-split.mjs';
import {stageBatchRows} from './stage-batch.mjs';
import {trimPastAudio} from '../service/src/domain/chart-sanity.js';
const T='chart failed sanity (timing only): Easy/boxing: notes end at 9.0s, audio ends at 1.0s';
const run=(mapId,message,code='generation_failed')=>{
  const row={status:'eligible',mapId,id:'j'+mapId,inputDigest:'d',intermediateKey:'k',sourceVersionHash:'s'};
  return stageEligible({row,recipe:{},options:{},deps:{},takedowns:{get:async()=>null},
    provider:{resolve:async()=>({archiveDigest:'d',sourceVersionHash:'s'})},
    createPipeline:({queue})=>({async processNext(){
      const c=await queue.claim({provider:'beatsaver',purpose:'backfill',minPriority:0,maxPriority:0,leaseMs:900000});
      await queue.fail(c.id,c.leaseId,message).catch(()=>{});
      return {jobId:c.id,ok:false,code};}})},'unused',{});
};
test('only the timing-only marker is held; every other failure still throws',async()=>{
  const r=await run('a1',T); assert.equal(r.status,'held'); assert.equal(r.mapId,'a1'); assert(!existsSync('unused'));
  for (const m of ['chart failed sanity: Easy/boxing: notes end at 9.0s, audio ends at 1.0s',
    'Musical variants require valid unchanged authored package hashes: flow_content_hash_mismatch',
    'Lane rulebook cannot fit','x '+T]) await assert.rejects(run('a2',m));
  await assert.rejects(run('a3',T,'provider_unavailable'));
});
// Execute the actual pilot record function, extracted from the edited file.
const src=readFileSync('pilot.mjs','utf8').match(/  let first = true[\s\S]*?\n  \};\n/)[0];
test('two holds, then success sets first-ok; failure still ends the batch',async()=>{
  process.chdir(mkdtempSync(join(tmpdir(),'hc-')));
  const record=Function('writeFileSync',src+'return record;')(writeFileSync);
  const seen=[];
  await assert.rejects(stageBatchRows(['1','2','3','4','5','6'].map(mapId=>({mapId})),()=>false,async r=>{
    seen.push(r.mapId); assert.equal(existsSync('first-ok'),+r.mapId>3);
    if(r.mapId<3) return run(r.mapId,T);
    if(r.mapId==='5') throw Error('hash mismatch');
    return {status:'staged',mapId:r.mapId};},record));
  assert.deepEqual(seen,['1','2','3','4','5']);
  assert.deepEqual(readFileSync('pilot-0.jsonl','utf8').trim().split('\n').map(l=>JSON.parse(l).status),['held','held','staged','staged','failed']);
});
test('reviewed sanity change: mixed faults are not timing only',()=>{
  const b=(...charts)=>({audioManifest:{sourceDurationSeconds:10},timing:{bpm:60},packages:[{difficulty:'Easy',package:{charts}}]});
  const late={mode:'boxing',beats:[{start:100}]};
  assert.equal(trimPastAudio(structuredClone(b(late,{mode:'flow',beats:[]}))).timingOnly,undefined);
});
