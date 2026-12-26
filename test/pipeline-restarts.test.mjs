import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPipeline } from '../src/pipeline/generate.js';
import { RESTART_SETTING, admitRestart, restartLimit } from '../src/domain/restart-limit.js';

const ref = { provider: 'beatsaver', mapId: 'abc' };
const job = { id: 'job', state: 'failed', attempts: 2, lastError: 'fixture' };
function fixture(queue, settings) {
  return createPipeline({ queue: { findByKey: () => null, ...queue }, settings,
    converter: { converterVersion: 'fixture', profileHash: 'rules' },
    versions: { stable: { version: '1.5.4', weightsHash: 'e'.repeat(64) } },
    providers: { beatsaver: { resolve: () => ({ ref, archiveDigest: 'a'.repeat(64) }) } },
    catalog: { listByMap: () => [], getChart: () => null, listByIntermediate: () => [] },
  });
}

test('player limit is lazy, omitted for backfill and returns pending item', async () => {
  let reads = 0;
  const specs = [];
  const pipeline = fixture({ async enqueue(spec) { specs.push(spec); return { id: 'job', state: 'queued' }; } },
    { all() { reads++; return { [RESTART_SETTING]: 0 }; } });
  const result = await pipeline.submit(ref, {});
  assert.equal(result.item.id, result.jobId);
  await pipeline.submit(ref, {}, { purpose: 'backfill' });
  assert.equal(reads, 0);
  assert.equal(await specs[0].restartLimit(), 0);
  assert.equal(reads, 1);
  assert.equal('restartLimit' in specs[1], false);
  assert.equal(restartLimit(-1), 3);
});

test('restart history expires after 24 hours and limited jobs expose only available retry times', async () => {
  const now = Date.now();
  assert.deepEqual(admitRestart({ ...job, restarts: [now - 86400000] }, 1, now), [now]);
  for (const limit of [0, 1]) {
    const pipeline = fixture({ async enqueue(spec) {
      admitRestart({ ...job, restarts: [now] }, await spec.restartLimit(), now);
    } }, { all: () => ({ [RESTART_SETTING]: limit }) });
    await assert.rejects(pipeline.submit(ref, {}), error => {
      assert.equal(error.code, 'restart_limited');
      assert.equal(error.httpStatus, 429);
      assert.equal(error.details.jobId, job.id);
      assert.equal(error.details.retryAt, limit ? new Date(now + 86400000).toISOString() : undefined);
      assert.equal('retryAfterSeconds' in error.details, Boolean(limit));
      return true;
    });
  }
});

test('status reports retryability only for failed jobs and reset does not restart', async () => {
  for (const [state, lastErrorCode, retryable] of [['failed', 'worker_lost', true], ['failed', 'archive_invalid', false],
    ['failed', undefined, null], ['queued', 'worker_lost', null]]) {
    const item = { ...job, state, lastErrorCode };
    const pipeline = fixture({ get: () => item, resetRestarts: id => id === job.id ? item : null });
    const status = await pipeline.jobStatus(job.id);
    assert.equal(status.item, item);
    assert.equal(status.code, state === 'failed' ? lastErrorCode ?? null : null);
    assert.equal(status.retryable, retryable);
    assert.deepEqual(await pipeline.resetRestarts(job.id), { jobId: job.id, state });
    assert.equal(await pipeline.resetRestarts('missing'), null);
  }
});
