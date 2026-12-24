// Runs the real pipeline and converter with local fakes for audio, analysis and model output.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {strToU8,unzipSync,zipSync} from 'fflate';
import {fixture} from './gpu-fixture.offline.mjs';
import {stageEligible} from './gpu-split.mjs';
import {stageBatchRows} from './stage-batch.mjs';
const src=readFileSync('pilot.mjs','utf8').match(/  let first = true[\s\S]*?\n  \};\n/)[0];
async function setup(t,edit) {
  const root=await mkdtemp(join(tmpdir(),'hold-')); t.after(()=>rm(root,{recursive:true,force:true}));
  const input=await fixture(root), run=input.deps.compute.run;
  if (edit) input.deps.compute.run=async a=>{
    const out=await run(a), files=unzipSync(await readFile(out.packagePath));
    for (const n of Object.keys(files).filter(n=>/Standard\.dat$/.test(n))) {
      const d=JSON.parse(new TextDecoder().decode(files[n])); edit(d,n); files[n]=strToU8(JSON.stringify(d));
    }
    await writeFile(out.packagePath,zipSync(files)); return out;
  };
  return {root,stage:extra=>stageEligible({...input,...extra},join(root,'spool'),{maxBytes:50000000,maxSongs:9})};
}
const late=d=>{const n=d._notes??d.colorNotes, k=d._notes?'_time':'b'; n.push({...n.at(-1),[k]:5000});};
// Sliders and obstacles also become chart notes, so clear those too.
const clear=d=>{for(const k of ['_notes','_sliders','_obstacles']) d[k]=[];};
test('real generation: pure overrun is held with no output',async t=>{
  const {root,stage}=await setup(t,late); const r=await stage();
  assert.equal(r.status,'held'); assert.match(r.detail,/notes end at .*audio ends at/); assert(!existsSync(join(root,'spool')));
});
test('real generation: overrun plus an empty difficulty still throws',async t=>{
  const {stage}=await setup(t,(d,n)=>n.startsWith('Easy')?clear(d):late(d));
  await assert.rejects(stage(),e=>{console.log('mixed:',e.message.slice(0,220));return /chart failed sanity: .*no (notes|charts)/.test(e.message);});
});
test('same wording without the flag still throws',async t=>{
  const {stage}=await setup(t);
  for (const extra of [{},{timingOnly:'yes'},{timingOnly:true,code:'provider_unavailable'}])
    await assert.rejects(stage({createPipeline:({queue})=>({async processNext(){
      await queue.fail('job','local','chart failed sanity (timing only): notes end at 9s, audio ends at 1s').catch(()=>{});
      return {jobId:'job',ok:false,code:'generation_failed',...extra};}})}));
});
test('real hold, then real staged song, first-ok, then failure ends the batch',async t=>{
  const bad=await setup(t,late), good=await setup(t); const cwd=process.cwd(); 
  const out=await mkdtemp(join(tmpdir(),'j-')); t.after(()=>rm(out,{recursive:true,force:true}));
  const w=(f,...a)=>writeFileSync(join(out,f),...a), record=Function('writeFileSync',src+'return record;')(w), seen=[];
  await assert.rejects(stageBatchRows([{mapId:'1'},{mapId:'2'},{mapId:'3'},{mapId:'4'}],()=>false,async r=>{
    seen.push(r.mapId); assert.equal(existsSync(join(out,'first-ok')),r.mapId==='3');
    if (r.mapId==='1') return bad.stage(); if (r.mapId==='2') return good.stage(); throw Error('flow_content_hash_mismatch');},record));
  assert.deepEqual(seen,['1','2','3']);
  assert.deepEqual(readFileSync(join(out,'pilot-0.jsonl'),'utf8').trim().split('\n').map(l=>JSON.parse(l).status),['held','staged','failed']);
});
test('unknown source length is never held, even with lead silence',async()=>{
  const {chartSanity}=await import('../service/src/domain/chart-sanity.js');
  const bundle=n=>({audioManifest:{sourceDurationSeconds:n,edits:{leadSeconds:2}},packages:[{difficulty:'Easy',
    package:{song:{timing:{bpm:60}},charts:[{mode:'boxing',beats:[{start:100}]}]}}]});
  assert.equal(chartSanity(bundle(10)).timingOnly,true);
  for (const n of [null,undefined,0,-1,NaN,Infinity,'10']) assert.equal(chartSanity(bundle(n)).timingOnly,undefined);
});
// Up to 0.25 s late is accepted with every note kept; later is held. Fixture: 110.04 BPM, 200 s of audio.
const lateBy=sec=>d=>{const n=d._notes??d.colorNotes, k=d._notes?'_time':'b'; n.push({...n.at(-1),[k]:(200+sec)*110.04220623744209/60});};
test('0.1 s late stages with its last note, 0.3 s and 1 s late are held, the next song stages, another failure ends the batch',async t=>{
  const near=await setup(t,lateBy(0.1)), over=await setup(t,lateBy(0.3)), far=await setup(t,lateBy(1)), good=await setup(t);
  const out=await mkdtemp(join(tmpdir(),'j-')); t.after(()=>rm(out,{recursive:true,force:true}));
  const w=(f,...a)=>writeFileSync(join(out,f),...a), record=Function('writeFileSync',src+'return record;')(w);
  const songs={1:near,2:over,3:far,4:good};
  await assert.rejects(stageBatchRows(['1','2','3','4','5','6'].map(mapId=>({mapId})),()=>false,async r=>{
    if (songs[r.mapId]) return songs[r.mapId].stage(); throw Error('some other failure');},record));
  const rows=readFileSync(join(out,'pilot-0.jsonl'),'utf8').trim().split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(rows.map(r=>r.status),['staged','held','held','staged','failed']);
  assert(rows.slice(1,3).every(r=>r.reason==='notes_past_audio'));
  assert.match(rows[1].detail,/notes end at 200\.300s, audio ends at 200\.000s/);
  assert(!existsSync(join(over.root,'spool'))&&!existsSync(join(far.root,'spool')));
  const manifest=JSON.parse(readFileSync(join(rows[0].dir,'manifest'),'utf8').replace(/^.*\n/,''));
  const i=manifest.objects.findIndex(o=>o.key===manifest.baseBlobKey);
  const base=JSON.parse(gunzipSync(readFileSync(join(rows[0].dir,`${i}.bin`))));
  for (const p of base.packages) {
    const last=Math.max(...p.package.charts.flatMap(c=>c.beats.map(b=>b.end??b.start)))*60/110.04220623744209;
    assert(Math.abs(last-200.1)<0.001,`${p.difficulty} last note ${last}`);
  }
});
