import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

// One previously reconciled BeatSaver backfill job. Never discover work here.
export function keyedClaim({row, recipe, update, start, cutoff, now = Date.now}) {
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
    const fields = {
      state:'queued', priority:0, attempts:0, provider:'beatsaver', mapId:row.mapId,
      intermediateKey:row.intermediateKey, inputDigest:row.inputDigest, leaseId:null, leaseExpiresAt:0,
    };
    const names = {'#payload':'payload', '#purpose':'purpose', '#recipe':'recipe'};
    const values = {':purpose':'backfill', ':recipe':recipe, ':newLease':leaseId,
      ':end':t + options.leaseMs, ':leased':'leased', ':one':1};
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
        UpdateExpression:'SET #state = :leased, #leaseId = :newLease, #leaseExpiresAt = :end ADD #attempts :one'});
      assert.equal(job.id, row.id);
      assert.equal(job.leaseId, leaseId);
      assert.equal(job.attempts, 1);
      return job;
    } catch (e) {
      if (e.name === 'ConditionalCheckFailedException') return null;
      throw e;
    }
  };
}
