import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync, readFileSync, rmdirSync, writeFileSync, existsSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';

// Four processes share one fresh run directory. Reserve the slot immediately
// before sending the put. A crashed lock is left for operator reconciliation.
export async function reservePut(stopped, now = Date.now, wait = sleep) {
  while (!stopped()) {
    try { mkdirSync('claim.lock'); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      await wait(250);
      continue;
    }
    try {
      const next = existsSync('claim.next') ? Number(readFileSync('claim.next','utf8')) : 0;
      assert(Number.isSafeInteger(next));
      const time = now();
      if (time >= next && !stopped()) {
        writeFileSync('claim.next', String(time + 10000));
        return true;
      }
    } finally { rmdirSync('claim.lock'); }
    await wait(250);
  }
  return false;
}

// Caller resolves the public source and checks takedown/base before calling.
// Query ALL matching owners, never just the oldest. A truncated result is busy.
export async function createLeased({row, recipe, chartKey, query, put, fail, stopped, log,
  reserve = reservePut, now = Date.now}) {
  assert.equal(row.status,'missing');
  assert(/^[a-f0-9]{1,16}$/.test(row.mapId));
  for (const key of [row.intermediateKey,row.inputDigest,chartKey]) assert(/^[a-f0-9]{64}$/.test(key));
  assert.equal(recipe.musicalAnalysisVersion,'1.0.0');
  const id = `backfill-${row.intermediateKey}`;
  const busy = async (ownId) => {
    const result = await query({TableName:'aerobeat-queue',IndexName:'byKey',
      KeyConditionExpression:'intermediateKey = :key',ExpressionAttributeValues:{':key':row.intermediateKey},
      ProjectionExpression:'id',Limit:2});
    if (result.LastEvaluatedKey || !Array.isArray(result.Items)) return true;
    return ownId === undefined ? result.Items.length !== 0 : result.Items.some(item=>item.id !== ownId);
  };
  if (stopped()) return null;
  try { if (await busy()) return null; }
  catch {
    log({status:'held',mapId:row.mapId,endpoint:'dynamodb.queue.byKey'});
    return null;
  }
  if (!await reserve(stopped) || stopped()) return null;
  const time = now();
  const job = {id,intermediateKey:row.intermediateKey,provider:'beatsaver',mapId:row.mapId,
    inputDigest:row.inputDigest,priority:0,state:'leased',attempts:1,leaseId:randomUUID(),
    leaseExpiresAt:time+900000,enqueuedAt:new Date(time).toISOString(),lastError:null,
    payload:{recipe,chartKey,purpose:'backfill'}};
  try {
    const result = await put({TableName:'aerobeat-queue',Item:job,
      ConditionExpression:'attribute_not_exists(id)',ReturnConsumedCapacity:'INDEXES'});
    log({status:'created',mapId:row.mapId,writeUnits:result.ConsumedCapacity.CapacityUnits});
  } catch (error) {
    if (error.name === 'ConditionalCheckFailedException') return null;
    throw error;
  }
  let conflict;
  try { conflict = await busy(id); }
  catch {
    await fail(id,job.leaseId,'Owner check unavailable');
    log({status:'held',mapId:row.mapId,endpoint:'dynamodb.queue.byKey'});
    return null;
  }
  if (conflict) {
    await fail(id,job.leaseId,'Yield to existing owner');
    log({status:'yielded',mapId:row.mapId});
    return null;
  }
  return job;
}
