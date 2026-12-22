import assert from 'node:assert/strict';
import {AsyncLocalStorage} from 'node:async_hooks';
import {channel} from 'node:diagnostics_channel';
import {activeId, keyedClaim} from './keyed-claim.mjs';
import {createLeased} from './missing-claim.mjs';
import {stageNewFamily} from './gpu-stage.mjs';
import {existsSync, readFileSync} from 'node:fs';

export function intakeWindow(spark, read = () => JSON.parse(readFileSync('window.json', 'utf8')), now = Date.now) {
  assert(['a','b','c','d'].includes(spark));
  const start = read().start * 1000;
  let last;
  const cutoff = () => {
    const time = now();
    if (last && time >= last) return last;
    const w = read();
    assert(w.spark === spark && Number.isSafeInteger(w.start) && w.start * 1000 === start && start > 0);
    assert(Number.isSafeInteger(w.intake) && w.intake > w.start && w.intake * 1000 <= time + 86400000);
    last = w.intake * 1000;
    return last;
  };
  assert(start <= now() && now() < cutoff());
  return {start, cutoff, stopped: () => existsSync('STOP') || (spark === 'b' && existsSync('APEX-PRECHECK'))};
}
import {readActiveFamily} from './verify-serving.mjs';

// Only known per-key outcomes can advance after a fenced failure. In particular,
// input_stale, audio_mismatch and internal errors need reconciliation.
const holdable = new Set(['generation_failed', 'provider_payload', 'provider_not_found',
  'provider_unavailable', 'archive_invalid', 'unsupported_format', 'audio_unavailable',
  'compute_unavailable', 'rate_limited', 'taken_down', 'version_unavailable']);

// Observe Node's actual request without replacing the SDK agent or retry policy.
// Only retain scalar data. A missing request signal is not evidence of a fresh socket.
const upload = new AsyncLocalStorage();
channel('http.client.request.start').subscribe(({request}) => {
  const trace = upload.getStore();
  if (!trace || !['PUT','HEAD'].includes(request.method)) return;
  trace.method = request.method; // Conditional PUT may be followed by HEAD.
  // Strip the bucket and reject nonstandard hosts rather than expose account data.
  trace.s3Host = request.host?.match(/(?:^|\.)(s3(?:\.us-east-1)?\.amazonaws\.com)$/)?.[1] ?? null;
  trace.reusedSocket = request.reusedSocket ?? null;
  trace.expectContinue = request.getHeader('expect') === '100-continue';
  trace.socketTimeoutMs = request.socket?.timeout ?? null;
});

// Never log arbitrary request arguments, URLs, headers or signed keys.
function uploadTrace([key, body]) {
  const publicChart = typeof key === 'string' && /^converted\/[a-f0-9]{64}(?:[./][a-f0-9]{64})?\.json\.gz$/.test(key);
  const publicCover = typeof key === 'string' && /^playlist-covers\/[a-f0-9]{1,16}-[a-f0-9]{40}\.(?:256\.png|(?:128|256|512)\.ktx2)$/.test(key);
  return {objectKey:publicChart || publicCover ? key : null, bytes:ArrayBuffer.isView(body) ? body.byteLength : null,
    method:null, s3Host:null, reusedSocket:null, expectContinue:null, socketTimeoutMs:null};
}

export function observed(target, service, report, beforeMutation) {
  return new Proxy(target, {
    get(object, key) {
      const fn = object[key];
      if (typeof fn !== 'function') return fn;
      return async (...args) => {
        if (beforeMutation && /^(put|delete|update|remove|tag)/.test(String(key))) beforeMutation();
        const trace = service === 's3' && key === 'put' ? uploadTrace(args) : null;
        const start = trace && performance.now();
        try {
          if (trace) return await upload.run(trace, () => fn.apply(object, args));
          return await fn.apply(object, args);
        } catch (error) {
          if (trace) {
            trace.elapsedMs = Math.round(performance.now() - start);
            const attempts = error?.$metadata?.attempts;
            trace.attempts = Number.isSafeInteger(attempts) ? attempts : null;
          }
          const reset = error?.code === 'ECONNRESET' || error?.cause?.code === 'ECONNRESET' || error?.message === 'read ECONNRESET';
          const unsafe = service === 'dynamodb.queue' || /^(put|delete|update)/.test(String(key)) ||
            error?.code === 'ERR_ASSERTION';
          const identifier = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(value) ? value : null;
          const detail = reset ? {} : {errorCode:identifier(error?.code ?? error?.cause?.code), errorName:identifier(error?.name)};
          report({endpoint: `${service}.${String(key)}`, error: reset ? 'ECONNRESET' : 'operation_failed', ...detail, ...trace}, unsafe);
          throw error;
        }
      };
    },
  });
}

export function meterQueue(doc, {GetCommand, UpdateCommand}, log) {
  return {async send(command) {
    if (command instanceof GetCommand) return doc.send(command);
    assert(command instanceof UpdateCommand);
    command.input.ReturnConsumedCapacity = 'INDEXES';
    const result = await doc.send(command);
    log({status:'queue-update',writeUnits:result.ConsumedCapacity.CapacityUnits});
    return result;
  }};
}

// One static partition. Never retry a held key or reclaim a lease.
export async function runPartition({rows, index, recipe, update, start, cutoff, options,
  stores, provider, createPipeline, deps, stopped, stop, ready, log, verifyServing, missing, recovery}) {
  if (recovery) assert(rows.length === 1 && index === 0 && rows[0].status === 'eligible' && stores.publishFamily);
  assert([0, 1, 2, 3].includes(index));
  const deadline = typeof cutoff === 'function' ? cutoff : () => cutoff;
  for (let i = index; i < rows.length; i += 4) {
    if (stopped() || Date.now() >= deadline()) break;
    const row = rows[i];
    let unsafe = false, recorded = false, failureWrite, leaseId, endpoint;
    const report = (failure, fatal) => {
      if (fatal && !unsafe) { unsafe = true; stop(); }
      endpoint = failure.endpoint;
      log({i, status: 'endpoint-error', ...failure});
    };
    let claim, source = provider;
    if (row.status === 'missing' || row.status === 'active') {
      const ref = {provider:'beatsaver',mapId:row.mapId};
      const closed = () => stopped() || Date.now() >= deadline();
      const held = endpoint => log({i,status:'held',endpoint});
      let meta, key;
      try {
        if (await observed(stores.takedowns,'dynamodb.takedowns',report).get(ref.provider,ref.mapId)) {
          held('taken_down'); continue;
        }
        if (closed()) break;
        meta = await observed(provider,'beatsaver',report).resolve(ref);
        assert.deepEqual(meta.ref,ref);
        if (!/^[a-f0-9]{40}$/.test(meta.sourceVersionHash) ||
            (row.sourceVersionHash && row.sourceVersionHash !== meta.sourceVersionHash)) {
          held('source_changed'); continue;
        }
        row.inputDigest = meta.archiveDigest;
        row.intermediateKey = missing.bsIntermediateKey(recipe,ref,row.inputDigest);
        key = missing.chartKey(row.intermediateKey);
        if (await observed(stores.catalog,'dynamodb.catalog',report).getChart(key) !== null) {
          held('base_present'); continue;
        }
      } catch (error) {
        if (unsafe || !endpoint) { stop(); throw error; }
        held(endpoint); continue;
      }
      // BeatSaver binds the downloaded ZIP to this exact metadata object.
      source = {...provider,resolve:async request=>{assert.deepEqual(request,ref);return meta;}};
      claim = async filters => {
        assert.deepEqual(filters,{provider:'beatsaver',purpose:'backfill',minPriority:0,maxPriority:0,leaseMs:900000});
        if (row.status === 'active') {
          if (closed()) return null;
          try { row.id = await activeId(row,recipe,missing.query); }
          catch { held('dynamodb.queue.byKey'); return null; }
          if (!row.id) { held('no_unique_eligible_job'); return null; }
          if (closed()) return null;
          const take = keyedClaim({row:{...row,status:'eligible'},recipe,start,cutoff:deadline(),update});
          const job = await take(filters);
          if (!job) held('claim_changed');
          return job;
        }
        const job = await createLeased({...missing,row,recipe,chartKey:key,stopped:closed,
          fail:stores.queue.fail,log:event=>log({i,...event})});
        if (job) row.id = job.id;
        return job;
      };
    } else claim = keyedClaim({row, recipe, start, cutoff: deadline(), update, expiredLease: recovery?.expiredLease});
    if (recovery) {
      assert(recovery.expiredLease && recovery.expiredLease.id === row.id);
      assert.equal(await stores.takedowns.get('beatsaver', row.mapId), null);
      assert([1,19].includes(recovery.records?.length));
      {
        const job = await claim(options);
        assert(job, 'recovery lease changed');
        const {finishStagedFamily} = await import('./gpu-recovery.mjs');
        const active = await finishStagedFamily(row, recovery, stores, deps.converter);
        await stores.queue.complete(job.id, job.leaseId);
        log({i, status:'switched', mapId:row.mapId, chartKey:active.base.chartKey,
          sha256:active.base.packageSha256, selections:active.selected.length, textures:Object.keys(active.covers).length});
        ready();
        continue;
      }
    }
    let completing = false, beating = false;
    const stage = stores.publishFamily ? stageNewFamily(stores.catalog, stores.publishFamily,
      records => stores.checkpoint?.(i, row, leaseId, records)) : null;
    const queue = observed({
      async claim(filters) {
        const job = await claim(filters);
        leaseId = job?.leaseId;
        return job;
      },
      async complete(id, lease) {
        assert(id === row.id && leaseId && lease === leaseId && !completing && !failureWrite);
        completing = true; // Never turn an uncertain publication or completion into a failure write.
        if (stage) await stage.commit();
        return stores.queue.complete(id, lease);
      },
      async heartbeat(...args) {
        if (unsafe || beating || completing || failureWrite) return;
        beating = true;
        try { return await stores.queue.heartbeat(...args); }
        finally { beating = false; }
      },
      async fail(id, lease, message) {
        if (completing) return; // Preserve the original completion error endpoint.
        assert(id === row.id && leaseId && lease === leaseId);
        // The pipeline's inner and outer catches can both fail the same lease.
        // Share the first outcome, including rejection; never retry an ambiguous write.
        failureWrite ??= Promise.resolve().then(() => stores.queue.fail(id, lease, message));
        await failureWrite;
        recorded = true;
        // This integrity check is flattened to generation_failed by the pipeline.
        if (/^(BeatSaver archive changed before cover conversion|Cover archive digest mismatch|Variant upload digest mismatch|Cover readback mismatch:)/.test(message)) unsafe = true;
      },
    }, 'dynamodb.queue', report);
    const catalog = observed(stores.catalog, 'dynamodb.catalog', report);
    const pipeline = createPipeline({...deps, queue,
      catalog: stage ? observed(stage.catalog, 'dynamodb.catalog', report) : catalog,
      blobs: observed(stores.blobs, 's3.charts', report),
      takedowns: observed(stores.takedowns, 'dynamodb.takedowns', report),
      providers: {beatsaver: observed(source, 'beatsaver', report)},
    });
    log({i, status: 'attempt'});
    let out;
    try { out = await pipeline.processNext(options); }
    catch (error) { stop(); throw error; }
    if (!out) {
      assert(!leaseId && !unsafe);
      log({i, status: 'skipped'});
      continue;
    }
    assert.equal(out.jobId, row.id);
    if (!out.ok) {
      const held = recorded && !unsafe && holdable.has(out.code);
      log({i, status: 'failed', code: out.code, held, endpoint: endpoint ?? 'pipeline.processNext'});
      if (held) continue;
      stop();
      return;
    }
    assert(leaseId && !unsafe && !failureWrite);
    const active = await readActiveFamily(out, catalog, stores.blobs);
    const record = active.base;
    assert(record.mapId === row.mapId && record.inputDigest === row.inputDigest && record.intermediateKey === row.intermediateKey);
    const identity = {i, mapId: row.mapId, chartKey: record.chartKey, sha256: record.packageSha256};
    log({...identity, status: 'switched', selections: active.selected.length, textures: Object.keys(active.covers).length});
    ready();
    if (!verifyServing || stopped() || Date.now() >= deadline()) continue;
    const result = await verifyServing(active);
    if (!result.ok) {
      log({...identity, status: 'serving-held', stage: result.stage, reason: result.reason});
      continue;
    }
    assert(result.lookups === 19 && result.packages === 19 && result.covers === 3);
    log({...identity, status: 'done'});
  }
}
