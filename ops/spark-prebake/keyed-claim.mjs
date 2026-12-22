import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

import {isDeepStrictEqual} from 'node:util';

function queuedFields(row) {
  return {state:'queued', priority:0, attempts:0, provider:'beatsaver', mapId:row.mapId,
    intermediateKey:row.intermediateKey, inputDigest:row.inputDigest, leaseId:null, leaseExpiresAt:0};
}

// Query only the resolved digest. A stale index hit must still pass keyedClaim.
export async function activeId(row, recipe, query) {
  assert.equal(row.status,'active');
  const result = await query({TableName:'aerobeat-queue',IndexName:'byKey',Limit:2,
    KeyConditionExpression:'intermediateKey = :key',ExpressionAttributeValues:{':key':row.intermediateKey}});
  if (result.LastEvaluatedKey || result.Items?.length !== 1) return null;
  const [job] = result.Items;
  if (typeof job?.id !== 'string' || !job.id || job.payload?.purpose !== 'backfill' ||
      !isDeepStrictEqual(job.payload.recipe,recipe)) return null;
  return Object.entries(queuedFields(row)).every(([k,v])=>job[k]===v) ? job.id : null;
}

// One previously reconciled BeatSaver backfill job. Never discover work here.
export function keyedClaim({row, recipe, update, start, cutoff, now = Date.now, expiredLease}) {
  assert.equal(row.status, 'eligible');
  for (const key of ['id', 'mapId', 'intermediateKey', 'inputDigest']) {
    assert(typeof row[key] === 'string' && row[key].length > 0);
  }
  assert.equal(recipe.musicalAnalysisVersion, '1.0.0');
  let used = false;
  return async options => {
    assert.deepEqual(options, {provider:'beatsaver', purpose:'backfill', minPriority:0, maxPriority:0, leaseMs:900000});
    const t = now();
    if (used || !(start <= t && t < cutoff)) return null;
    used = true;
    const leaseId = randomUUID();
    const fields = queuedFields(row);
    if (expiredLease) {
      const {leaseId:old, leaseExpiresAt:end, attempts} = expiredLease;
      assert(typeof old === 'string' && old && Number.isSafeInteger(end) && end > 0 && attempts === 1);
      if (end > t) return null;
      Object.assign(fields, {state:'leased', leaseId:old, leaseExpiresAt:end, attempts});
    }
    const names = {'#payload':'payload', '#purpose':'purpose', '#recipe':'recipe'};
    const values = {':purpose':'backfill', ':recipe':recipe, ':newLease':leaseId,
      ':now':t, ':end':t + options.leaseMs, ':leased':'leased', ':one':1};
    const conditions = ['#payload.#purpose = :purpose', '#payload.#recipe = :recipe'];
    for (const [key,value] of Object.entries(fields)) {
      names[`#${key}`] = key;
      values[`:${key}`] = value;
      conditions.push(`#${key} = :${key}`);
    }
    try {
      const {Attributes: job} = await update({TableName:'aerobeat-queue', Key:{id:row.id},
        ConditionExpression:conditions.join(' AND '), ExpressionAttributeNames:names,
        ExpressionAttributeValues:values, ReturnValues:'ALL_NEW',
        UpdateExpression:'SET #state = :leased, #leaseId = :newLease, #leaseExpiresAt = :end, leasedAt = :now ADD #attempts :one'});
      assert.equal(job.id, row.id);
      assert.equal(job.leaseId, leaseId);
      assert.equal(job.attempts, fields.attempts + 1);
      return job;
    } catch (e) {
      if (e.name === 'ConditionalCheckFailedException') return null;
      throw e;
    }
  };
}
