// Source API/cache regression: real handler/pipeline/converter/storage with existing
// synthetic archive/audio and counted compute. Injected annotation callback tests
// the disjoint baker seam, NOT positive choreography or installed acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {zipSync,unzipSync} from 'fflate';
import {normalizeSelectedMusicalProfile} from '../src/domain/selected-musical-profile.js';
import {normalizeRecipe,generatorFingerprint,recipeConverterFingerprint,legacyBsIntermediateKey,chartKey} from '../../out-qa.mjs';
import {createPipeline} from '../../out-qa.mjs';
import {annotateMusicalVariants} from '../src/pipeline/musical-variants.js';
import {createApi} from '../../out-qa.mjs';
import {createLocalBlobStore} from '../src/local/blob-store.js';
import {createLocalCatalogStore} from '../src/local/catalog-store.js';
import {createLocalSettingsStore,createLocalPickStore} from '../src/local/settings-picks.js';
import {createPermissiveGate} from '../src/pipeline/gate.js';
import {writeFakePackage} from './helpers/fake-package.js';
const A={profile:'selected-v1',mode:'flow',lane:'90',knees:true},B={profile:'selected-v1',mode:'boxing',lane:'360',knees:false};
const base={bsgenVersion:'1.5.3',weightsHash:'a'.repeat(64),stars:[3]},ref={provider:'beatsaver',mapId:'a014'};
const point=s=>({sourceSeconds:s,chartSeconds:s,beat:null});
const analysis=()=>({schema:'bsgen.musical-analysis',schemaVersion:1,algorithmVersion:'1.0.0',timing:{audioLeadInSeconds:0,beatCount:0},sections:[],drops:[],energy:{bins:[{start:point(0),end:point(8),rmsRelative:.5}]}});
const sha=b=>createHash('sha256').update(b).digest('hex');
const sourceAssociation={sourceVersionHash:'e'.repeat(40),sourceDownloadUrl:'https://cdn.test/chart.zip',sourceVersionVerifiedAt:'2026-12-10T21:00:00.000Z'};
async function harness(){
 const root=await mkdtemp(join(tmpdir(),'selected-api-')),audio=join(root,'original.wav'),pcm=Buffer.alloc(44+200*8000*2);pcm.write('RIFF');pcm.writeUInt32LE(pcm.length-8,4);pcm.write('WAVEfmt ',8);pcm.writeUInt32LE(16,16);pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);pcm.writeUInt32LE(8000,24);pcm.writeUInt32LE(16000,28);pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);pcm.write('data',36);pcm.writeUInt32LE(pcm.length-44,40);await writeFile(audio,pcm);
 const calls={analyze:0,model:0,bake:[],charged:0},blobs=createLocalBlobStore({root:join(root,'b')}),catalog=createLocalCatalogStore({root:join(root,'c')}),queue=dynamoQueue();
 const put=blobs.put;blobs.put=(key,bytes)=>{assert.ok(!key.startsWith('transient-audio/'),'normal, Spark and CPU publishers must not persist BeatSaver audio');return put(key,bytes);};
 const deps={blobs,catalog,queue,providers:{beatsaver:{async resolve(r){return{ref:r,archiveDigest:'b'.repeat(64),title:'Fixture',...sourceAssociation};},async resolveSource(r,proof){assert.equal(r.provider,'beatsaver');assert.equal(proof.archiveSha256,'b'.repeat(64));assert.equal(proof.audioSha256,sha(pcm));return{...sourceAssociation,entry:'Original/original.wav'};},async audio(){return{kind:'audio',path:audio,entry:'Original/original.wav',async dispose(){}};}}},compute:{async analyzeAudio(){calls.analyze++;return analysis();},async run(r){calls.model++;return{packagePath:await writeFakePackage(r.outDir,'selected-source'),log:'',elapsedMs:1,bsgenVersion:'1.5.3'};}},gate:createPermissiveGate(),workDir:join(root,'w'),converter:{converterVersion:'selected-fixture-v1',profileHash:'p'},async annotateMusicalVariants(bundle,selection){if(selection){assert.deepEqual(selection,normalizeSelectedMusicalProfile(selection));calls.bake.push(structuredClone(selection));bundle.selectedApiFixtureProfile=structuredClone(selection);}}};
 const pipeline=createPipeline(deps),settings=createLocalSettingsStore({root:join(root,'s')}),picks=createLocalPickStore({root:join(root,'s')});await settings.set({'tiers.paid.dailyNewSongs':10});
 const options={pipeline,options:{inline:false},usage:{async read(){return{coldToday:0,youtubeThisHour:0};},async charge(){calls.charged++;}},resolveIdentity:async t=>t==='paid'?{subject:'fixture-athlete',tier:'paid',verified:true}:null};const api=createApi(options),pickApi=createApi({...options,settings,picks});
 const request=(selection,path='/v1/requests')=>({method:'POST',path,headers:{authorization:'Bearer paid'},body:{...ref,recipe:{...base,musicalVariants:selection}}});
 const query=selection=>({bsgenVersion:base.bsgenVersion,weightsHash:base.weightsHash,stars:'3',musicalVariants:JSON.stringify(selection)});
 return{root,deps,pipeline,api,pickApi,request,query,calls,blobs,catalog,queue,picks,close:()=>rm(root,{recursive:true,force:true})};
}
test('selected-v1 exact detached DTO; no unknown fields/coercion/accessors',()=>{
 const n=normalizeSelectedMusicalProfile({...A});assert.deepEqual(n,A);assert.notEqual(n,A);for(const bad of [{...A,extra:1},{...A,knees:'true'},{...A,lane:90},{...A,mode:'vr'},{profile:'selected-v1',mode:'flow',lane:'off'},null])assert.throws(()=>normalizeSelectedMusicalProfile(bad),{code:'invalid_request'});
 const getter={...A};Object.defineProperty(getter,'knees',{enumerable:true,get(){throw Error('must not read accessor');}});assert.throws(()=>normalizeSelectedMusicalProfile(getter),{code:'invalid_request'});
});
test('only new selected profiles share analyzed base fingerprint; final identities differ',()=>{
 const a=normalizeRecipe({...base,musicalVariants:A}),b=normalizeRecipe({...base,musicalVariants:B}),raw=normalizeRecipe({...base,musicalAnalysisVersion:'1.0.0'});assert.equal(a.musicalAnalysisVersion,'1.0.0');assert.equal(generatorFingerprint(a),generatorFingerprint(b));assert.equal(generatorFingerprint(a),generatorFingerprint(raw));assert.notEqual(recipeConverterFingerprint({converterVersion:'c',profileHash:'p'},a),recipeConverterFingerprint({converterVersion:'c',profileHash:'p'},b));assert.throws(()=>normalizeRecipe({...base,musicalAnalysisVersion:null,musicalVariants:A}),{code:'invalid_request'});
});
test('ACTUAL handler cold profiles share ONE base job, poll own final records, toggle without compute',async()=>{
 const h=await harness();try{
  const [a,b]=await Promise.all([h.api.handle(h.request(A)),h.api.handle(h.request(B))]);assert.equal(a.status,202,JSON.stringify(a));assert.equal(b.status,202,JSON.stringify(b));assert.equal(a.body.jobId,b.body.jobId);assert.notEqual(a.body.chartKey,b.body.chartKey);assert.equal(h.calls.charged,0,'public song admission does not charge account quota');assert.deepEqual(JSON.parse(new URL(a.headers.location,'http://local').searchParams.get('musicalVariants')),A);
  const work=await h.pipeline.processNext();assert.equal(work.ok,true);assert.deepEqual([h.calls.analyze,h.calls.model],[1,1]);assert.equal(await h.pipeline.processNext(),null);
  const baseRecord=work.record,rawBefore=sha(await h.blobs.get(baseRecord.rawChartsKey)),baseBefore=sha(await h.pipeline.fetchPackage(baseRecord));
  const poll=sel=>h.api.handle({method:'GET',headers:{authorization:'Bearer paid'},path:`/v1/requests/${a.body.jobId}`,query:{musicalVariants:JSON.stringify(sel)}});
  const [pa,pb]=await Promise.all([poll(A),poll(B)]);for(const [reply,sel,initial]of[[pa,A,a],[pb,B,b]]){assert.equal(reply.status,200);assert.equal(reply.body.state,'done');assert.deepEqual(reply.body.selectedMusicalProfile,sel);assert.equal(reply.body.chartKey,initial.body.chartKey);assert.equal(reply.body.laneChangesAvailable,false);assert.equal(reply.body.message,sel.knees?'No eligible musical opportunity for knee strikes, lane changes':'Song is too short for lane changes');if(sel.knees)assert.equal(reply.body.kneeStrikesAvailable,false);}assert.notEqual(pa.body.packageSha256,pb.body.packageSha256);
  for(const sel of[A,B,A]){const hit=await h.api.handle({method:'GET',headers:{authorization:'Bearer paid'},path:`/v1/maps/beatsaver/${ref.mapId}`,query:h.query(sel)});assert.equal(hit.status,200);assert.deepEqual(hit.body.selectedMusicalProfile,sel);const pkg=await h.api.handle({method:'GET',headers:{authorization:'Bearer paid'},path:`/v1/maps/beatsaver/${ref.mapId}/package`,query:h.query(sel)});assert.equal(pkg.status,200);assert.deepEqual(JSON.parse(new TextDecoder().decode(pkg.body)).selectedApiFixtureProfile,sel);}
  await h.catalog.deleteChart(baseRecord.chartKey); // Derive from a selected sibling's immutable raw, not its profile/status.
  const c={...A,mode:'mixed',lane:'off',knees:false},warm=await h.api.handle(h.request(c));assert.equal(warm.status,200,'new profile derives from warm base without worker');assert.deepEqual(warm.body.selectedMusicalProfile,c);assert.equal(Object.hasOwn(warm.body,'laneChangesAvailable'),false);
  assert.deepEqual([h.calls.analyze,h.calls.model,h.calls.bake.length],[1,1,3]);assert.equal(sha(await h.blobs.get(baseRecord.rawChartsKey)),rawBefore);assert.equal(sha(await h.pipeline.fetchPackage(baseRecord)),baseBefore);
  const done=await h.api.handle(h.request(B));assert.equal(done.status,200);assert.deepEqual(done.body.selectedMusicalProfile,B);
 }finally{await h.close();}
});
test('selected picks preserve entitlement and reject bad JSON/DTO before pick charge',async()=>{
 const h=await harness();try{
  const bad=await h.pickApi.handle(h.request({...A,knees:'yes'},'/v1/picks'));assert.equal(bad.status,400);assert.equal(await h.picks.countedToday('fixture-athlete'),0);
  const req=h.request(A,'/v1/picks'),queued=await h.pickApi.handle(req);assert.equal(queued.status,202);assert.equal(queued.body.counted,false);assert.equal((await h.pickApi.handle(req)).body.counted,false);await h.pipeline.processNext();await h.pickApi.handle({method:'GET',headers:{authorization:'Bearer paid'},path:`/v1/requests/${queued.body.jobId}`,query:{musicalVariants:JSON.stringify(A)}});
  const denied=await h.pickApi.handle({method:'GET',path:`/v1/maps/beatsaver/${ref.mapId}/package`,query:h.query(A)});assert.equal(denied.status,403);
  const ok=await h.pickApi.handle({method:'GET',path:`/v1/maps/beatsaver/${ref.mapId}/package`,headers:{authorization:'Bearer paid'},query:h.query(A)});assert.equal(ok.status,200);
  for(const path of[`/v1/maps/beatsaver/${ref.mapId}`,`/v1/maps/beatsaver/${ref.mapId}/package`,`/v1/maps/beatsaver/${ref.mapId}/audio`,`/v1/requests/${queued.body.jobId}`]){const r=await h.api.handle({method:'GET',path,query:{musicalVariants:'{'}});assert.equal(r.status,400);assert.equal(r.body.code,'invalid_request');}
 }finally{await h.close();}
});
test('missing/legacy unannotated raw is NOT a selected hit or secret analysis backfill',async()=>{
 const h=await harness();try{await h.pipeline.generate(ref,base);assert.deepEqual([h.calls.analyze,h.calls.model],[0,1]);const miss=await h.pipeline.lookup(ref,{...base,musicalVariants:A});assert.equal(miss.hit,false);assert.deepEqual([h.calls.analyze,h.calls.model],[0,1]);}finally{await h.close();}
});
test('base completing between selected cache lookup and enqueue is NOT requeued',async()=>{
 const h=await harness();try{const first=await h.api.handle(h.request(A));assert.equal(first.status,202);const find=h.queue.findByKey;let trigger=true;h.queue.findByKey=async key=>{const item=await find(key);if(trigger&&item){trigger=false;assert.equal((await h.pipeline.processNext()).ok,true);}return item;};const second=await h.api.handle(h.request(B));assert.equal(second.status,200,JSON.stringify(second));assert.deepEqual(second.body.selectedMusicalProfile,B);assert.equal(await h.pipeline.processNext(),null);assert.deepEqual([h.calls.analyze,h.calls.model],[1,1]);}finally{await h.close();}
});
test('cold unavailable90 and lane-off knees share successful base and retain own ready availability',async()=>{
 const h=await harness();try{
  const kneeOnly={profile:'selected-v1',mode:'boxing',lane:'off',knees:true};
  const [a,b]=await Promise.all([h.api.handle(h.request(A)),h.api.handle(h.request(kneeOnly))]);
  assert.equal(a.status,202);assert.equal(b.status,202);assert.equal(a.body.jobId,b.body.jobId);
  assert.equal((await h.pipeline.processNext()).ok,true);
  const poll=sel=>h.api.handle({method:'GET',headers:{authorization:'Bearer paid'},path:`/v1/requests/${a.body.jobId}`,query:{musicalVariants:JSON.stringify(sel)}});
  const [pa,pb]=await Promise.all([poll(A),poll(kneeOnly)]);
  assert.equal(pa.status,200);assert.equal(pa.body.state,'done');assert.equal(pa.body.laneChangesAvailable,false);assert.equal(pa.body.message,'No eligible musical opportunity for knee strikes, lane changes');assert.equal(pa.body.kneeStrikesAvailable,false);assert.deepEqual(pa.body.selectedMusicalProfile,A);
  assert.equal(pb.status,200);assert.equal(pb.body.state,'done');assert.deepEqual(pb.body.selectedMusicalProfile,kneeOnly);assert.equal(Object.hasOwn(pb.body,'laneChangesAvailable'),false);assert.notEqual(pa.body.chartKey,pb.body.chartKey);assert.notEqual(pa.body.packageSha256,pb.body.packageSha256);
  assert.equal((await h.queue.get(a.body.jobId)).state,'done','negative availability never fails shared base');
  for(const sel of[A,kneeOnly,A]){const response=await h.api.handle(h.request(sel));assert.equal(response.status,200);assert.deepEqual(response.body.selectedMusicalProfile,sel);}
  assert.deepEqual([h.calls.analyze,h.calls.model],[1,1]);assert.equal(h.calls.bake.length,2);
 }finally{await h.close();}
});
test('one real synthetic knee is available through the actual API; zero stays explicitly unavailable',async()=>{
  for(const count of[1,0]){
    const h=await harness();try{
      h.deps.compute.analyzeAudio=async()=>{h.calls.analyze++;return{...analysis(),drops:count?[{id:'drop-only',...point(20),strength:1,confidence:1,reasons:['sustained_energy_rise']}]:[]};};
      const pipeline=createPipeline({...h.deps,annotateMusicalVariants});
      const selection={profile:'selected-v1',mode:'flow',lane:'off',knees:true};
      const generated=await pipeline.generate(ref,{...base,musicalVariants:selection});
      const bundle=JSON.parse(new TextDecoder().decode(await pipeline.fetchPackage(generated.record)));
      assert.equal(bundle.musicalVariants.schemaVersion,5);
      assert.ok(bundle.musicalVariants.kneePlans.every(p=>p.cues.length===count));
      const api=createApi({pipeline,options:{inline:false},resolveIdentity:async()=>({subject:'fixture-athlete',tier:'paid',verified:true})});
      const reply=await api.handle(h.request(selection));
      assert.equal(reply.status,200);assert.equal(reply.body.state,'done');assert.equal(reply.body.kneeStrikesAvailable,Boolean(count));
      if(count)assert.equal(Object.hasOwn(reply.body,'message'),false);
      else assert.equal(reply.body.message,'No eligible musical opportunity for knee strikes');
      assert.deepEqual([h.calls.analyze,h.calls.model],[1,1]);
    }finally{await h.close();}
  }
});
test('explicit short Mixed availability reaches ready API and never leaks into an OFF sibling',async()=>{
 const h=await harness();try{
  const mixed={profile:'selected-v1',mode:'mixed',lane:'off',knees:false};
  await h.pipeline.generate(ref,{...base,musicalVariants:mixed});
  const reply=await h.api.handle(h.request(mixed));assert.equal(reply.status,200);assert.equal(reply.body.modeSwitchesAvailable,false);assert.equal(reply.body.message,'Song is too short for mode switches');assert.equal(Object.hasOwn(reply.body,'kneeStrikesAvailable'),false);
  const off={...mixed,mode:'flow'};const normal=await h.api.handle(h.request(off));assert.equal(normal.status,200);assert.equal(Object.hasOwn(normal.body,'modeSwitchesAvailable'),false);assert.equal(Object.hasOwn(normal.body,'kneeStrikesAvailable'),false);assert.equal(Object.hasOwn(normal.body,'message'),false);assert.deepEqual([h.calls.analyze,h.calls.model],[1,1]);
 }finally{await h.close();}
});
test('one genuine synthetic section switch is available through the actual Mixed API',async()=>{
  const h=await harness();try{
    h.deps.compute.analyzeAudio=async()=>{
      h.calls.analyze++;
      return{...analysis(),sections:[0,70].map((seconds,index)=>({
        id:`section-${index}`,start:point(seconds),end:point(index?200:70),
        strength:1,confidence:1,reasons:[index?'sustained_spectral_band_change':'source_start'],
      }))};
    };
    const pipeline=createPipeline({...h.deps,annotateMusicalVariants});
    const mixed={profile:'selected-v1',mode:'mixed',lane:'off',knees:false};
    const generated=await pipeline.generate(ref,{...base,musicalVariants:mixed});
    const bundle=JSON.parse(new TextDecoder().decode(await pipeline.fetchPackage(generated.record)));
    assert.equal(bundle.musicalVariants.plans[0].transitions.length,1);
    assert.equal(bundle.musicalVariants.plans[0].transitions[0].sourceCandidateId,'section-1');
    const api=createApi({pipeline,options:{inline:false},resolveIdentity:async()=>({subject:'fixture-athlete',tier:'paid',verified:true})});
    const reply=await api.handle(h.request(mixed));
    assert.equal(reply.status,200);assert.equal(reply.body.modeSwitchesAvailable,true);
    assert.equal(Object.hasOwn(reply.body,'message'),false);
    assert.deepEqual([h.calls.analyze,h.calls.model],[1,1]);
  }finally{await h.close();}
});
function currentDefault(h) {
  return createPipeline({...h.deps,versions:{stable:{version:base.bsgenVersion,weightsHash:base.weightsHash},preview:null,legacy:null}});
}
async function backgroundBase(h,mapId='A014') {
  const recipe=normalizeRecipe({...base,stars:undefined,musicalAnalysisVersion:'1.0.0'});
  const intermediate=legacyBsIntermediateKey(recipe,{...ref,mapId},'b'.repeat(64));
  const key=chartKey(intermediate,recipeConverterFingerprint(h.deps.converter,recipe));
  const item=await h.queue.enqueue({intermediateKey:intermediate,...ref,mapId,inputDigest:'b'.repeat(64),priority:0,payload:{recipe,chartKey:key,purpose:'backfill'}});
  return {recipe,intermediate,key,item};
}
test('Phase2A ordinary default promotes an analyzed legacy-case background job instead of queuing a second generation',async()=>{
  const h=await harness();try{
    const work=await backgroundBase(h),pipeline=currentDefault(h);
    const reply=await pipeline.submit(ref,{}, {priority:1});assert.equal(reply.jobId,work.item.id);assert.equal(reply.chartKey,work.key);assert.equal(reply.fresh,false);
    const stored=await h.queue.get(reply.jobId);assert.equal(stored.priority,1);assert.equal(stored.mapId,'A014');assert.equal((await h.queue.list()).length,1);
    assert.equal(await h.queue.claim({provider:'beatsaver',purpose:'backfill',minPriority:0,maxPriority:0}),null);
    const lease=await h.queue.claim({minPriority:1,leaseMs:60000});
    const selected=await pipeline.submit(ref,{musicalVariants:A},{priority:2});assert.equal(selected.state,'leased');assert.equal(selected.jobId,lease.id);
    assert.equal(selected.chartKey,chartKey(work.intermediate,recipeConverterFingerprint(h.deps.converter,normalizeRecipe({...work.recipe,musicalVariants:A}))));
    assert.equal((await h.queue.get(lease.id)).leaseId,lease.leaseId);assert.equal((await h.queue.get(lease.id)).priority,2);assert.equal(h.calls.model,0);
  }finally{await h.close();}
});
test('Phase2A actual API joins a valid Spark lease without enqueue, launcher wake or lease/priority theft',async()=>{
  const h=await harness();try{
    const work=await backgroundBase(h),pipeline=currentDefault(h),lease=await h.queue.claim({provider:'beatsaver',purpose:'backfill',minPriority:0,maxPriority:0,leaseMs:60000});
    h.queue.enqueue=async()=>{throw Error('leased base must be joined, not enqueued');};let launch=0;
    const api=createApi({pipeline,options:{inline:false},resolveIdentity:async()=>({subject:'fixture-athlete',tier:'paid',verified:true}),onQueued:async()=>{launch++;}});
    for(const recipe of [{},{musicalVariants:A}]){
      const reply=await api.handle({method:'POST',path:'/v1/requests',headers:{authorization:'Bearer paid'},body:{...ref,recipe}});assert.equal(reply.status,202);assert.equal(reply.body.state,'leased');assert.equal(reply.body.jobId,work.item.id);
    }
    const after=await h.queue.get(lease.id);assert.deepEqual(after,{...lease,priority:2});assert.equal(launch,0);assert.equal(h.calls.model,0);
    assert.equal(await h.queue.claim({minPriority:1,now:lease.leaseExpiresAt-1}),null);
    await h.queue.complete(lease.id,lease.leaseId);
    assert.equal((await h.queue.get(lease.id)).state,'done');
  }finally{await h.close();}
});
test('Phase2A selected player rescues an abandoned lease; public worker completes the same job',async()=>{
  const h=await harness();try{
    const work=await backgroundBase(h),pipeline=currentDefault(h);
    const lease=await h.queue.claim({maxPriority:0,now:1,leaseMs:1});
    assert.equal(await pipeline.processNext({minPriority:1}),null);
    const recipe={musicalVariants:A};
    const reply=await pipeline.submit(ref,recipe,{priority:2});
    assert.equal(reply.jobId,work.item.id);assert.equal(reply.fresh,false);
    assert.deepEqual(await h.queue.get(lease.id),{...lease,priority:2});
    assert.equal((await pipeline.processNext({minPriority:1,provider:'beatsaver'})).ok,true);
    const done=await pipeline.jobStatus(reply.jobId,recipe);
    assert.equal(done.state,'done');assert.equal(done.record.chartKey,reply.chartKey);
    assert.equal(done.attempts,2);assert.equal(h.calls.model,1);
  }finally{await h.close();}
});
test('Phase2A losing promotion to completion uses the joined legacy chart and does not requeue',async()=>{
  const h=await harness();try{
    const work=await backgroundBase(h),pipeline=currentDefault(h),join=h.queue.joinLive;
    h.queue.joinLive=async (...args)=>{
      assert.equal((await pipeline.processNext({maxPriority:0})).ok,true);
      return join(...args);
    };
    const reply=await pipeline.submit(ref,{musicalVariants:A},{priority:2});
    assert.equal(reply.state,'done');assert.equal(reply.record.intermediateKey,work.intermediate);
    assert.equal(reply.record.recipe.musicalVariants.mode,A.mode);
    assert.equal((await h.queue.get(work.item.id)).state,'done');assert.equal(h.calls.model,1);
  }finally{await h.close();}
});
for(const state of ['failed',null]) test(`Phase2A join race to ${state} never requeues`,async()=>{
  const h=await harness();try{
    await backgroundBase(h);const pipeline=currentDefault(h);
    h.queue.joinLive=async item=>state?{...item,state}:null;
    h.queue.enqueue=async()=>assert.fail('no requeue');
    await assert.rejects(pipeline.submit(ref,{}, {priority:1}),{code:state?'generation_failed':'compute_unavailable'});
  }finally{await h.close();}
});
test('Phase2A inline processing honors the joined analyzed job recipe and actual legacy key',async()=>{
  const h=await harness();try{
    const work=await backgroundBase(h),pipeline=currentDefault(h),done=await pipeline.generate(ref,{});
    assert.equal(done.record.intermediateKey,work.intermediate);assert.equal(done.record.chartKey,work.key);assert.equal(done.record.recipe.musicalAnalysisVersion,'1.0.0');assert.equal(done.record.generatorFingerprint,generatorFingerprint(work.recipe));
    assert.deepEqual([h.calls.analyze,h.calls.model,h.calls.bake.length],[1,1,0]);assert.equal((await h.queue.list()).length,1);
  }finally{await h.close();}
});
test('Phase2A legacy base completing during selected probes returns the real derived key without a duplicate enqueue',async()=>{
  const h=await harness();try{
    const work=await backgroundBase(h),pipeline=currentDefault(h),find=h.queue.findByKey;let published=false;
    h.queue.findByKey=async key=>{const item=await find(key);if(!published&&key===work.intermediate&&item?.state==='queued'){published=true;assert.equal((await pipeline.processNext({provider:'beatsaver',purpose:'backfill',minPriority:0,maxPriority:0})).ok,true);return{...item,state:'done'};}return item;};
    const reply=await pipeline.submit(ref,{musicalVariants:A},{priority:2});assert.equal(reply.state,'done');assert.equal(reply.record.chartKey,chartKey(work.intermediate,recipeConverterFingerprint(h.deps.converter,normalizeRecipe({...work.recipe,musicalVariants:A}))));
    assert.equal((await h.queue.list()).length,1);assert.equal((await h.queue.get(work.item.id)).state,'done');assert.deepEqual([h.calls.analyze,h.calls.model],[1,1]);
  }finally{await h.close();}
});

function upgradedDefault(h) {
  const pipeline=createPipeline({...h.deps,versions:{stable:{version:'1.5.4',weightsHash:'c'.repeat(64)},preview:null,legacy:{version:base.bsgenVersion,weightsHash:base.weightsHash}}});
  const calls={enqueue:0,launcher:0},enqueue=h.queue.enqueue;
  h.queue.enqueue=(...args)=>{calls.enqueue++;return enqueue(...args);};
  const api=createApi({pipeline,options:{inline:false},resolveIdentity:async()=>({subject:'fixture-athlete',tier:'paid',verified:true}),onQueued:async()=>{calls.launcher++;}});
  const request=(recipe={},mapId=ref.mapId)=>({method:'POST',path:'/v1/requests',headers:{authorization:'Bearer paid'},body:{provider:'beatsaver',mapId,recipe}});
  return {pipeline,api,calls,request};
}
const ordinaryBase={...base,stars:undefined,musicalAnalysisVersion:'1.0.0'};

test('Phase2A actual API ordinary default reuses analyzed legacy-case ready chart across producer bump; zero enqueue/launcher',async()=>{
  const h=await harness();try{
    const seeded=(await h.pipeline.generate({...ref,mapId:'A014'},ordinaryBase)).record;
    const intermediate=legacyBsIntermediateKey(normalizeRecipe(seeded.recipe),{...ref,mapId:'A014'},seeded.inputDigest);
    const legacy={...seeded,chartKey:chartKey(intermediate,seeded.converterFingerprint),intermediateKey:intermediate};
    await h.catalog.putChart(legacy);await h.catalog.deleteChart(seeded.chartKey);
    const bytes=await h.pipeline.fetchPackage(legacy),next=upgradedDefault(h);
    for(const mapId of ['a014','A014']){
      const reply=await next.api.handle(next.request({},mapId));assert.equal(reply.status,200);assert.equal(reply.body.chartKey,legacy.chartKey);
      const hit=await next.pipeline.lookup({...ref,mapId},{});assert.equal(hit.hit,true);assert.equal(hit.record.bsgenVersion,'1.5.3');assert.deepEqual(hit.record.recipe,legacy.recipe);assert.equal(hit.record.packageSha256,legacy.packageSha256);
      assert.deepEqual(await next.pipeline.fetchPackage(hit.record),bytes);
    }
    assert.deepEqual(next.calls,{enqueue:0,launcher:0});assert.deepEqual([h.calls.analyze,h.calls.model,h.calls.bake.length],[1,1,0]);
  }finally{await h.close();}
});

test('Phase2A exact-spelling catalog seam finds uppercase legacy ready from lowercase and dedupes associations',async()=>{
  const h=await harness();try{
    const seeded=(await h.pipeline.generate({...ref,mapId:'A014'},ordinaryBase)).record;
    const intermediate=legacyBsIntermediateKey(normalizeRecipe(seeded.recipe),{...ref,mapId:'A014'},seeded.inputDigest);
    const legacy={...seeded,chartKey:chartKey(intermediate,seeded.converterFingerprint),intermediateKey:intermediate};
    await h.catalog.putChart(legacy);await h.catalog.deleteChart(seeded.chartKey);
    const probes=[],associations=[],resolve=h.deps.providers.beatsaver.resolve;
    // The actual Dynamo adapter reads exact spellings; unlike the local store it
    // must not hide a missing service transition probe. Duplicate GSI rows dedupe.
    h.catalog.listByMap=async(provider,mapId)=>{assert.equal(provider,'beatsaver');probes.push(mapId);return mapId==='A014'?[legacy,legacy]:[];};
    h.deps.providers.beatsaver.resolve=async(r,options)=>{associations.push(options.knownArchives);return resolve(r);};
    const next=upgradedDefault(h),reply=await next.api.handle(next.request({},'a014'));
    assert.equal(reply.status,200,JSON.stringify(reply));assert.equal(reply.body.chartKey,legacy.chartKey);assert.equal(reply.body.packageSha256,legacy.packageSha256);
    assert.deepEqual(probes,['a014','A014']);assert.deepEqual(associations,[[legacy]]);assert.deepEqual(next.calls,{enqueue:0,launcher:0});assert.equal(h.calls.model,1);
  }finally{await h.close();}
});

test('Phase2A explicit producer pin and changed source/recipe stay strict instead of arbitrary ready fallback',async()=>{
  const h=await harness();try{
    await h.pipeline.generate(ref,ordinaryBase);const next=upgradedDefault(h);
    for(const recipe of [{version:'stable'},{seed:7},{offsetMs:10},{stars:[3]},{modes:['flow']}]) assert.equal((await next.pipeline.lookup(ref,recipe)).hit,false);
    assert.equal((await next.pipeline.lookup(ref,{version:'legacy',musicalAnalysisVersion:'1.0.0'})).hit,true);
    h.deps.providers.beatsaver.resolve=async r=>({ref:r,archiveDigest:'d'.repeat(64)});
    assert.equal((await next.pipeline.lookup(ref,{})).hit,false);assert.deepEqual(next.calls,{enqueue:0,launcher:0});assert.equal(h.calls.model,1);
  }finally{await h.close();}
});

test('Phase2A selected CPU families reuse the old analyzed ordinary producer and keep its real recipe; no queue/launcher',async()=>{
  const h=await harness();try{
    const source=(await h.pipeline.generate(ref,ordinaryBase)).record,next=upgradedDefault(h);
    for(const selection of [A,B,A]){
      const reply=await next.api.handle(next.request({musicalVariants:selection}));assert.equal(reply.status,200);
      const hit=await next.pipeline.lookup(ref,{musicalVariants:selection});assert.equal(hit.hit,true);assert.equal(hit.record.intermediateKey,source.intermediateKey);
      assert.equal(hit.record.bsgenVersion,'1.5.3');assert.equal(hit.record.recipe.weightsHash,base.weightsHash);assert.deepEqual(hit.record.selectedMusicalProfile,selection);
    }
    assert.deepEqual(next.calls,{enqueue:0,launcher:0});assert.deepEqual([h.calls.analyze,h.calls.model,h.calls.bake.length],[1,1,2]);
    const ordinary=await next.pipeline.lookup(ref,{});assert.equal(ordinary.record.chartKey,source.chartKey);assert.equal(Object.hasOwn(ordinary.record,'selectedMusicalProfile'),false);
  }finally{await h.close();}
});

test('Phase2A null-analysis legacy raw cannot silently satisfy selected-v1 after a producer bump',async()=>{
  const h=await harness();try{
    await h.pipeline.generate(ref,{...base,stars:undefined});const next=upgradedDefault(h);
    assert.equal((await next.pipeline.lookup(ref,{musicalVariants:A})).hit,false);
    const reply=await next.api.handle(next.request({musicalVariants:A}));assert.equal(reply.status,202);assert.deepEqual(next.calls,{enqueue:1,launcher:1});assert.deepEqual([h.calls.analyze,h.calls.model,h.calls.bake.length],[0,1,0]);
  }finally{await h.close();}
});

test('Phase2A lookup supplies and conditionally binds verified source association without rewriting native/audio fields or renewing it',async()=>{
  const h=await harness();try{
    const source=(await h.pipeline.generate(ref,ordinaryBase)).record,next=upgradedDefault(h);
    const association={...sourceAssociation};
    const legacy={...source};for(const key of Object.keys(association))delete legacy[key];await h.catalog.putChart(legacy);
    const seen=[];h.deps.providers.beatsaver.resolve=async(r,options)=>{seen.push(options.knownArchives);return{ref:r,archiveDigest:source.inputDigest,...association};};
    let binds=0;const bind=h.catalog.associateSourceVersion;h.catalog.associateSourceVersion=(...args)=>{binds++;return bind(...args);};
    const first=await next.pipeline.lookup(ref,{}),second=await next.pipeline.lookup(ref,{});
    assert.equal(first.hit,true);assert.equal(second.hit,true);assert.equal(binds,1);assert.equal(seen[0][0].sourceVersionHash,undefined);assert.equal(seen[1][0].sourceVersionHash,association.sourceVersionHash);
    for(const [key,value] of Object.entries(association))assert.equal(second.record[key],value);
    assert.equal(second.record.packageSha256,source.packageSha256);assert.equal(second.record.audioBlobKey,source.audioBlobKey);assert.deepEqual(next.calls,{enqueue:0,launcher:0});
  }finally{await h.close();}
});

for(const selection of [null,A])test(`Phase2B ACTUAL ready ${selection?'selected':'ordinary'} API upgrades legacy final manifest from raw without model/audio/enqueue/launcher`,async()=>{
  const h=await harness();try{
    const run=h.deps.compute.run;h.deps.compute.run=async r=>({...await run(r),log:'song: starts at 0.00 s; 0.15 s of silence put before it\nsong: -20.0 LUFS, quieter than target; raised 3.0 dB'});
    const recipe={...ordinaryBase,...(selection?{musicalVariants:selection}:{})};
    const source=(await h.pipeline.generate(ref,recipe)).record;
    const original=JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage(source)));
    assert.deepEqual(original.audioManifest.edits,{leadSeconds:.15,gainDb:3});
    const legacyBundle=structuredClone(original);
    legacyBundle.audioManifest={...legacyBundle.audioManifest,source:{...legacyBundle.audioManifest.source,serverDelivered:true},edits:{leadSeconds:0,gainDb:0},verify:{kind:'sha256',sha256:'f'.repeat(64)}};
    const oldBytes=gzipSync(Buffer.from(JSON.stringify(legacyBundle))),oldKey=`converted/${source.chartKey}.legacy-final.json.gz`;
    await h.blobs.put(oldKey,oldBytes);
    const legacy={...source,packageBlobKey:oldKey,manifestBlobKey:oldKey,packageSha256:sha(oldBytes),audioBlobKey:'transient-audio/legacy',audioExpiresAt:'2099-01-01T00:00:00.000Z'};
    await h.catalog.putChart(legacy);
    let proofs=0;const resolve=h.deps.providers.beatsaver.resolveSource;
    h.deps.providers.beatsaver.resolveSource=async(...args)=>{proofs++;return resolve(...args);};
    h.deps.providers.beatsaver.audio=async()=>{throw Error('ready upgrade must not download/render audio');};
    const puts=[],put=h.blobs.put;h.blobs.put=(key,bytes)=>{puts.push(key);assert.ok(!key.startsWith('transient-audio/'));return put(key,bytes);};
    h.blobs.delete=async()=>{throw Error('upgrade must not delete old objects');};
    const next=upgradedDefault(h),request=next.request(selection?{musicalVariants:selection}:{});
    const reply=await next.api.handle(request);assert.equal(reply.status,200,JSON.stringify(reply));assert.equal(reply.body.chartKey,source.chartKey);
    const current=await h.catalog.getChart(source.chartKey);
    assert.notEqual(current.packageSha256,legacy.packageSha256);assert.equal(reply.body.packageSha256,current.packageSha256);
    const stored=await h.blobs.get(current.packageBlobKey);assert.equal(sha(stored),current.packageSha256);
    const delivered=JSON.parse(gunzipSync(stored));assert.deepEqual(delivered,original,'original source manifest/analysis and accepted native packages survive');
    for(const key of ['chartKey','intermediateKey','bsgenVersion','generatorFingerprint','converterFingerprint','converterVersion','recipe','selectedMusicalProfile'])assert.deepEqual(current[key],legacy[key],key);
    assert.equal(Object.hasOwn(current,'audioBlobKey'),false);assert.equal(Object.hasOwn(current,'audioExpiresAt'),false);
    assert.deepEqual(Buffer.from(await h.blobs.get(oldKey)),oldBytes);assert.deepEqual(next.calls,{enqueue:0,launcher:0});assert.deepEqual([h.calls.analyze,h.calls.model],[1,1]);
    const query=selection?{musicalVariants:JSON.stringify(selection)}:{};
    const packageReply=await next.api.handle({method:'GET',path:`/v1/maps/beatsaver/${ref.mapId}/package`,query,headers:request.headers});assert.equal(packageReply.status,200);assert.deepEqual(JSON.parse(new TextDecoder().decode(packageReply.body)),original);
    assert.equal((await next.api.handle(request)).status,200);assert.equal(proofs,1);assert.deepEqual(puts,[current.packageBlobKey]);
    assert.equal(await next.pipeline.fetchDeliveredAudio(legacy),null,'even a stale BeatSaver row cannot expose retained final audio');
  }finally{await h.close();}
});

for(const failure of ['missing raw','wrong raw digest','proof denied'])test(`Phase2B ACTUAL legacy ready API refuses ${failure} without enqueue or regeneration`,async()=>{
  const h=await harness();try{
    const source=(await h.pipeline.generate(ref,ordinaryBase)).record;
    const bundle=JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage(source)));
    bundle.audioManifest.source.serverDelivered=true;bundle.audioManifest.edits={leadSeconds:0,gainDb:0};
    const key=`converted/${source.chartKey}.legacy.json.gz`,stored=await h.blobs.put(key,gzipSync(Buffer.from(JSON.stringify(bundle))));
    const legacy={...source,packageBlobKey:key,manifestBlobKey:key,packageSha256:stored.sha256,audioBlobKey:'transient-audio/legacy'};
    if(failure==='missing raw')legacy.rawChartsKey='raw/missing.zip';
    if(failure==='wrong raw digest'){
      const entries=unzipSync(await h.blobs.get(legacy.rawChartsKey)),manifest=JSON.parse(new TextDecoder().decode(entries['aerobeat-generation.json']));
      manifest.source.archiveSha256='d'.repeat(64);entries['aerobeat-generation.json']=new TextEncoder().encode(JSON.stringify(manifest));await h.blobs.put(legacy.rawChartsKey,zipSync(entries));
    }
    if(failure==='proof denied')h.deps.providers.beatsaver.resolveSource=async()=>{throw Object.assign(Error('source proof denied'),{code:'provider_payload'});};
    await h.catalog.putChart(legacy);
    h.deps.providers.beatsaver.audio=async()=>{throw Error('must not regenerate audio');};
    h.deps.compute.run=async()=>{throw Error('must not regenerate charts');};
    h.blobs.put=async()=>{throw Error('failed source recovery must not publish');};
    const next=upgradedDefault(h),reply=await next.api.handle(next.request());
    assert.equal(reply.status,422,JSON.stringify(reply));assert.equal(reply.body.code,failure==='missing raw'?'audio_unavailable':'provider_payload');
    assert.deepEqual(next.calls,{enqueue:0,launcher:0});assert.deepEqual([h.calls.analyze,h.calls.model],[1,1]);assert.deepEqual(await h.catalog.getChart(source.chartKey),legacy);
  }finally{await h.close();}
});

test('selected inline path still derives requested final profile after base generation',async()=>{
 const h=await harness();try{const result=await h.pipeline.generate(ref,{...base,musicalVariants:A});assert.deepEqual(result.record.selectedMusicalProfile,A);assert.deepEqual([h.calls.analyze,h.calls.model,h.calls.bake.length],[1,1,1]);assert.deepEqual(JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage(result.record))).selectedApiFixtureProfile,A);}finally{await h.close();}
});

import {createDynamoQueueStore} from '../../out-qa.mjs';
import {workerQueue,workerProcessOptions} from '../../aerobeat-vendor-aws/src/worker-options.js';
import {createWorkerLauncher,countEc2EligibleQueued} from '../../out-qa.mjs';
import {createDynamoLaunchLease} from '../../out-qa.mjs';
// Stateful fake table evaluating the adapter's real expressions. No AWS.
function matches(expr,i,row){
 const js=expr.replace(/attribute_not_exists\((#?\w+)\)/g,(_,k)=>`(row[${JSON.stringify(i.ExpressionAttributeNames?.[k]??k)}] === undefined)`)
  .replace(/#\w+(\.#\w+)*/g,m=>'row'+m.split('.').map(n=>'?.'+i.ExpressionAttributeNames[n]).join(''))
  .replace(/(?<![\w.:?])(priority|leaseId|leaseExpiresAt|enqueuedAt)(?= [<>=])/g,'row.$1')
  .replace(/#?\bstate IN \((.*?)\)/g,'never').replace(/(row\?\.state) IN \((.*?)\)/g,'[$2].includes($1)')
  .replace(/ = /g,' === ').replace(/ <> /g,' !== ').replace(/\bAND\b/g,'&&').replace(/\bOR\b/g,'||').replace(/:(\w+)/g,'v[":$1"]');
 return Function('row','v',`return ${js}`)(row,i.ExpressionAttributeValues);
}
function dynamoQueue(){
 const rows=new Map(),log=[];
 const doc={async send(c){const i=c.input,n=c.constructor.name.replace(/[0-9]+$/,"");log.push(n);
  if(n==='QueryCommand')return{Items:[...rows.values()].filter(r=>r.intermediateKey===i.ExpressionAttributeValues[':k']).map(r=>({id:r.id}))};
  if(n==='GetCommand'){const r=rows.get(i.Key.id);return{Item:r&&structuredClone(r)};}
  if(n==='PutCommand'){rows.set(i.Item.id,structuredClone(i.Item));return{};}
  if(n==='DeleteCommand'){rows.delete(i.Key.id);return{};}
  if(n==='ScanCommand')return{Items:[...rows.values()].filter(r=>!i.FilterExpression||matches(i.FilterExpression,i,r)).map(r=>structuredClone(r))};
  if(n==='UpdateCommand'){const row=rows.get(i.Key.id);
   if(!row||!matches(i.ConditionExpression,i,row))throw Object.assign(new Error('race'),{name:'ConditionalCheckFailedException'});
   const [set,add]=i.UpdateExpression.replace('SET ','').split(' ADD ');
   for(const part of set.split(', ')){const [k,v]=part.split(' = ');row[i.ExpressionAttributeNames?.[k]??k]=structuredClone(i.ExpressionAttributeValues[v]);}
   if(add){const [k,v]=add.split(' ');row[k]+=i.ExpressionAttributeValues[v];}
   return{Attributes:structuredClone(row)};}
  throw Error('unexpected '+n);}};
 return Object.assign(createDynamoQueueStore({table:'t',doc}),{log});
}
const spark=workerProcessOptions({WORKER_POOL:'spark'}),pub=workerProcessOptions({WORKER_POOL:'spark-public'}),ec2Pool=workerProcessOptions({WORKER_POOL:'ec2'});
test('PAIRED queued0: player join promotes, backfill pool loses it, EC2 pool takes it',async()=>{
 const h=await harness();try{const w=await backgroundBase(h),before=await h.queue.get(w.item.id);
  const r=await currentDefault(h).submit(ref,{}, {priority:1});assert.equal(r.jobId,w.item.id);assert.deepEqual(await h.queue.get(w.item.id),{...before,priority:1});
  assert.equal(await h.queue.claim(spark),null);assert.equal((await workerQueue(h.queue,'ec2',30000).claim({...ec2Pool,now:Date.now()+60000})).id,w.item.id);
 }finally{await h.close();}});
test('PAIRED leased0: join keeps the lease; owner heartbeats and completes; no re-enqueue',async()=>{
 const h=await harness();try{const w=await backgroundBase(h),lease=await h.queue.claim(spark);h.queue.log.length=0;
  const r=await currentDefault(h).submit(ref,{}, {priority:1});assert.equal(r.state,'leased');assert.deepEqual(await h.queue.get(lease.id),{...lease,priority:1});assert.ok(!h.queue.log.includes('PutCommand'));
  for(const o of [ec2Pool,pub])assert.equal(await h.queue.claim({...o,now:lease.leaseExpiresAt-1}),null);
  assert.ok(await h.queue.heartbeat(lease.id,60000));await h.queue.complete(lease.id,lease.leaseId);
  const row=await h.queue.get(w.item.id);assert.equal(row.state,'done');assert.equal(row.attempts,1);assert.equal((await h.queue.list()).length,1);
 }finally{await h.close();}});
test('PAIRED expired0: launcher ignores it unpromoted, wakes EC2 only after promotion and expiry; old owner fenced',async()=>{
 const h=await harness();try{await backgroundBase(h);const lease=await h.queue.claim({...spark,leaseMs:60000}),exp=lease.leaseExpiresAt;
  let launchRow,runs=0;const no=()=>Object.assign(new Error('x'),{name:'ConditionalCheckFailedException'});
  const doc={async send(c){const v=c.input.ExpressionAttributeValues;if(c.constructor.name.replace(/[0-9]+$/,"")==='PutCommand'){if(launchRow&&launchRow.expiresAt>v[':now'])throw no();launchRow=c.input.Item;}else{if(launchRow?.owner!==v[':owner'])throw no();launchRow=undefined;}return{};}};
  const ec2={async send(c){const n=c.constructor.name.replace(/[0-9]+$/,"");if(n==='DescribeInstancesCommand')return{Reservations:[]};if(n==='DescribeSubnetsCommand')return{Subnets:[{SubnetId:'s'}]};runs++;return{Instances:[{InstanceId:'i'}]};}};
  const recheck=now=>createWorkerLauncher({launchTemplate:'t',launchLease:createDynamoLaunchLease({table:'m',doc}),ec2,log(){},now:()=>now,countQueued:async()=>countEc2EligibleQueued(await h.queue.list(),{now,waitMs:30000})}).ensureWorker();
  await recheck(exp+1);assert.equal(runs,0,'priority 0 never wakes EC2: the gap');
  await currentDefault(h).submit(ref,{}, {priority:1});
  await recheck(exp-1);assert.equal(runs,0,'live lease');await recheck(exp);assert.equal(runs,1);
  assert.equal(await h.queue.claim({...spark,now:exp}),null);
  const won=await workerQueue(h.queue,'ec2',30000).claim({...ec2Pool,now:exp});assert.equal(won.id,lease.id);assert.equal(won.attempts,2);
  await assert.rejects(h.queue.complete(lease.id,lease.leaseId),{code:'stale_lease'});await h.queue.complete(won.id,won.leaseId);assert.equal((await h.queue.get(won.id)).state,'done');
 }finally{await h.close();}});
