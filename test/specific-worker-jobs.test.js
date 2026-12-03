import assert from 'node:assert/strict';
import { suite, test } from '../scripts/run-tests.js';
import { createPipeline } from '../src/pipeline/generate.js';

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
