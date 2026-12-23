// Offline only. See cpu-split.md for the player version of the existing fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import {harness, ref, recipe, requested} from './fixture.mjs';
import {prepareStoredFamily} from '../service/src/pipeline/stored-family.js';
import {runAssignedFamily} from './player-family.mjs';

test('cold base and joined player selection feed the stored-family worker', async t => {
  const {root, pipeline, queue, catalog, blobs, audio, calls} = await harness(t);
  const base = await pipeline.submit(ref, recipe, {priority:1});
  const selection = {...recipe, musicalVariants:requested};
  const selected = await pipeline.submit(ref, selection, {priority:2});
  assert.equal(selected.jobId, base.jobId);
  const {record, ok, error} = await pipeline.processNext();
  assert.equal(ok, true, error);
  assert.equal(record.chartKey, base.chartKey);
  assert.equal((await queue.get(base.jobId)).state, 'done');
  assert.ok(await catalog.getChart(selected.chartKey));
  const job = await queue.findByKey(`family:${record.chartKey}:${record.packageSha256}:${record.sourceVersionHash}`);
  assert.equal(job.state, 'queued');
  assert.equal(job.priority, 0);
  const events = [];
  const result = await runAssignedFamily({
    rows:[{spark:'d',tier:'player',mapId:job.mapId,pin:job.payload.pin}],
    begin:pin=>assert.deepEqual(pin,job.payload.pin),log:event=>events.push(event),
    ip:'100.106.162.35', lock:root+'/test.lock', root:root+'/spool',
    // The local store uses UUIDs. Adapt the one fixture lease to Dynamo's deterministic ID.
    queue:{
      async claimFamily(id,leaseMs) {
        assert.equal(id,job.intermediateKey);
        const leased = await queue.claim({provider:'beatsaver',purpose:'family',minPriority:0,maxPriority:0,leaseMs});
        assert.equal(leased.id,job.id);
        return {...leased,id};
      },
      complete:(id,lease)=>{assert.equal(id,job.intermediateKey);return queue.complete(job.id,lease);},
      fail:(_,lease,message)=>queue.fail(job.id,lease,message),
    },
    limits:{maxBytes:64000000, maxSongs:1}, prepare:prepareStoredFamily, stopped:()=>false,
    converter:{converterVersion:'fixture-v1', profileHash:'p'},
    stores:{catalog, blobs, takedowns:{get:async()=>null},
      sourceDetail:async id=>({id, versions:[{state:'Published', hash:record.sourceVersionHash}]})},
    provider:{resolve:async()=>({sourceVersionHash:record.sourceVersionHash, archiveDigest:record.inputDigest}),
      audio:async()=>({path:audio, dispose:async()=>{}})},
    async publishFamily({records, previous}) {
      assert.equal(records.length, 18);
      assert.deepEqual(previous.filter(Boolean).map(row=>row.chartKey), [selected.chartKey]);
      assert.equal((await queue.get(job.id)).state, 'leased');
      for (const row of records) await catalog.putChart(row);
    },
  });
  assert.equal(result.status, 'switched');
  assert.deepEqual(events,[result]);
  assert.equal((await queue.get(job.id)).state, 'done');
  assert.equal((await catalog.getChart(base.chartKey)).packageSha256, record.packageSha256);
  assert.equal((await pipeline.submit(ref, selection)).state, 'done');
  assert.equal(calls.model, 1);
});
