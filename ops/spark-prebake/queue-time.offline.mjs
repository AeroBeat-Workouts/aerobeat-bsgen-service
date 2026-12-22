import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDynamoQueueStore} from '../vendor/src/index.js';

test('worker completion records epoch milliseconds only for the owning lease',async()=>{
  const writes=[];
  const store=createDynamoQueueStore({table:'offline',doc:{send:async command=>{
    if(command.constructor.name==='GetCommand')return {Item:{id:'fixture',leaseId:'owner'}};
    writes.push(command.input);
  }}});
  const before=Date.now();
  await store.complete('fixture','owner');
  assert.equal(writes.length,1);
  const [write]=writes;
  assert.equal(write.ConditionExpression,'leaseId = :mine');
  assert.equal(write.ExpressionAttributeValues[':mine'],'owner');
  assert.match(write.UpdateExpression,/doneAt = :at/);
  const at=write.ExpressionAttributeValues[':at'];
  assert(Number.isInteger(at)&&at>=before&&at<=Date.now());
});
