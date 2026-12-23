import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {stageNewFamily} from './gpu-stage.mjs';
import {writeReady} from './cpu-spool.mjs';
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
  let family, claimed = false;
  const stage = stageNewFamily({async getChart(){return null;}}, async value=>{family=value;});
  const queue = {
    async claim(filters) {
      assert.deepEqual(filters,{provider:'beatsaver',purpose:'backfill',minPriority:0,maxPriority:0,leaseMs:900000});
      assert(!claimed); claimed=true;
      return {...row,provider:'beatsaver',leaseId:'local',payload:{recipe,purpose:'backfill'}};
    },
    async heartbeat(){},
    async fail(id,lease,message){throw Error(message);},
    async complete(id,lease) {
      assert(claimed && id===row.id && lease==='local');
      await stage.commit();
    },
  };
  const pipeline = createPipeline({...deps,queue,blobs,catalog:stage.catalog,
    takedowns:{get:(...args)=>takedowns.get(...args)},
    providers:{beatsaver:{resolve:async()=>meta,audio:(...args)=>provider.audio(...args)}}});
  const out = await pipeline.processNext(options);
  assert(out?.ok && out.jobId===row.id && family);
  const [base,...selected] = family.records;
  for (const key of ['mapId','inputDigest','intermediateKey','sourceVersionHash']) assert.equal(base[key],row[key]);
  await readActiveFamily(out,{getChart:key=>family.records.find(r=>r.chartKey===key)},blobs);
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
  const dir = await writeReady(root,{...family,pin:row,covers:out.covers,objects:[...objects.values()],baseBlobKey:base.packageBlobKey},limits);
  return {status:'staged',mapId:row.mapId,dir};
}
