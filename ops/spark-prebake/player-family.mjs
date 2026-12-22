import assert from 'node:assert/strict';
import {stageFamily, uploadReady} from './cpu-split.mjs';
import {exclusiveUpload} from './cpu-upload-worker.mjs';

// One song on D. Hold the existing uploader lock through claim and readback;
// never let another caller lease a second family behind an uncertain write.
export async function processPlayerFamily({ip, queue, prepare, stores, provider, converter,
  root, limits, publishFamily, stopped, lock = '/tmp/aerobeat-cpu-upload.lock'}) {
  return exclusiveUpload(ip, lock, async () => {
    if (stopped()) return null;
    const job = await queue.claim({provider:'beatsaver', purpose:'family', minPriority:0, maxPriority:0, leaseMs:900000});
    if (!job) return null;
    const {id, leaseId} = job;
    let result;
    try {
      assert.equal(job.attempts, 1, 'Reconcile expired family before replay');
      const pin = {...job.payload.pin, checkOnly:false};
      assert.equal(job.provider, 'beatsaver');
      assert.equal(pin.provider, job.provider);
      assert.equal(pin.mapId, job.mapId);
      assert.equal(job.intermediateKey, `family:${pin.chartKey}:${pin.packageSha256}:${pin.sourceVersionHash}`);
      const base = await stores.catalog.getChart(pin.chartKey);
      assert.equal(base.inputDigest, job.inputDigest);
      assert.equal(base.packageBlobKey, pin.packageBlobKey);
      const staged = await stageFamily(prepare, {pin, stores, provider, converter, repair:true}, root, limits);
      assert(!stopped() && Date.now() < job.leaseExpiresAt, 'Stopped before family upload');
      result = await uploadReady(staged.dir, stores, publishFamily, pin);
    } catch (error) {
      await queue.fail(id, leaseId, 'Family requires reconciliation');
      throw error;
    }
    // Lost completion responses are ambiguous. Do not fail or repeat the job.
    await queue.complete(id, leaseId);
    return result;
  });
}
