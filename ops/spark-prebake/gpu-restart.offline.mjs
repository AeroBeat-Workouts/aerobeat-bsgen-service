import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {saveStage} from './gpu-stage.mjs';
import {fixture} from './gpu-fixture.offline.mjs';
import {runPartition} from './pilot-worker.mjs';
import {createFamilyPublisher} from '../vendor/src/family-transaction.js';

const read = path=>JSON.parse(readFileSync(path));
const save = (path,value)=>writeFileSync(path,JSON.stringify(value),{flush:true});
async function worker(root,phase) {
  const {row,recipe,options,provider,deps,createPipeline,blobs,catalog,takedowns}=await fixture(root);
  const q=join(root,'queue'), c=join(root,'catalog.json'), pin=join(root,'stage-0.json');
  const kill=point=>{if(phase===point)process.kill(process.pid,'SIGKILL')};
  const restart=phase==='restart';
  if (!restart) save(q,{...row,provider:'beatsaver',state:'queued',attempts:0,priority:0,leaseId:null,leaseExpiresAt:0,payload:{recipe,purpose:'backfill'}});
  const expiredLease=read(q);
  if (restart) Date.now=()=>expiredLease.leaseExpiresAt+1;
  const update=async cmd=>{
    const job=read(q), v=cmd.ExpressionAttributeValues;
    assert.equal(cmd.Key.id,job.id);
    for(const condition of cmd.ConditionExpression.split(' AND ')) {
      const [key,value]=condition.split(' = ');
      assert.deepEqual(key.split('.').reduce((x,k)=>x[cmd.ExpressionAttributeNames[k]],job),v[value]);
    }
    Object.assign(job,{leaseId:v[':newLease'],leaseExpiresAt:v[':end'],state:'leased',attempts:job.attempts+1});
    save(q,job);return {Attributes:job};
  };
  const doc={async send({input:{TransactItems:items}}){
    if(items[0].Get) {
      kill('lost');
      return {Responses:items.map(({Get})=>({Item:read(c).find(r=>r.chartKey===Get.Key.chartKey)}))};
    }
    assert.deepEqual(read(c),[]);
    const puts=items.filter(x=>x.Put).map(x=>x.Put.Item);assert.equal(puts.length,19);
    save(c+'.pending',puts);kill('during');renameSync(c+'.pending',c);kill('after');
    if(phase==='lost')throw Object.assign(Error('lost response'),{code:'ECONNRESET'});
    return {};
  }};
  const publish=createFamilyPublisher({doc,catalogTable:'catalog',takedownTable:'takedown'});
  if (restart) {
    const saved=read(pin);
    for (const key of ['id','leaseId','mapId','inputDigest','intermediateKey']) assert.equal(saved[key], expiredLease[key]);
    assert.equal(saved.sourceVersionHash,saved.records[0].sourceVersionHash);
  }
  const publishFamily=async input=>{if(!restart) assert.equal(read(pin).records.length,19);kill('before');await publish(input);kill('ack')};
  const queue={async complete(id,lease){const j=read(q);assert.equal(j.id,id);assert.equal(j.leaseId,lease);assert.equal(j.state,'leased');assert.equal(read(c).length,19);save(q,{...j,state:'done'})},async fail(id,lease,message){console.error(message);throw Error(message)},async heartbeat(){}};
  let n=0,ready=false;
  const put=blobs.put;
  blobs.put=async (key,...rest)=>{const result=await put(key,...rest);if(key.split('/').length===3&&key.startsWith('converted/')&&++n===9)kill('upload');return result};
  await runPartition({rows:[row],index:0,recipe,options,provider,deps,createPipeline,update,start:0,cutoff:Date.now()+60000,
    recovery:restart?{expiredLease,records:read(pin).records,archive:()=>readFileSync(join(root,'source.zip'))}:undefined,
    stores:{queue,catalog,takedowns,blobs,publishFamily,checkpoint:saveStage.bind(null,root)},stopped:()=>false,stop:()=>{},ready:()=>{ready=true},log:console.log});
  assert(ready);assert.equal(read(q).state,'done');assert.equal(read(q).attempts,2);
  const records=read(c); assert.equal(records.length,19);
  for(const r of records)assert.equal(createHash('sha256').update(await blobs.get(r.packageBlobKey)).digest('hex'),r.packageSha256);
}
if(process.argv[2]==='worker')await worker(process.argv[3],process.argv[4]);
else for(const phase of ['upload','before','during','after','lost','ack'])test(`queue restart after ${phase}`,t=>{
  const root=mkdtempSync(join(tmpdir(),'queue-restart-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
  const c=join(root,'catalog.json');save(c,[]);
  const run=p=>spawnSync(process.execPath,[process.argv[1],'worker',root,p],{encoding:'utf8',timeout:120000});
  const first=run(phase);assert.equal(first.signal,'SIGKILL',first.stdout+first.stderr);
  assert.equal(read(join(root,'queue')).state,'leased');
  const original=read(c);assert.equal(original.length,['after','lost','ack'].includes(phase)?19:0);
  const second=run('restart');assert.equal(second.status,0,second.stdout+second.stderr);
  if(original.length)assert.deepEqual(read(c),original);
});
