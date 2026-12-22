import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {ensureSongCovers} from '../service/src/pipeline/song-covers.js';
import {createS3BlobStore} from '../vendor/src/index.js';
import {prepareCpuFamily} from './cpu-stage.mjs';
import {reconciledClient} from './put-transport.mjs';
const pin={provider:'beatsaver',mapId:'abc',sourceVersionHash:'b'.repeat(40),chartKey:'a'.repeat(64),packageSha256:'c'.repeat(64),checkOnly:false};
const hash=(b,alg='sha256')=>createHash(alg).update(b).digest('hex');
const archive=readFileSync(new URL('../service/test/fixtures/bsgen-two-diff.zip',import.meta.url));
const bake=async()=>{
  const data=new Map();
  await ensureSongCovers({get:k=>data.get(k)??null,put:(k,b)=>data.set(k,b)},pin.mapId,pin.sourceVersionHash,archive);
  return data;
};
test('two fresh encodes are identical and a missing 128 cover verifies before chart publication',async()=>{
  const initial=await bake(), second=await bake();
  assert.equal(initial.size,4);
  for(const [key,b] of initial)assert(b.equals(second.get(key)),key);
  const cover=[...initial.keys()].find(k=>k.endsWith('.128.ktx2'));
  for(const scenario of ['reset','conflict','mismatch','drift']){
    const data=new Map(initial);data.delete(cover);
    let puts=0,reads=0,switched=0;
    const client=reconciledClient({async send(c){
      const {Key,Body,IfNoneMatch,ContentMD5}=c.input;
      if(c.constructor.name==='PutObjectCommand'){
        if(Key===cover){
          puts++;assert(Body.equals(initial.get(cover)));assert.equal(IfNoneMatch,'*');
          assert.equal(ContentMD5,createHash('md5').update(Body).digest('base64'));
          if(scenario==='reset'&&puts===1)throw Object.assign(new Error('reset'),{code:'ECONNRESET'});
          if(scenario==='conflict'||scenario==='mismatch'){
            data.set(Key,scenario==='conflict'?initial.get(cover):Buffer.alloc(Body.length));
            throw Object.assign(new Error('conflict'),{$metadata:{httpStatusCode:412},name:'PreconditionFailed'});
          }
        }else assert(Key.startsWith('converted/'));
        data.set(Key,Body);return {};
      }
      const b=data.get(Key);
      if(!b)throw Object.assign(new Error('missing'),{name:c.constructor.name==='HeadObjectCommand'?'NotFound':'NoSuchKey',$metadata:{httpStatusCode:404},$response:{headers:{}}});
      if(c.constructor.name==='HeadObjectCommand')return {ContentLength:b.length,ETag:`"${hash(b,'md5')}"`};
      if(Key===cover)reads++;
      return {Body:{transformToByteArray:async()=>b}};
    }},{cpuReadback:true,reconcileCovers:true,currentPin:()=>pin});
    const blobs=createS3BlobStore({bucket:'mock-only',client});
    const stores={blobs,takedowns:{get:()=>false},catalog:{getChart:()=>scenario==='drift'?null:pin,putChart:()=>{assert(reads>=2);switched++}}};
    const run=()=>prepareCpuFamily(async({stores:s})=>{
      const b=Buffer.from('chart'),key=`converted/${pin.chartKey}/${hash(b)}.json.gz`;
      await s.blobs.put(key,b);await s.catalog.putChart({packageBlobKey:key});assert.equal(switched,0);
      await ensureSongCovers(s.blobs,pin.mapId,pin.sourceVersionHash,archive);
      return {repaired:1};
    },{pin,stores,repair:true},()=>{});
    if(['mismatch','drift'].includes(scenario)){await assert.rejects(run());assert.equal(switched,0)}
    else{await run();assert.equal(switched,1)}
    assert.equal(puts,scenario==='reset'?2:1);
  }
});
