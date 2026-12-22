import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLeased,reservePut} from './missing-claim.mjs';

function fixture() {
  const puts=[],events=[],fails=[];
  return {puts,events,fails,row:{mapId:'abc',status:'missing',intermediateKey:'a'.repeat(64),inputDigest:'b'.repeat(64)},
    recipe:{musicalAnalysisVersion:'1.0.0'},chartKey:'c'.repeat(64),query:async()=>({Items:[]}),
    put:async cmd=>{puts.push(cmd);return {ConsumedCapacity:{CapacityUnits:6}}},
    fail:async (...args)=>fails.push(args),log:e=>events.push(e),now:()=>1000,stopped:()=>false,reserve:async()=>true};
}

test('one conditional put starts leased, priority zero and metered',async()=>{
  const f=fixture(), job=await createLeased(f);
  assert.equal(f.puts.length,1);assert.equal(f.puts[0].ConditionExpression,'attribute_not_exists(id)');
  assert.equal(job.id,'backfill-'+f.row.intermediateKey);
  assert.deepEqual([job.priority,job.attempts,job.state,job.leaseExpiresAt,job.payload.purpose],[0,1,'leased',901000,'backfill']);
  assert.equal(f.events[0].writeUnits,6);
});
test('stop during wait or visible owner prevents the put',async()=>{
  const f=fixture();f.reserve=async()=>{f.stopped=()=>true;return false};
  assert.equal(await createLeased(f),null);
  const g=fixture();g.query=async()=>({Items:[{id:'other'}]});assert.equal(await createLeased(g),null);
  assert.equal(f.puts.length+g.puts.length,0);
});
test('yield only our own lease to a racing owner',async()=>{
  const f=fixture();f.query=async()=>({Items:f.puts.length?[{id:'other'}]:[]});
  assert.equal(await createLeased(f),null);const job=f.puts[0].Item;
  assert.deepEqual(f.fails,[[job.id,job.leaseId,'Yield to existing owner']]);
});
test('skip conditional conflict and propagate ambiguous writes once',async()=>{
  const f=fixture();let calls=0;f.put=async()=>{calls++;throw Object.assign(new Error(),{name:'ConditionalCheckFailedException'})};
  assert.equal(await createLeased(f),null);f.put=async()=>{calls++;throw new Error('timeout')};
  await assert.rejects(createLeased(f),/timeout/);assert.equal(calls,2);
});
test('shared directory spaces claims ten seconds apart and respects stop',async()=>{
  const cwd=process.cwd(),root=mkdtempSync(join(tmpdir(),'claim-test-'));process.chdir(root);
  try {
    let t=1000;const go=()=>reservePut(()=>false,()=>t,async ms=>{t+=ms});
    assert(await go());assert(await go());assert.equal(t,11000);
    assert.equal(await reservePut(()=>true),false);
  } finally {process.chdir(cwd);rmSync(root,{recursive:true});}
});
