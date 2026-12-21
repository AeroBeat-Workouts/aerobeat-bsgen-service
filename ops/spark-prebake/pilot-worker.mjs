import assert from 'node:assert/strict';
import {keyedClaim} from './keyed-claim.mjs';

// Record the service and operation, never request arguments, URLs or signed keys.
function observed(target, service, report) {
  return new Proxy(target, {
    get(object, key) {
      const fn = object[key];
      if (typeof fn !== 'function') return fn;
      return async (...args) => {
        try { return await fn.apply(object, args); }
        catch (error) {
          const reset = error?.code === 'ECONNRESET' || error?.cause?.code === 'ECONNRESET' || error?.message === 'read ECONNRESET';
          report({endpoint: `${service}.${String(key)}`, error: reset ? 'ECONNRESET' : 'operation_failed'});
          throw error;
        }
      };
    },
  });
}

// One static partition. A reset is not a retry or permission to reclaim a lease.
export async function runPartition({rows, index, recipe, update, start, cutoff, options,
  stores, provider, createPipeline, deps, stopped, stop, ready, log}) {
  assert([0, 1, 2, 3].includes(index));
  for (let i = index; i < rows.length; i += 4) {
    if (Date.now() >= cutoff || stopped()) break;
    const row = rows[i];
    const report = failure => log({i, status: 'endpoint-error', ...failure});
    let recordedReset = false;
    const queue = observed({
      claim: keyedClaim({row, recipe, start, cutoff, update}),
      complete: stores.queue.complete,
      heartbeat: stores.queue.heartbeat,
      async fail(id, lease, message) {
        await stores.queue.fail(id, lease, message);
        // processNext returns a generic code and can swallow a failed queue write.
        // Continue only after a successful fenced failure for this exact job.
        if (id === row.id && message === 'read ECONNRESET') recordedReset = true;
      },
    }, 'dynamodb.queue', report);
    const catalog = observed(stores.catalog, 'dynamodb.catalog', report);
    const pipeline = createPipeline({...deps, queue, catalog,
      blobs: observed(stores.blobs, 's3.charts', report),
      takedowns: observed(stores.takedowns, 'dynamodb.takedowns', report),
      providers: {beatsaver: observed(provider, 'beatsaver', report)},
    });
    log({i, status: 'attempt'});
    const out = await pipeline.processNext(options);
    if (!out) { log({i, status: 'skipped'}); continue; }
    assert.equal(out.jobId, row.id);
    if (!out.ok) {
      log({i, status: 'failed', code: out.code});
      if (recordedReset && out.code === 'generation_failed') continue;
      stop();
      return;
    }
    const record = await catalog.getChart(out.record.chartKey);
    assert(record.mapId === row.mapId && record.provider === 'beatsaver' && record.inputDigest === row.inputDigest);
    assert(record.intermediateKey === row.intermediateKey && record.recipe.musicalAnalysisVersion === '1.0.0');
    assert(record.packageSha256 && record.packageSha256 === out.record.packageSha256 && record.difficulties.length === 5);
    log({i, status: 'ready', mapId: row.mapId, chartKey: record.chartKey, sha256: record.packageSha256});
    if (index === 0) ready();
  }
}
