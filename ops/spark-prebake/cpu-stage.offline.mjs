import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createS3BlobStore} from '../vendor/src/index.js';
import {stageCpu} from './cpu-stage.mjs';
import {runCpuShard} from './cpu-worker.mjs';
import {reconciledClient} from './put-transport.mjs';
const hash=(b,alg='sha256')=>createHash(alg).update(b).digest('hex');
const pin={provider:'beatsaver',mapId:'abc',chartKey:'a'.repeat(64),sourceVersionHash:'b'.repeat(40),packageSha256:'c'.repeat(64),checkOnly:false};
for(const scenario of ['mixed_final30','mixed_knee_priority','ok','corrupt','drift']) test(`CPU deferred publication: ${scenario}`,async()=>{
  const events=[],audit=[],objects=new Map(),switched=[];
  const journal=e=>audit.push(e);
  const mock={async send(c){
    const {Key,Body}=c.input;
    if(c.constructor.name==='PutObjectCommand'){objects.set(Key,Body);return {}}
    const bytes=objects.get(Key);
    if(c.constructor.name==='HeadObjectCommand')return {ContentLength:bytes.length,ETag:`"${hash(bytes,'md5')}"`};
    assert.equal(c.constructor.name,'GetObjectCommand');
    return {Body:{transformToByteArray:async()=>scenario==='corrupt'?Buffer.alloc(bytes.length,255):bytes}};
  }};
  const blobs=createS3BlobStore({bucket:'mock-only',client:reconciledClient(mock,{cpuReadback:true,journal})});
  const stores={blobs,catalog:{getChart:()=>scenario==='drift'?null:{...pin,packageBlobKey:`converted/${pin.chartKey}.json.gz`},putChart:r=>switched.push(r)},takedowns:{}};
  async function prepare({stores}) {
    const staged=stageCpu(stores,pin,journal), records=[];
    for(let i=0;i<18;i++){
      if(i===12 && scenario==='mixed_final30')throw new Error('Rulebook Mixed needs 1 eligible real section anchor before the final 30 seconds; found 0');
      if(i===13 && scenario==='mixed_knee_priority')throw new Error('Rulebook Mixed needs 1 eligible real section anchor after knee priority; found 0');
      const body=Buffer.alloc(1024,i),key=`converted/${pin.chartKey}/${hash(body)}.json.gz`;
      await staged.blobs.put(key,body);
      assert(body.equals(await staged.blobs.get(key)));
      assert.equal(objects.size,0);
      records.push({packageBlobKey:key});
    }
    for(const record of records)await staged.catalog.putChart(record);
  }
  if(scenario.startsWith('mixed')){
    await runCpuShard({rows:[{spark:'d',tier:'popular',mapId:'abc',pin}],spark:'d',tier:'popular',repair:true,stopped:()=>false,provider:{},stores,log:e=>events.push(e),prepareStoredFamily:prepare});
    assert.equal(events[0].eligibility,scenario);assert.equal(events[0].status,'held');
    assert.equal(audit.length,scenario==='mixed_final30'?12:13);
    assert(audit.every(e=>e.event==='candidate'));assert.equal(objects.size,0);
  }else{
    if(scenario==='ok')await prepare({stores});else await assert.rejects(prepare({stores}));
    const n=scenario==='corrupt'?1:18;
    for(const method of ['PUT','HEAD','GET'])assert.equal(audit.filter(e=>e.method===method).length,n);
    assert.equal(audit.filter(e=>e.event==='variant-head'&&e.verified).length,n);
    assert.equal(audit.filter(e=>e.event==='variant-readback'&&e.verified).length,scenario==='corrupt'?0:18);
  }
  assert.equal(switched.length,scenario==='ok'?18:0);
});
