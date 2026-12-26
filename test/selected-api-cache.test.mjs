// Source API/cache regression: real handler/pipeline/converter/storage with existing
// synthetic archive/audio and counted compute. Injected annotation callback tests
// the disjoint baker seam, NOT positive choreography or installed acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {normalizeSelectedMusicalProfile} from '../src/domain/selected-musical-profile.js';
import {normalizeRecipe,generatorFingerprint,recipeConverterFingerprint} from '../src/domain/identity.js';
import {createPipeline} from '../src/pipeline/generate.js';
import {createApi} from '../src/api/handler.js';
import {createLocalBlobStore} from '../src/local/blob-store.js';
import {createLocalCatalogStore} from '../src/local/catalog-store.js';
import {createLocalQueueStore} from '../src/local/queue-store.js';
import {createLocalSettingsStore,createLocalPickStore} from '../src/local/settings-picks.js';
import {createPermissiveGate} from '../src/pipeline/gate.js';
import {zipSync} from 'fflate';

// Keep the converter fixture self-contained: the model output ZIP is not tracked.
async function writeFakePackage(dir, name) {
  const path = join(dir, `${name}.zip`);
  const json = data => Buffer.from(JSON.stringify(data));
  await writeFile(path, zipSync({
    'song.ogg': Buffer.from('OggS synthetic source'),
    'Info.dat': json({
      _version: '2.1.0', _songName: 'Fixture', _songFilename: 'song.ogg', _beatsPerMinute: 120,
      _difficultyBeatmapSets: [{ _beatmapCharacteristicName: 'Standard', _difficultyBeatmaps: [
        { _difficulty: 'Easy', _beatmapFilename: 'Easy.dat', _noteJumpMovementSpeed: 14, _noteJumpStartBeatOffset: 0.5 },
      ] }],
    }),
    'Easy.dat': json({ version: '3.2.0', colorNotes: [{ b: 8, x: 1, y: 1, c: 0, d: 1 }], bombNotes: [], obstacles: [] }),
  }));
  return path;
}
const A={profile:'selected-v1',mode:'flow',lane:'90',knees:true},B={profile:'selected-v1',mode:'boxing',lane:'360',knees:false};
const base={bsgenVersion:'1.5.3',weightsHash:'a'.repeat(64),stars:[3]},ref={provider:'beatsaver',mapId:'a014'};
const point=s=>({sourceSeconds:s,chartSeconds:s,beat:null});
const analysis=()=>({schema:'bsgen.musical-analysis',schemaVersion:1,algorithmVersion:'1.0.0',timing:{audioLeadInSeconds:0,beatCount:0},sections:[],drops:[],energy:{bins:[{start:point(0),end:point(8),rmsRelative:.5}]}});
const sha=b=>createHash('sha256').update(b).digest('hex');
async function harness(){
 const root=await mkdtemp(join(tmpdir(),'selected-api-')),audio=join(root,'original.wav'),pcm=Buffer.alloc(44+200*8000*2);pcm.write('RIFF');pcm.writeUInt32LE(pcm.length-8,4);pcm.write('WAVEfmt ',8);pcm.writeUInt32LE(16,16);pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);pcm.writeUInt32LE(8000,24);pcm.writeUInt32LE(16000,28);pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);pcm.write('data',36);pcm.writeUInt32LE(pcm.length-44,40);await writeFile(audio,pcm);
 const calls={analyze:0,model:0,bake:[],charged:0},blobs=createLocalBlobStore({root:join(root,'b')}),catalog=createLocalCatalogStore({root:join(root,'c')}),queue=createLocalQueueStore({root:join(root,'q')});
 const deps={blobs,catalog,queue,providers:{beatsaver:{async resolveSource(_ref, proof) {
   assert.equal(proof.archiveSha256, 'b'.repeat(64));
   return { sourceVersionHash: 'f'.repeat(40), sourceDownloadUrl: 'https://fixture.invalid/source.zip',
     sourceVersionVerifiedAt: '2026-01-01T00:00:00Z', entry: 'song.ogg' };
 },async resolve(r){return{ref:r,archiveDigest:'b'.repeat(64),sourceVersionHash:'f'.repeat(40),title:'Fixture'};},async audio(){return{kind:'audio',path:audio,sha256:'b'.repeat(64),async dispose(){}};}}},compute:{async analyzeAudio(){calls.analyze++;return analysis();},async run(r){calls.model++;return{packagePath:await writeFakePackage(r.outDir,'selected-source'),log:'',elapsedMs:1,bsgenVersion:'1.5.3'};}},gate:createPermissiveGate(),workDir:join(root,'w'),converter:{converterVersion:'selected-fixture-v1',profileHash:'p'},async annotateMusicalVariants(bundle,selection){if(selection){assert.deepEqual(selection,normalizeSelectedMusicalProfile(selection));calls.bake.push(structuredClone(selection));bundle.selectedApiFixtureProfile=structuredClone(selection);}}};
 // The synthetic WAV fixture stands in for a song with covers already cached.
 const has = blobs.has;
 blobs.has = async key => key.startsWith('playlist-covers/') || has(key);
 const pipeline=createPipeline(deps),settings=createLocalSettingsStore({root:join(root,'s')}),picks=createLocalPickStore({root:join(root,'s')});await settings.set({'tiers.paid.dailyNewSongs':10});
 const options={pipeline,options:{inline:false},usage:{async read(){return{coldToday:0,youtubeThisHour:0};},async charge(){calls.charged++;}},resolveIdentity:async t=>t==='paid'?{subject:'fixture-athlete',tier:'paid',verified:true}:null};const api=createApi(options),pickApi=createApi({...options,settings,picks});
 const request=(selection,path='/v1/requests')=>({method:'POST',path,headers:{authorization:'Bearer paid'},body:{...ref,recipe:{...base,musicalVariants:selection}}});
 const query=selection=>({bsgenVersion:base.bsgenVersion,weightsHash:base.weightsHash,stars:'3',musicalVariants:JSON.stringify(selection)});
 return{root,deps,pipeline,api,pickApi,request,query,calls,blobs,catalog,queue,picks,close:()=>rm(root,{recursive:true,force:true})};
}
test('selected completion and poll responses preserve explicit availability and omit unknown flags', async t => {
  const h = await harness();
  t.after(h.close);
  for (const value of [true, false, undefined]) {
    const record = { selectedMusicalProfile: A, kneeStrikesAvailable: value, modeSwitchesAvailable: value };
    h.pipeline.submit = h.pipeline.jobStatus = async () => ({ state: 'done', record });
    for (const request of [h.request(A), { method: 'GET', path: '/v1/requests/fixture', query: h.query(A) }]) {
      const reply = await h.api.handle({ headers: { authorization: 'Bearer paid' }, ...request });
      assert.equal(reply.status, 200);
      for (const key of ['kneeStrikesAvailable', 'modeSwitchesAvailable']) {
        assert.equal(Object.hasOwn(reply.body, key), value !== undefined);
        assert.equal(reply.body[key], value);
      }
    }
  }
});

test('BeatSaver bases index measured audio plus lead once; reconversion replaces stale timing', async t => {
  const h = await harness();
  t.after(h.close);
  const run = h.deps.compute.run;
  h.deps.compute.run = async request => ({
    ...await run(request), log: 'song: starts at 0.25 s; 1.75 s of silence put before it',
  });
  const recipe = { ...base, musicalAnalysisVersion: '1.0.0' };
  const { record } = await h.pipeline.generate(ref, recipe);
  const row = await h.catalog.getChart(record.chartKey);
  assert.equal(row.radioDurationSeconds, 201.75);
  const metadata = await h.api.handle({ method: 'GET', path: `/v1/maps/beatsaver/${ref.mapId}`,
    headers: { authorization: 'Bearer paid' }, query: { ...recipe, stars: '3' } });
  assert.equal(metadata.status, 200, JSON.stringify(metadata.body));
  assert.equal(metadata.body.chartKey, record.chartKey);
  assert.equal(Object.hasOwn(metadata.body, 'radioDurationSeconds'), false);
  const bundle = JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage(record)));
  assert.equal(Object.hasOwn(bundle, 'radioDurationSeconds'), false);
  const selected = await h.pipeline.generate(ref, { ...recipe, musicalVariants: A });
  assert.equal(Object.hasOwn(await h.catalog.getChart(selected.record.chartKey), 'radioDurationSeconds'), false);
  await h.catalog.deleteChart(selected.record.chartKey);
  await h.catalog.putChart({ ...row, radioDurationSeconds: 999 });
  const replay = createPipeline({ ...h.deps, converter: { ...h.deps.converter, converterVersion: 'fixture-v2' } });
  const result = await replay.generate(ref, recipe);
  assert.equal(result.reconverted, true);
  assert.equal((await h.catalog.getChart(result.record.chartKey)).radioDurationSeconds, 201.75);
});

test('a base published without valid audio timing stores explicit null', async t => {
  const h = await harness();
  t.after(h.close);
  const pipeline = createPipeline({ ...h.deps, async annotateMusicalVariants(bundle) {
    delete bundle.audioManifest.edits.leadSeconds;
  } });
  const { record } = await pipeline.generate(ref, base);
  assert.equal((await h.catalog.getChart(record.chartKey)).radioDurationSeconds, null);
});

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
  const [pa,pb]=await Promise.all([poll(A),poll(B)]);for(const [reply,sel,initial]of[[pa,A,a],[pb,B,b]]){assert.equal(reply.status,200);assert.equal(reply.body.state,'done');assert.deepEqual(reply.body.selectedMusicalProfile,sel);assert.equal(reply.body.chartKey,initial.body.chartKey);assert.equal(reply.body.laneChangesAvailable,false);assert.equal(reply.body.message,sel.knees ? 'Song is too short for knee strikes, lane changes' : 'Song is too short for lane changes');}assert.notEqual(pa.body.packageSha256,pb.body.packageSha256);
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
  assert.equal(pa.status,200);assert.equal(pa.body.state,'done');assert.equal(pa.body.laneChangesAvailable,false);assert.equal(pa.body.message,'Song is too short for knee strikes, lane changes');assert.deepEqual(pa.body.selectedMusicalProfile,A);
  assert.equal(pb.status,200);assert.equal(pb.body.state,'done');assert.deepEqual(pb.body.selectedMusicalProfile,kneeOnly);assert.equal(Object.hasOwn(pb.body,'laneChangesAvailable'),false);assert.notEqual(pa.body.chartKey,pb.body.chartKey);assert.notEqual(pa.body.packageSha256,pb.body.packageSha256);
  assert.equal((await h.queue.get(a.body.jobId)).state,'done','negative availability never fails shared base');
  for(const sel of[A,kneeOnly,A]){const response=await h.api.handle(h.request(sel));assert.equal(response.status,200);assert.deepEqual(response.body.selectedMusicalProfile,sel);}
  assert.deepEqual([h.calls.analyze,h.calls.model],[1,1]);assert.equal(h.calls.bake.length,2);
 }finally{await h.close();}
});
test('selected inline path still derives requested final profile after base generation',async()=>{
 const h=await harness();try{const result=await h.pipeline.generate(ref,{...base,musicalVariants:A});assert.deepEqual(result.record.selectedMusicalProfile,A);assert.deepEqual([h.calls.analyze,h.calls.model,h.calls.bake.length],[1,1,1]);assert.deepEqual(JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage(result.record))).selectedApiFixtureProfile,A);}finally{await h.close();}
});
