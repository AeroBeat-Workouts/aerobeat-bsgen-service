import test from 'node:test';
import assert from 'node:assert/strict';
import {keyedClaim} from './keyed-claim.mjs';
const row = {status:'eligible', id:'example', mapId:'abcd', intermediateKey:'key', inputDigest:'digest'};
const recipe = {musicalAnalysisVersion:'1.0.0', bsgenVersion:'1.5.3', weightsHash:'example'};
const options = {provider:'beatsaver', purpose:'backfill', minPriority:0, maxPriority:0, leaseMs:900000};
const make = (update,t=10) => keyedClaim({row,recipe,update,start:10,cutoff:20,now:()=>t});

test('single conditional update binds the entire public job and issues a fresh lease', async () => {
  let calls = 0;
  const claim = make(async cmd => {
    calls++;
    assert.deepEqual(cmd.Key,{id:row.id});
    assert.equal(cmd.TableName,'aerobeat-queue');
    const fields = Object.fromEntries(cmd.ConditionExpression.split(' AND ').map(pair => {
      const [path,token] = pair.split(' = ');
      return [path.split('.').map(k=>cmd.ExpressionAttributeNames[k]).join('.'),cmd.ExpressionAttributeValues[token]];
    }));
    assert.deepEqual(fields, {state:'queued',priority:0,attempts:0,provider:'beatsaver',mapId:'abcd',
      intermediateKey:'key',inputDigest:'digest',leaseId:null,leaseExpiresAt:0,'payload.purpose':'backfill','payload.recipe':recipe});
    const v = cmd.ExpressionAttributeValues;
    assert.equal(v[':now'],10);
    assert.equal(v[':end'],900010);
    assert.match(v[':newLease'],/^[0-9a-f-]{36}$/);
    assert.equal(cmd.ReturnValues,'ALL_NEW');
    assert.equal(cmd.UpdateExpression,'SET #state = :leased, #leaseId = :newLease, #leaseExpiresAt = :end, leasedAt = :now ADD #attempts :one');
    return {Attributes:{id:row.id,leaseId:v[':newLease'],attempts:1}};
  });
  assert.equal((await claim(options)).id,row.id);
  assert.equal(await claim(options),null);
  assert.equal(calls,1);
});
test('wrong pool, expired admission, prior attempts and ambiguous errors never widen or retry', async () => {
  let calls=0;
  const fail=async()=>{calls++;throw new Error('reset')};
  for (const t of [9,20,21]) assert.equal(await make(fail,t)(options),null);
  for(const change of [{minPriority:1},{maxPriority:1},{provider:'upload'},{purpose:'live'},{leaseMs:100}]) {
    await assert.rejects(make(fail)({...options,...change}),assert.AssertionError);
  }
  assert.equal(calls,0);
  const conflict=make(async()=>{calls++;throw Object.assign(new Error(),{name:'ConditionalCheckFailedException'})});
  assert.equal(await conflict(options),null);
  assert.equal(await conflict(options),null);
  const interrupted=make(fail);
  await assert.rejects(interrupted(options),/reset/);
  assert.equal(await interrupted(options),null);
  assert.equal(calls,2);
});
