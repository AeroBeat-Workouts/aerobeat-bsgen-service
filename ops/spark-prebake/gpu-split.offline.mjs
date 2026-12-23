import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture} from './gpu-fixture.offline.mjs';
import {stageEligible} from './gpu-split.mjs';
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
});
