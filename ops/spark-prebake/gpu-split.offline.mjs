import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture} from './gpu-fixture.offline.mjs';
import {stageEligible,publishEligible} from './gpu-split.mjs';
import {readReady} from './cpu-spool.mjs';

test('new BeatSaver job stages all objects without a real lease or publication',async t=>{
  const root=await mkdtemp(join(tmpdir(),'new-family-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const input=await fixture(root), spool=join(root,'spool');
  const stage=args=>stageEligible({...input,...args},spool,{maxBytes:50000000});
  await assert.rejects(stage({row:{...input.row,sourceVersionHash:'b'.repeat(40)}}),assert.AssertionError);
  await assert.rejects(stage({takedowns:{get:async()=>true}}),assert.AssertionError);
  assert.deepEqual(await readdir(root),['source.zip']);
  const result=await stage({});
  assert.equal(result.status,'staged');
  const family=await readReady(result.dir);
  assert.deepEqual(family.pin,input.row);
  assert.equal(family.records.length,19);
  assert.deepEqual(family.previous,Array(19).fill(null));
  assert.equal(family.objects.length,24);
  assert.equal(family.covers.length,4);
  assert.equal((await readdir(root)).includes('blobs'),false);

  const {row,blobs}=input;
  let leaseId,active=[],claims=0,completed=0,puts=0,checks=0;
  const errors=[];
  const sourceDetail=async()=>({id:row.mapId,versions:[{state:'Published',hash:row.sourceVersionHash}]});
  const run=overrides=>publishEligible(result.dir,{...input,start:0,cutoff:900000,now:()=>1,sourceDetail,
    async update({Key,ExpressionAttributeValues:v}) {
      assert.equal(Key.id,row.id);
      claims++;
      leaseId=v[':newLease'];
      return {Attributes:{id:row.id,attempts:1,leaseId,leaseExpiresAt:v[':end']}};
    },
    catalog:{async getChart(key){
      if (active.length) checks++;
      return active.find(r=>r.chartKey===key)??null;
    }},
    blobs:{...blobs,async put(...args){
      await blobs.put(...args);
      if (++puts===1) throw Error('lost acknowledgment');
    }},log:event=>errors.push(event),
    async publishFamily({records,previous}) {
      assert.equal(puts,24);
      assert.deepEqual(previous,Array(19).fill(null));
      active=records;
    },
    queue:{async complete(id,lease){
      assert.equal(id,row.id); assert.equal(lease,leaseId);
      assert.equal(checks,19); completed++;
    }},...overrides});
  await assert.rejects(run({sourceDetail:async()=>null}),/Source changed/);
  assert.equal(claims,0);
  const conflict=async()=>{throw Object.assign(Error(),{name:'ConditionalCheckFailedException'});};
  assert.equal((await run({update:conflict})).status,'unclaimed');
  assert.equal(puts,0);
  await assert.rejects(run({publishFamily:async()=>{throw Error('uncertain transaction');}}),/uncertain transaction/);
  assert.equal(claims,1); assert.equal(completed,0); assert.equal(puts,24);
  assert.deepEqual(errors.map(e=>e.operation),['put']);
  await assert.rejects(run({publishFamily:async()=>{}}),/inactive_pointer/);
  assert.equal(completed,0);
  assert.equal((await run({})).status,'switched');
  assert.equal(puts,24); assert.equal(completed,1);
});
