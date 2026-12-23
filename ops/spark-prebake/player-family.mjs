import assert from 'node:assert/strict';
import {stageFamily, uploadReady} from './cpu-split.mjs';
import {exclusiveUpload} from './cpu-upload-worker.mjs';

import {rm} from 'node:fs/promises';

// A supervised probe may only claim the single approved queued family.
export async function runAssignedFamily({rows,begin,log,...options}) {
  assert.equal(rows.length, 1);
  const [{spark,tier,mapId,pin}] = rows;
  assert(spark === 'd' && tier === 'player' && pin.provider === 'beatsaver');
  assert(mapId === pin.mapId && /^[a-f0-9]{1,16}$/.test(mapId));
  assert(/^[a-f0-9]{40}$/.test(pin.sourceVersionHash));
  assert([pin.chartKey,pin.packageSha256].every(value=>/^[a-f0-9]{64}$/.test(value)));
  assert(typeof pin.packageBlobKey === 'string' && pin.packageBlobKey.length);
  begin(pin);
  try {
    const result = await processPlayerFamily({...options, assignment:pin});
    log(result ?? {mapId,status:'not-claimed'});
    return result;
  } catch (error) {
    log({mapId,status:'stop',reason:'family-reconciliation'});
    throw error;
  }
}

// One song on D. The lock ends on return or throw. The caller must stop on
// errors and reconcile before accepting another song.
export async function processPlayerFamily({ip, queue, prepare, stores, provider, converter,
  root, limits, publishFamily, stopped, assignment, lock = '/tmp/aerobeat-cpu-upload.lock'}) {
  return exclusiveUpload(ip, lock, async () => {
    if (stopped()) return null;
    const job = assignment
      ? await queue.claimFamily(`family:${assignment.chartKey}:${assignment.packageSha256}:${assignment.sourceVersionHash}`, 900000)
      : await queue.claim({provider:'beatsaver', purpose:'family', minPriority:0, maxPriority:0, leaseMs:900000});
    if (!job) return null;
    const {id, leaseId} = job;
    let result, staged;
    try {
      assert.equal(job.attempts, 1, 'Reconcile expired family before replay');
      if (assignment) {
        assert.deepEqual(job.payload.pin, assignment);
        assert.equal(job.id, job.intermediateKey);
      }
      const pin = {...job.payload.pin, checkOnly:false};
      assert.equal(job.provider, 'beatsaver');
      assert.equal(pin.provider, job.provider);
      assert.equal(pin.mapId, job.mapId);
      assert.equal(job.intermediateKey, `family:${pin.chartKey}:${pin.packageSha256}:${pin.sourceVersionHash}`);
      const base = await stores.catalog.getChart(pin.chartKey);
      assert.equal(base.inputDigest, job.inputDigest);
      assert.equal(base.packageBlobKey, pin.packageBlobKey);
      staged = await stageFamily(prepare, {pin, stores, provider, converter, repair:true}, root, limits);
      assert(!stopped() && Date.now() < job.leaseExpiresAt, 'Stopped before family upload');
      result = await uploadReady(staged.dir, stores, publishFamily, pin);
    } catch (error) {
      await queue.fail(id, leaseId, 'Family requires reconciliation');
      throw error;
    }
    // Lost completion responses are ambiguous. Do not fail or repeat the job.
    await queue.complete(id, leaseId);
    await rm(staged.dir, {recursive:true});
    return result;
  });
}
