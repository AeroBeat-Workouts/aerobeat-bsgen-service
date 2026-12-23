import test from 'node:test';
import assert from 'node:assert/strict';
import {Agent} from 'node:https';
import {checkCatalog} from './check-catalog.mjs';

test('DB checks bound resets to three fresh dispatches and never retry other errors',async t=>{
  const agents=[], events=[];
  let code='ECONNRESET';
  t.mock.method(Agent.prototype,'addRequest',function(){
    agents.push(this);
    throw Object.assign(Error('offline failure'),{code});
  });
  const db=checkCatalog({region:'us-east-1',endpoint:'https://offline.invalid',
    credentials:{accessKeyId:'fixture',secretAccessKey:'fixture'}},s=>events.push(JSON.parse(s)));
  await assert.rejects(db.getChart('a'.repeat(64)),{code});
  assert.equal(agents.length,3);
  assert.equal(new Set(agents).size,3);
  assert.deepEqual(events.map(e=>e.backoffMs),[500,1000]);
  code='EACCES';
  await assert.rejects(db.getChart('b'.repeat(64)),{code});
  assert.equal(agents.length,4);
});
