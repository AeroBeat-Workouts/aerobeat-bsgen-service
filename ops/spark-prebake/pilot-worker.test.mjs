import assert from 'node:assert/strict';
import test from 'node:test';
import {runPartition} from './pilot-worker.mjs';
// The installed Spark pipeline forwards all pinned worker filters; this branch's
// older API implementation does not. Never weaken keyedClaim to accommodate it.
const sparkTest = process.env.PILOT_PIPELINE ? test : test.skip;
const {createPipeline} = process.env.PILOT_PIPELINE ? await import(process.env.PILOT_PIPELINE) : {};

async function inject(message, failWrite = false) {
  const recipe = {musicalAnalysisVersion: '1.0.0'};
  const rows = Array.from({length: 5}, (_, i) => ({id: `job${i}`, status: 'eligible',
    mapId: `${i}`, inputDigest: 'digest', intermediateKey: `key${i}`}));
  const events = [], claims = [], failures = [];
  let stopped = false;
  await runPartition({rows, index: 0, start: 0, cutoff: Date.now() + 60000, recipe,
    options: {provider: 'beatsaver', purpose: 'backfill', minPriority: 0, maxPriority: 0, leaseMs: 900000},
    update: async cmd => {
      claims.push(cmd.Key.id);
      if (cmd.Key.id === 'job4') throw Object.assign(new Error(), {name: 'ConditionalCheckFailedException'});
      return {Attributes: {...rows[0], leaseId: cmd.ExpressionAttributeValues[':newLease'],
        attempts: 1, provider: 'beatsaver', payload: {recipe}}};
    },
    stores: {queue: {async fail(id, lease, error) {
      assert(lease); failures.push([id, error]);
      if (failWrite) throw new Error('write failed');
    }}, blobs: {}, catalog: {}, takedowns: {}},
    provider: {async resolve() { throw new Error(message); }},
    deps: {}, createPipeline, stopped: () => stopped, stop: () => { stopped = true; },
    ready: () => assert.fail('unverified result'), log: event => events.push(event),
  });
  return {events, claims, failures, stopped};
}

sparkTest('recorded read reset fails one job and continues to next key exactly once', async () => {
  const {events, claims, failures, stopped} = await inject('read ECONNRESET');
  assert.equal(stopped, false);
  assert.deepEqual(claims, ['job0', 'job4']);
  assert.deepEqual(failures, [['job0', 'read ECONNRESET']]);
  assert.deepEqual(events.map(e => e.status), ['attempt', 'endpoint-error', 'failed', 'attempt', 'skipped']);
  assert.deepEqual(events[1], {i: 0, status: 'endpoint-error', endpoint: 'beatsaver.resolve', error: 'ECONNRESET'});
});

sparkTest('unconfirmed failure write still stops intake', async () => {
  const {events, claims, stopped} = await inject('read ECONNRESET', true);
  assert(stopped);
  assert.deepEqual(claims, ['job0']);
  assert(events.some(e => e.endpoint === 'dynamodb.queue.fail'));
});

sparkTest('other errors remain fatal and private details are not logged', async () => {
  const {events, claims, stopped} = await inject('unexpected sensitive text');
  assert(stopped);
  assert.deepEqual(claims, ['job0']);
  assert(!JSON.stringify(events).includes('sensitive'));
});
