import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp, rm, mkdir, rename} from 'node:fs/promises';
import {exclusiveUpload,uploadShard} from './cpu-upload-worker.mjs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {stageFamily, uploadReady} from './cpu-split.mjs';
const hash = data => createHash('sha256').update(data).digest('hex');

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(),'cpu-split-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const pin = {provider:'beatsaver',mapId:'ac1',sourceVersionHash:'a'.repeat(40),chartKey:hash('base'),packageSha256:hash('bytes'),checkOnly:false};
  const base = {...pin,inputDigest:hash('zip'),bsgenVersion:'1',converterVersion:'2',recipe:{musicalAnalysisVersion:'1.0.0'},packageBlobKey:'base',difficulties:['Easy','Normal','Hard','Expert','ExpertPlus']};
  const rows = new Map([[pin.chartKey,base]]), remote = new Map([['base',Buffer.from('bytes')]]);
  const puts = [];
  const stores = {sourceDetail:async id=>({id,versions:[{state:'Published',hash:pin.sourceVersionHash}]}),
    catalog:{getChart:key=>rows.get(key)},takedowns:{get:()=>false},blobs:{
    get:key=>remote.get(key)??null,
    async put(key,body,...args){assert(!remote.has(key));puts.push(key);remote.set(key,body);if(key.startsWith('playlist-'))assert(args[0].ifAbsent);},
  }};
  async function prepare({stores:{catalog,blobs}}) {
    const selected=[],covers=[];
    for(const mode of ['boxing','mixed','flow']) for(const lane of ['360','90','off']) for(const knees of [false,true]) {
      const profile={profile:'selected-v1',mode,lane,knees};
      const body=Buffer.from(JSON.stringify(profile)),chartKey=hash('chart'+body),packageSha256=hash(body);
      const packageBlobKey=`converted/${chartKey}/${packageSha256}.json.gz`;
      await catalog.getChart(chartKey);
      const row={...base,chartKey,packageSha256,packageBlobKey,selectedMusicalProfile:profile,recipe:{...base.recipe,musicalVariants:profile},baseChartKey:pin.chartKey,basePackageSha256:pin.packageSha256,variantHeuristicVersion:'1.2.11'};
      assert.equal((await blobs.put(packageBlobKey,body)).sha256,packageSha256);
      assert.deepEqual(await blobs.get(packageBlobKey),body);
      await catalog.putChart(row);selected.push(row);
    }
    for(const suffix of ['256.png','128.ktx2','256.ktx2','512.ktx2']) {
      const key=`playlist-covers/${pin.mapId}-${pin.sourceVersionHash}.${suffix}`;
      const body=Buffer.alloc(128,1),width=parseInt(suffix),contentType=suffix.endsWith('png')?'image/png':'image/ktx2';
      await blobs.put(key,body,{ifAbsent:true,contentType});
      covers.push({key,width,height:width,contentType,bytes:body.length,sha256:hash(body)});
    }
    return {record:base,selected,covers,repaired:18};
  }
  const staged=await stageFamily(prepare,{pin,repair:true,stores},root,{maxBytes:1000000,maxSongs:1});
  assert.equal(staged.status,'staged');assert.equal(puts.length,0);assert.equal(rows.size,1);
  return {dir:staged.dir,pin,rows,remote,stores,puts};
}

test('D alone owns upload across phases, releasing the lock on failure',async t=>{
  const root=await mkdtemp(join(tmpdir(),'upload-lock-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const ip='100.106.162.35', lock=join(root,'owner');
  await assert.rejects(exclusiveUpload('100.100.104.55',lock,assert.fail),/Only Spark D/);
  await assert.rejects(exclusiveUpload(ip,lock,async()=>{
    await assert.rejects(exclusiveUpload(ip,lock,assert.fail),e=>e.status===1);
    throw Error('interrupted');
  }),/interrupted/);
  assert.equal(await exclusiveUpload(ip,lock,()=>42),42);
});

test('D consumes A inbox only for assigned pin; stops before next song',async t=>{
  const {dir,stores,rows,pin,puts}=await fixture(t);
  const cwd=process.cwd();
  const root=await mkdtemp(join(tmpdir(),'upload-inbox-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(root,'inbox'),{recursive:true});
  await rename(dir,join(root,'inbox/ac1.ready'));
  const events=[], first={spark:'a',mapId:pin.mapId,pin,tier:'popular'};
  const args={rows:[first,{...first,mapId:'b',pin:{...pin,mapId:'b'}}],tier:'popular',stores,
    begin:p=>assert.equal(p.mapId,pin.mapId),log:e=>events.push(e),stopped:()=>events.length>0,
    publishFamily:async({records})=>{for(const r of records) rows.set(r.chartKey,r);}};
  process.chdir(root);
  try {
    await assert.rejects(uploadShard({...args,rows:[{...first,pin:{...pin,packageSha256:hash('other')}}]}),/reconciliation/);
    assert.equal(puts.length,0);assert.equal(events.pop().status,'stop');
    await uploadShard(args);
    assert.deepEqual(events,[{mapId:pin.mapId,status:'switched'}]);
  } finally {process.chdir(cwd);}
});

for (const fail of [false,true]) test(`scheduled D drains up to four objects before ${fail?'deferral':'publication'}`,async t=>{
  const {dir,stores,rows,pin,puts}=await fixture(t);
  const get=stores.blobs.get;
  let active=0, peak=0, calls=0, published=0;
  stores.blobs.get=async key=>{
    const first=++calls===1;
    peak=Math.max(peak,++active);
    try {
      if (fail && first) return Buffer.from('corrupt');
      await new Promise(resolve=>setImmediate(resolve));
      return get(key);
    } finally {active--;}
  };
  const run=uploadReady(dir,stores,async ({records})=>{
    assert.equal(active,0);assert.equal(puts.length,22);published++;
    for(const r of records) rows.set(r.chartKey,r);
  },pin,()=>{});
  if(fail) await assert.rejects(run,{code:'OBJECT_UNRESOLVED'});
  else assert.equal((await run).status,'switched');
  assert.equal(active,0);assert.equal(published,fail?0:1);
  assert.equal(puts.length,fail?3:22);assert.equal(peak,fail?3:4);
});

test('all writes stay local until serial upload, then a single conditional family switch',async t=>{
  const {dir,stores,rows,remote,pin}=await fixture(t);
  const result=await uploadReady(dir,stores,async ({records,previous,basePin})=>{
    assert.deepEqual(basePin,{...pin,packageBlobKey:'base'});assert.equal(remote.size,23);assert.equal(rows.size,1);
    assert.deepEqual(previous,Array(18).fill(null));for(const r of records)rows.set(r.chartKey,r);
  });
  assert.equal(result.status,'switched');assert.equal(rows.size,19);
});
for(const fault of ['source','takedown','readback','condition']) test(`old family stays live on ${fault} failure`,async t=>{
  const {dir,stores,rows,pin,remote}=await fixture(t);
  if(fault==='source')stores.catalog.getChart=key=>remote.size>1?{...rows.get(key),sourceVersionHash:'b'.repeat(40)}:rows.get(key);
  if(fault==='takedown')stores.takedowns.get=()=>remote.size>1;
  if(fault==='readback')stores.blobs.get=key=>remote.has(key)?Buffer.from('wrong'):null;
  let calls=0;
  await assert.rejects(uploadReady(dir,stores,async()=>{calls++;throw Error('condition');}),{source:/Stale base/,takedown:/Taken down/,readback:/readback mismatch/,condition:/condition/}[fault]);
  assert.equal(calls,Number(fault==='condition'));assert.deepEqual([...rows.keys()],[pin.chartKey]);
});

test('same SHA cannot authorize a relocated, missing or corrupt base',async t=>{
  const {dir,stores,pin,rows,remote,puts}=await fixture(t);
  const base=rows.get(pin.chartKey);
  rows.set(pin.chartKey,{...base,packageBlobKey:'other'});
  await assert.rejects(uploadReady(dir,stores,assert.fail),/Base pointer changed/);
  assert.equal(puts.length,0);
  rows.set(pin.chartKey,base);
  remote.delete('base');
  await assert.rejects(uploadReady(dir,stores,assert.fail),/Base object readback mismatch/);
  remote.set('base',Buffer.from('wrong'));
  await assert.rejects(uploadReady(dir,stores,assert.fail),/Base object readback mismatch/);
  assert.equal(rows.size,1);
});

test('unchanged catalog cannot authorize a changed or withdrawn provider version',async t=>{
  const {dir,stores,pin,rows}=await fixture(t);
  for (const version of [{state:'Published',hash:'b'.repeat(40)},{state:'Unpublished',hash:pin.sourceVersionHash}]) {
    stores.sourceDetail=async id=>({id,versions:[version]});
    await assert.rejects(uploadReady(dir,stores,assert.fail),/changed or withdrawn/);
    assert.equal(rows.size,1);
  }
});

test('matching object paths alone cannot confirm the requested heuristic',async t=>{
  const {dir,stores,rows}=await fixture(t);
  await assert.rejects(uploadReady(dir,stores,async({records})=>{
    for(const r of records) rows.set(r.chartKey,{...r,variantHeuristicVersion:'1.2.8'});
  }),/inactive_pointer/);
});

test('lost PUT response stops immediately; next reconciliation verifies rather than rewrites',async t=>{
  const {dir,stores,puts,rows}=await fixture(t);
  const put=stores.blobs.put;
  stores.blobs.put=async (...args)=>{await put(...args);throw Error('lost');};
  await assert.rejects(uploadReady(dir,stores,assert.fail),/lost/);assert.equal(puts.length,1);
  stores.blobs.put=put;
  await uploadReady(dir,stores,async ({records})=>{for(const row of records)rows.set(row.chartKey,row);});
  assert.equal(puts.length,22);assert.equal(new Set(puts).size,22);
});

test('opt-in score step logs its outcome and never changes a CPU switch',async t=>{
  const {dir,stores,rows,pin}=await fixture(t);
  const events=[],keys=[];
  stores.scorePut=async key=>{keys.push(key);};
  const result=await uploadReady(dir,stores,async({records})=>{for(const r of records)rows.set(r.chartKey,r);},pin,e=>events.push(e));
  assert.deepEqual(result,{status:'switched',mapId:pin.mapId});
  // The fixture base is not a gzipped bundle: scoring fails after the switch.
  assert.deepEqual(keys,[]);
  assert.deepEqual(events.map(e=>[e.status,e.key]),[['score-failure',`song-scores/v1/${pin.packageSha256}.json.gz`]]);
});
