// Run in an isolated candidate alongside the existing CPU integration fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {harness,ref,recipe} from './fixture.mjs';
import {prepareStoredFamily} from '../service/src/pipeline/stored-family.js';
import {stageFamily,uploadReady} from './cpu-split.mjs';
import {createFamilyPublisher} from './vendor/src/family-transaction.js';

test('real CPU baker stages 18 selections and covers before transaction dispatch',async t=>{
  const {pipeline,catalog,blobs,audio}=await harness(t);
  await pipeline.submit(ref,recipe,{purpose:'backfill',priority:0});
  const {record,selected,covers}=await pipeline.processNext();
  const pin=JSON.parse(JSON.stringify({...record,checkOnly:false}));
  for(const row of selected) await catalog.putChart({...row,variantHeuristicVersion:'1.2.8'});
  for(const cover of covers) await blobs.delete(cover.key);
  const root=await mkdtemp(join(tmpdir(),'stage-real-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const stores={catalog,blobs,takedowns:{get:async()=>null},
    sourceDetail:async id=>({id,versions:[{state:'Published',hash:pin.sourceVersionHash}]})};
  const provider={resolve:async()=>({sourceVersionHash:pin.sourceVersionHash,archiveDigest:pin.inputDigest}),
    audio:async()=>({path:audio,dispose:async()=>{}})};
  const staged=await stageFamily(prepareStoredFamily,{pin,stores,provider,repair:true,
    converter:{converterVersion:'fixture-v1',profileHash:'p'}},root,{maxBytes:64000000,maxSongs:1});
  assert.equal(staged.repaired,18);
  for(const c of covers) assert.equal(await blobs.get(c.key),null);
  let transactions=0, commit=false;
  const doc={config:{maxAttempts:1},async send(command){
    if (command.constructor.name==='TransactGetCommand') {
      const Responses=[];
      for(const {Get} of command.input.TransactItems) Responses.push(Get.TableName==='catalog'
        ? {Item:await catalog.getChart(Get.Key.chartKey)} : {});
      return {Responses};
    }
    assert.equal(command.constructor.name,'TransactWriteCommand');
    const items=command.input.TransactItems;
    assert.equal(items.filter(i=>i.Put).length,18);
    assert.equal(items.filter(i=>i.ConditionCheck).length,3);
    for(const row of selected) assert.equal((await catalog.getChart(row.chartKey)).variantHeuristicVersion,'1.2.8');
    for(const c of covers) assert.ok(await blobs.get(c.key));
    const check=items.find(i=>i.ConditionCheck?.TableName==='catalog').ConditionCheck;
    assert.match(check.ConditionExpression,/sourceVersionHash = :source AND packageBlobKey = :blob/);
    assert.equal(check.ExpressionAttributeValues[':source'],pin.sourceVersionHash);
    if (!commit) throw Error('unconfirmed');
    for(const {Put} of items) if(Put) await catalog.putChart(Put.Item);
    transactions++;
    throw Error('lost response');
  }};
  const publish=createFamilyPublisher({doc,catalogTable:'catalog',takedownTable:'takedowns'});
  await assert.rejects(uploadReady(staged.dir,stores,publish,pin),/unconfirmed/);
  commit=true;
  assert.equal((await uploadReady(staged.dir,stores,publish,pin)).status,'switched');
  assert.equal(transactions,1);
});
