// Exercise the real processNext error and queue path with the installed offline fixture.
import {fixture} from '../continuous-64/p16/gpu-fixture.offline.mjs';
import {createPipeline} from './service/src/pipeline/generate.js';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {unzipSync,zipSync,strToU8,strFromU8} from 'fflate';
import assert from 'node:assert/strict';

import {ServiceError} from '../service-a74b30b/src/domain/errors.js';
import {ServiceError as localError} from './service/src/domain/errors.js';
import {convertGeneratedPackage} from '../service-a74b30b/src/pipeline/convert.js';
import {convertGeneratedPackage as localConvert} from './service/src/pipeline/convert.js';
assert.equal(localError,ServiceError);assert.equal(localConvert,convertGeneratedPackage);
async function exercise(candidate, invalid=false, injected=false) {
  const root = await mkdtemp(`${process.cwd()}/fixture-`);
  const original = console.error;
  const failures=[], messages=[], writes=[];
  try {
    const f = await fixture(root);
    const run = f.deps.compute.run;
    f.deps.compute.run = async args=>{
      if (injected) throw new ServiceError('archive_invalid','fixture rejection');
      const generated = await run(args);
      const files = unzipSync(await readFile(generated.packagePath));
      const bpm = JSON.parse(strFromU8(files['Info.dat']))._beatsPerMinute;
      for (const key of Object.keys(files).filter(x=>x.endsWith('Standard.dat'))) {
        const source = JSON.parse(strFromU8(files[key]));
        const colorNotes = source._notes.filter(n=>n._type<2).map(n=>({b:n._time,x:n._lineIndex,y:n._lineLayer,c:n._type,d:n._cutDirection,a:0}));
        colorNotes.push({...colorNotes.at(-1),b:bpm*3.6});
        const chart = {version:'3.2.0',colorNotes,bpmEvents:[{b:1,m:invalid?0:bpm*1.2}],bombNotes:[],obstacles:[],sliders:[],burstSliders:[],basicBeatmapEvents:[]};
        files[key]=strToU8(JSON.stringify(chart));
      }
      await writeFile(generated.packagePath,zipSync(files));
      return generated;
    };
    const queue = {
      async claim(){return {...f.row,provider:'beatsaver',leaseId:'local',payload:{recipe:f.recipe,purpose:'backfill'}};},
      async fail(_id,_lease,message){failures.push(message);},async heartbeat(){},async complete(){throw Error('unexpected completion');}
    };
    const blobs={async put(key){writes.push(key.split('/')[0]);return {sha256:'0'.repeat(64)};}};
    const pipeline = (candidate ? createPipeline : f.createPipeline)({...f.deps,blobs,queue,catalog:f.catalog,takedowns:f.takedowns,providers:{beatsaver:f.provider}});
    console.error=(...args)=>messages.push(args);
    const out=await pipeline.processNext(f.options);
    assert.equal(out.ok,false);
    const {readdir} = await import('node:fs/promises');
    assert.deepEqual(await readdir(f.deps.workDir),[]);
    if (injected) {
      assert.equal(out.code,'archive_invalid');assert.equal(failures.length,1);
      assert.equal(messages.length,0);assert.deepEqual(writes,[]);
      return {out,failures,writes};
    }
    assert.equal(out.code,'generation_failed');
    assert.equal(failures.length,1);assert.match(failures[0],/chart failed sanity: .*notes end at .*audio ends at/);
    assert.deepEqual(writes,['raw']);
    if (candidate && !invalid) {
      assert.equal(messages.length,1);assert.equal(messages[0][0],'sv949');
      const result=JSON.parse(messages[0][1]);
      assert(result.prior>0);assert.equal(result.mapped,0);assert.equal(result.ends.length,20);
    } else assert.equal(messages.length,0);
    return {out,failures,writes};
  } finally { console.error=original;await rm(root,{recursive:true,force:true}); }
}
assert.deepEqual(await exercise(true,false,true),await exercise(false,false,true));
const baseline=await exercise(false);
assert.deepEqual(await exercise(true),baseline);
assert.deepEqual(await exercise(true,true),baseline);
console.log('Rejection preserved with and without diagnostic data',baseline.failures[0]);
