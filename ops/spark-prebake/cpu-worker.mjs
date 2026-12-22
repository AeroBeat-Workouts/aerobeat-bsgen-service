import assert from 'node:assert/strict';
import {eligibility} from './cpu-stage.mjs';
import {observed} from './pilot-worker.mjs';
import {matchesCatalogObject} from './catalog-object.mjs';
import {readActiveFamily} from './verify-serving.mjs';

// Never copy exception fields into the log, even name or code.
function errorClass(error) {
  if (error instanceof assert.AssertionError) return 'AssertionError';
  if (error instanceof TypeError) return 'TypeError';
  if (error instanceof RangeError) return 'RangeError';
  if (error instanceof SyntaxError) return 'SyntaxError';
  if (error instanceof ReferenceError) return 'ReferenceError';
  return error instanceof Error ? 'Error' : 'unknown';
}

function integrityDetail(error, errorSite) {
  const detail = {errorClass:errorClass(error), errorSite};
  if (error instanceof TypeError && typeof error.message === 'string') {
    const match = /^Musical variants require valid unchanged authored package hashes: package\[([0-4])\]: ((?:flow|prototype)_content_hash_mismatch), hash mismatch$/.exec(error.message);
    if (match) return {...detail, errorReason:match[2], packageIndex:Number(match[1])};
  }
  return detail;
}

// One already-cleared CPU shard, never a generation queue or a serving check.
export async function runCpuShard({rows, spark, tier, repair = false, stores, provider, converter,
  prepareStoredFamily, stopped, log, exclude, putAttempts, stageOnly = false}) {
  assert(!stageOnly || repair === true);
  assert(['a','b','c','d'].includes(spark) && ['daily','popular','rest'].includes(tier));
  assert(typeof repair === 'boolean' && rows.length > 0);
  const ids = new Set(), keys = new Set();
  for (const row of rows) {
    const {pin} = row;
    assert(row.spark === spark && row.tier === tier && row.mapId === pin?.mapId);
    assert(pin.provider === 'beatsaver' && pin.checkOnly === !repair);
    assert(/^[a-f0-9]{1,16}$/.test(pin.mapId) && /^[a-f0-9]{40}$/.test(pin.sourceVersionHash));
    assert(/^[a-f0-9]{64}$/.test(pin.chartKey) && /^[a-f0-9]{64}$/.test(pin.packageSha256));
    assert(!ids.has(pin.mapId) && !keys.has(pin.chartKey));
    ids.add(pin.mapId); keys.add(pin.chartKey);
  }
  for (const {pin} of rows) {
    if (stopped()) return;
    const mapId = pin.mapId;
    let unsafe = false, endpointFailure = false;
    const report = (failure, fatal) => {
      unsafe ||= fatal;
      endpointFailure = true;
      log({mapId, status:'endpoint-error', ...failure});
    };
    let mutations = 0, pinned = false;
    const attempt = () => { mutations++; };
    const db = observed(stores.catalog, 'dynamodb.catalog', report, attempt);
    const catalog = {
      async getChart(key) {
        const record = await db.getChart(key);
        if (record) assert(matchesCatalogObject(record, key), 'Unexpected catalog object');
        if (key === pin.chartKey) pinned = ['provider','mapId','chartKey','sourceVersionHash','packageSha256']
          .every(field => record?.[field] === pin[field]);
        return record;
      },
      putChart:record=>db.putChart(record),
    };
    const blobs = observed(stores.blobs, 's3', report, attempt);
    const takedowns = observed(stores.takedowns, 'dynamodb.takedowns', report, attempt);
    let event, errorSite = 'prepareStoredFamily';
    try {
      const out = await prepareStoredFamily({pin, repair, converter, stores:{catalog, blobs, takedowns},
        provider:observed(provider, 'beatsaver', report)});
      if (stageOnly) {
        assert(pinned && !endpointFailure && mutations === 0 && out.status === 'staged' && out.mapId === mapId);
        log({mapId, status:'staged', repaired:out.repaired});
        continue;
      }
      if (repair) {
        errorSite = 'readActiveFamily';
        await readActiveFamily(out, catalog, blobs);
      }
      errorSite = 'runCpuShard.result';
      event = {mapId, status:repair ? 'switched' : 'inspected', needed:out.needed, repaired:out.repaired};
    } catch (error) {
      const missingCover = !repair && error.message === 'Missing verified BeatSaver ZIP for covers';
      const code = eligibility(error);
      const detail = integrityDetail(error, errorSite);
      const prototype = detail.errorReason === 'prototype_content_hash_mismatch';
      if (prototype && repair && exclude && pinned && !endpointFailure && errorSite === 'prepareStoredFamily' &&
          mutations === 0 && putAttempts?.() === 0) {
        const skipped = {mapId, status:'excluded', pin, ...detail, mutations};
        const total = await exclude(skipped);
        assert(Number.isSafeInteger(total) && total > 0);
        log({...skipped, total});
        continue;
      }
      const held = !prototype && !unsafe && (endpointFailure || missingCover || code);
      const reason = missingCover ? 'missing-cover' : endpointFailure ? 'endpoint' :
        held ? 'ineligible' : 'integrity-or-unknown';
      log({mapId, status:held ? 'held' : 'stop', eligibility:code, reason,
        ...(reason === 'integrity-or-unknown' ? integrityDetail(error, errorSite) : {})});
      if (!held) throw new Error('CPU shard requires reconciliation');
      continue;
    }
    log(event);
  }
}
