import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {stageNewFamily} from './gpu-stage.mjs';
import {readReady,writeReady} from './cpu-spool.mjs';
import {verifyObject} from './cpu-split.mjs';
import {activeId,keyedClaim} from './keyed-claim.mjs';

// Frozen popular rows name a map, not a lease. Resolve only that map and
// require a unique untouched job before allowing the local compute step.
export async function stageActive(input,root,limits) {
  const {row,recipe,provider,takedowns,catalog,query,converter,closed} = input;
  assert.equal(row.status,'active');
  const {bsIntermediateKey,chartKey,converterFingerprint} = await import('../service/src/domain/identity.js');
  const ref = {provider:'beatsaver',mapId:row.mapId};
  assert(!closed() && await takedowns.get(ref.provider,ref.mapId) === null);
  const meta = await provider.resolve(ref);
  assert.deepEqual(meta.ref,ref);
  assert(/^[a-f0-9]{40}$/.test(meta.sourceVersionHash));
  if (row.sourceVersionHash) assert.equal(meta.sourceVersionHash,row.sourceVersionHash);
  const intermediateKey = bsIntermediateKey(recipe,ref,meta.archiveDigest);
  const pin = {...row,inputDigest:meta.archiveDigest,sourceVersionHash:meta.sourceVersionHash,intermediateKey};
  assert.equal(await catalog.getChart(chartKey(intermediateKey,converterFingerprint(converter))),null);
  const id = await activeId(pin,recipe,query);
  assert(id && !closed(),'No unique queued job or intake closed');
  return stageEligible({...input,row:{...pin,status:'eligible',id},
    provider:{resolve:async()=>meta,audio:(...args)=>provider.audio(...args)}},root,limits);
}
import {readActiveFamily} from './verify-serving.mjs';

// Eligible backfill only. Claim the real job at publication, not while staging:
// a 15-minute lease cannot cover the half-hour upload interval.
export async function stageEligible({row,recipe,options,provider,deps,createPipeline,takedowns},root,limits) {
  assert.equal(row.status,'eligible');
  assert(row.id && row.inputDigest && row.intermediateKey && row.sourceVersionHash);
  assert.equal(await takedowns.get('beatsaver',row.mapId),null);
  const meta = await provider.resolve({provider:'beatsaver',mapId:row.mapId});
  assert.equal(meta.archiveDigest,row.inputDigest);
  assert.equal(meta.sourceVersionHash,row.sourceVersionHash);
  const objects = new Map();
  const blobs = {
    async get(key) { return objects.get(key)?.body ?? null; },
    async has(key) { return objects.has(key); },
    async put(key,bytes,...args) {
      assert(!objects.has(key) && objects.size < 24);
      const body = Buffer.from(bytes), sha256 = createHash('sha256').update(body).digest('hex');
      objects.set(key,{key,body,sha256,args});
      return {sha256};
    },
  };
  let family, failure, claimed = false;
  let captured;
  const checkpoint = limits.captureBase && (async ([base])=>{
    assert(!root && !captured);
    for (const key of ['mapId','inputDigest','intermediateKey','sourceVersionHash']) assert.equal(base[key],row[key]);
    const object = objects.get(base.packageBlobKey);
    assert.equal(object.sha256,base.packageSha256);
    captured = {base,body:object.body};
    throw Error('diagnostic base captured');
  });
  const stage = stageNewFamily({async getChart(){return null;}}, async value=>{family=value;},checkpoint);
  const queue = {
    async claim(filters) {
      assert.deepEqual(filters,{provider:'beatsaver',purpose:'backfill',minPriority:0,maxPriority:0,leaseMs:900000});
      assert(!claimed); claimed=true;
      return {...row,provider:'beatsaver',leaseId:'local',payload:{recipe,purpose:'backfill'}};
    },
    async heartbeat(){},
    async fail(id,lease,message){
      // processNext catches this rejection and returns only the service code.
      failure = String(message).replace(/https?:\/\/\S+/gi,'[url]').replace(/[\r\n]+/g,' ').slice(0,400);
      throw Error(message);
    },
    async complete(id,lease) {
      assert(claimed && id===row.id && lease==='local');
      await stage.commit();
    },
  };
  // The paired service asks for covers after variants. Bake them on the verified
  // archive before returning audio to compute, then reuse that exact result.
  const {ensureSongCovers} = await import('../service/src/pipeline/song-covers.js');
  let covers;
  async function audio(...args) {
    const handle = await provider.audio(...args);
    try {
      const archive = await readFile(handle.path);
      assert.equal(createHash('sha256').update(archive).digest('hex'),row.inputDigest);
      covers = await ensureSongCovers(blobs,row.mapId,row.sourceVersionHash,archive);
      assert.equal(covers.length,4);
      return handle;
    } catch (error) {
      await handle.dispose();
      throw error;
    }
  }
  const pipeline = createPipeline({...deps,queue,blobs,catalog:stage.catalog,
    ensureSongCovers:async()=>covers,
    takedowns:{get:(...args)=>takedowns.get(...args)},
    providers:{beatsaver:{resolve:async()=>meta,audio}}});
  const out = await pipeline.processNext(options);
  if (captured) {
    assert(out?.ok === false && failure === 'diagnostic base captured' && !family);
    return limits.captureBase(captured);
  }
  if (out?.ok === false) throw Error(`Stage ${row.mapId}: ${out.code ?? 'generation_failed'}: ${failure || 'no failure detail'}`);
  assert(out?.ok && out.jobId===row.id && family);
  const staged = {...family,pin:row,covers:out.covers,objects:[...objects.values()],baseBlobKey:family.records[0].packageBlobKey};
  await validate(staged,row);
  const dir = await writeReady(root,staged,limits);
  return {status:'staged',mapId:row.mapId,dir};
}

async function validate(family,row,expectedPrevious=Array(19).fill(null)) {
  assert.deepEqual(family.pin,row);
  assert.deepEqual(family.previous,expectedPrevious);
  const [base,...selected] = family.records;
  const out = {record:base,selected,covers:family.covers};
  const objects = new Map(family.objects.map(o=>[o.key,o]));
  assert.equal(family.objects.length,24);
  assert.equal(family.baseBlobKey,base.packageBlobKey);
  for (const key of ['mapId','inputDigest','intermediateKey','sourceVersionHash']) assert.equal(base[key],row[key]);
  await readActiveFamily(out,{getChart:key=>family.records.find(r=>r.chartKey===key)},null);
  assert(out.covers.some(c=>c.key===`playlist-covers/${row.mapId}-${row.sourceVersionHash}.256.png`));
  const expected = new Set([`raw/${row.intermediateKey}.zip`]);
  assert.equal(base.rawChartsKey,`raw/${row.intermediateKey}.zip`);
  for (const record of [base,...selected]) {
    assert.equal(objects.get(record.packageBlobKey)?.sha256,record.packageSha256);
    expected.add(record.packageBlobKey);
  }
  assert.equal(out.covers.length,4);
  for (const cover of out.covers) {
    assert.equal(objects.get(cover.key)?.sha256,cover.sha256);
    expected.add(cover.key);
  }
  assert.equal(expected.size,24);
  assert.deepEqual(new Set(objects.keys()),expected);
  return out;
}

// Already served songs have no pending job. The independently archived family
// supplies the old pointers; never derive the expected state from live reads.
export async function inspectReplacement(dir,archive) {
  const family = await readReady(dir);
  const {pin:row,records:old} = archive;
  const {records,previous,objects} = family;
  assert.equal(old.length,19);
  const byKey = new Map(old.map(r=>[r.chartKey,r]));
  assert.equal(byKey.size,19);
  const out = await validate(family,row,records.map(r=>byKey.get(r.chartKey)));
  const prior = {record:previous[0],selected:previous.slice(1),covers:archive.covers};
  assert.deepEqual(family.covers,archive.covers);
  assert.notEqual(out.record.packageSha256,prior.record.packageSha256);
  for (const [i,r] of records.entries()) {
    assert.equal(r.packageBlobKey,`converted/${r.chartKey}/${r.packageSha256}.json.gz`);
    for (const field of ['sourceVersionHash','inputDigest','mapId','converterVersion','recipe']) {
      assert.deepEqual(r[field],previous[i][field]);
    }
  }
  const packages = new Set(records.map(r=>r.packageBlobKey));
  for (const {key,sha256} of objects) {
    if (!packages.has(key)) assert(archive.objects.some(o=>o.key===key && o.sha256===sha256));
  }
  return {family,out,prior,packages};
}

export async function publishReplacement(dir,{archive,catalog,takedowns,sourceDetail,blobs,publishFamily,checkWindow,log}) {
  const {family,out,prior,packages} = await inspectReplacement(dir,archive);
  const {pin:row,records,previous,objects} = family;
  async function current() {
    checkWindow();
    assert.equal(await takedowns.get('beatsaver',row.mapId),null);
    const detail = await sourceDetail(row.mapId), version = detail?.versions?.[0];
    assert(detail?.id?.toLowerCase()===row.mapId && version?.state==='Published' &&
      version.hash?.toLowerCase()===row.sourceVersionHash,'Source changed or withdrawn');
  }
  await current();
  await readActiveFamily(prior,catalog,blobs);
  // Raw charts and covers are unchanged and read-only, even if missing.
  for (const object of objects) {
    checkWindow();
    const {key,sha256:digest} = object;
    await verifyObject(blobs,{key,digest,object:packages.has(key) ? object : undefined,mapId:row.mapId},log);
  }
  await current();
  checkWindow();
  await publishFamily({records,previous});
  await readActiveFamily(out,catalog,blobs);
  return {status:'switched',mapId:row.mapId};
}

// Not connected to the CPU uploader. After a claim, any exception requires
// reconciliation; never fail, reclaim or resubmit an uncertain transaction here.
export async function publishEligible(dir,{row,recipe,update,start,cutoff,now=Date.now,
  catalog,takedowns,sourceDetail,blobs,publishFamily,queue,log,scheduledPng,scorePut}) {
  const family = await readReady(dir);
  const out = await validate(family,row);
  const {records,previous,objects} = family;
  async function checkSource() {
    assert.equal(await takedowns.get('beatsaver',row.mapId),null);
    const detail = await sourceDetail(row.mapId), current = detail?.versions?.[0];
    assert(detail?.id?.toLowerCase()===row.mapId && current?.state==='Published' &&
      current.hash?.toLowerCase()===row.sourceVersionHash,'Source changed or withdrawn');
  }
  await checkSource();
  for (const record of records) assert.equal(await catalog.getChart(record.chartKey),null);
  const claim = keyedClaim({row,recipe,update,start,cutoff,now});
  const job = await claim({provider:'beatsaver',purpose:'backfill',minPriority:0,maxPriority:0,leaseMs:900000});
  if (!job) return {status:'unclaimed',mapId:row.mapId};
  const checkLease = () => assert(now()<Math.min(cutoff,job.leaseExpiresAt),'Publication window expired');
  for (const object of objects) {
    checkLease();
    if (scheduledPng && object.key === `playlist-covers/${row.mapId}-${row.sourceVersionHash}.256.png`) {
      await scheduledPng(object,checkLease);
    } else {
      await verifyObject(blobs,{key:object.key,digest:object.sha256,object,mapId:row.mapId},log);
    }
  }
  await checkSource();
  checkLease();
  await publishFamily({records,previous});
  await readActiveFamily(out,catalog,blobs);
  checkLease();
  await queue.complete(job.id,job.leaseId);
  // Opt-in (SCORE_PUT=GO), after the lease work. Logs its own outcome and never throws.
  if (scorePut) await scoreStep({blobs,put:scorePut,baseKey:out.record.packageBlobKey,
    baseSha:out.record.packageSha256,mapId:row.mapId,log});
  return {status:'switched',mapId:row.mapId};
}

// Lazy and guarded: a missing publish-scores.mjs can never fail a publish (review A4).
async function scoreStep(args) {
  try { await (await import('./publish-scores.mjs')).putBaseScores(args); }
  catch (error) { try { args.log?.({mapId:args.mapId, status:'score-failure', reason:String(error?.message ?? error).slice(0,200)}); } catch {} }
}
