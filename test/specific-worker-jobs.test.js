import assert from 'node:assert/strict';
import { suite, test } from '../scripts/run-tests.js';
import { createPipeline } from '../src/pipeline/generate.js';
import { createLocalQueueStore } from '../src/local/queue-store.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

suite('specific worker jobs local pre-lease filter');
test('local queue honors empty/unknown lists, priority and explicit IDs without leasing public work', async () => {
  const root = await mkdtemp(join(tmpdir(), 'specific-jobs-'));
  try {
    const queue = createLocalQueueStore({ root });
    const spec = { provider: 'beatsaver', mapId: 'synthetic', inputDigest: 'synthetic' };
    const publicJob = await queue.enqueue({ ...spec, intermediateKey: 'public', priority: 10 });
    const approved = await queue.enqueue({ ...spec, intermediateKey: 'approved', priority: 0 });
    for (const options of [{ jobIds: [] }, { jobIds: ['absent'] }, { jobIds: [approved.id], minPriority: 1 }]) {
      assert.equal(await queue.claim(options), null);
      assert.equal((await queue.get(publicJob.id)).attempts, 0);
      assert.equal((await queue.get(approved.id)).attempts, 0);
    }
    const claimed = await queue.claim({ jobIds: [approved.id] });
    assert.equal(claimed.id, approved.id);
    assert.equal((await queue.get(publicJob.id)).leaseId, null);
    await queue.complete(claimed.id, claimed.leaseId);
    assert.equal(await queue.claim({ jobIds: [approved.id] }), null, 'drained selector never broadens');
    assert.equal((await queue.claim()).id, publicJob.id, 'omission preserves normal priority selection');
  } finally { await rm(root, { recursive: true, force: true }); }
});

suite('specific worker jobs forwarding');
for (const jobIds of [undefined, [], ['approved-a', 'approved-b']]) {
  test(`forwards jobIds ${JSON.stringify(jobIds)} without broadening`, async () => {
    let received;
    const pipeline = createPipeline({ queue: { async claim(options) { received = options; return null; } } });
    const options = { leaseMs: 1234, minPriority: 0, ...(jobIds === undefined ? {} : { jobIds }) };
    assert.equal(await pipeline.processNext(options), null);
    assert.deepEqual(received, options);
    assert.equal(Object.hasOwn(received, 'jobIds'), jobIds !== undefined);
  });
}
