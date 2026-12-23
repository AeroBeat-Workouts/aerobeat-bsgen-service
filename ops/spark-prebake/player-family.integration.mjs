import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {harness,ref,recipe} from './fixture.mjs';
import {prepareStoredFamily} from '../service/src/pipeline/stored-family.js';
import {queueFamilyBackfill} from './player/src/pipeline/family-backfill.js';
import {createLocalQueueStore} from './player/src/local/queue-store.js';
import {processPlayerFamily} from './player-family.mjs';

test('player family lease completes only after the stored base gains 18 selections and covers', async t => {
  const {pipeline,catalog,blobs,audio}=await harness(t);
  await pipeline.submit(ref,recipe,{purpose:'backfill',priority:0});
  const {record,selected,covers}=await pipeline.processNext();
  for (const row of selected) await catalog.deleteChart(row.chartKey);
  for (const cover of covers) await blobs.delete(cover.key);
  const root=await mkdtemp(join(tmpdir(),'player-family-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const queue=createLocalQueueStore({root:join(root,'queue')});
  const job=await queueFamilyBackfill(queue,record);
  const stores={catalog,blobs,takedowns:{get:async()=>null},
    sourceDetail:async id=>({id,versions:[{state:'Published',hash:record.sourceVersionHash}]})};
  const provider={resolve:async()=>({sourceVersionHash:record.sourceVersionHash,archiveDigest:record.inputDigest}),
    audio:async()=>({path:audio,dispose:async()=>{}})};
  const opts={ip:'100.106.162.35',lock:join(root,'test.lock'),root:join(root,'spool'),
    limits:{maxBytes:64000000,maxSongs:1},queue,stores,provider,prepare:prepareStoredFamily,
    converter:{converterVersion:'fixture-v1',profileHash:'p'},stopped:()=>false,
    async publishFamily({records,previous}) {
      assert.equal((await queue.get(job.id)).state,'leased');
      assert.equal(records.length,18);
      assert(previous.every(row=>row===null));
      for(const c of covers) assert.ok(await blobs.get(c.key));
      for(const row of records) await catalog.putChart(row);
    }};
  assert.equal((await processPlayerFamily(opts)).status,'switched');
  assert.equal((await queue.get(job.id)).state,'done');
  assert.equal((await queueFamilyBackfill(queue,record)).state,'done');
  assert.equal(await processPlayerFamily(opts),null);
  const moved = {...record, packageSha256:'b'.repeat(64), packageBlobKey:'relocated'};
  const stale = await queueFamilyBackfill(queue,moved);
  await assert.rejects(processPlayerFamily(opts),/relocated/);
  assert.equal((await queue.get(stale.id)).state,'failed');
  assert.equal(await processPlayerFamily(opts),null);
  assert.deepEqual(await readdir(opts.root),[]);

  // Reuse the one-song spool with independent valid leases on the same fixture.
  for (const lost of [false,true]) {
    const next=createLocalQueueStore({root:join(root,`queue-${lost}`)});
    const lease=await queueFamilyBackfill(next,record);
    const run=()=>processPlayerFamily({...opts,queue:next,async publishFamily({records,previous}) {
      assert.equal(records.length,18);
      assert(previous.every(Boolean));
    }});
    if (lost) {
      const complete=next.complete.bind(next);
      next.complete=async (...args)=>{await complete(...args);throw new Error('lost completion');};
      await assert.rejects(run(),/lost completion/);
      assert.deepEqual(await readdir(opts.root),[`${record.mapId}.ready`]);
    } else {
      await run();
      assert.deepEqual(await readdir(opts.root),[]);
    }
    assert.equal((await next.get(lease.id)).state,'done');
  }
});
