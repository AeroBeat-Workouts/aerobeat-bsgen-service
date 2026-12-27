import test from 'node:test';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir,mkdir,readFile,writeFile,symlink} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture} from './gpu-fixture.offline.mjs';
import {stageActive,stageEligible,publishEligible} from './gpu-split.mjs';
import {readReady,writeReady} from './cpu-spool.mjs';
import {publishReplacement} from './gpu-split.mjs';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {saveBase} from './capture-base.mjs';

test('diagnostic capture stops before variants and never creates an uploadable family',async t=>{
  const root=await mkdtemp(join(tmpdir(),'base-only-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const input=await fixture(root,'560f');
  const queued={...input.row,provider:'beatsaver',state:'queued',priority:0,attempts:0,leaseId:null,
    leaseExpiresAt:0,payload:{purpose:'backfill',recipe:input.recipe}};
  let data;
  const result=await stageActive({...input,row:{status:'active',mapId:'560f'},converter:input.deps.converter,
    closed:()=>false,catalog:{getChart:async()=>null},query:async()=>({Items:[queued]})},null,{
      captureBase:value=>{data=value; return saveBase(root,value);},
    });
  assert.equal(result.status,'captured');
  assert.equal(result.inputDigest,input.row.inputDigest);
  assert.deepEqual(await readdir(join(root,'560f',result.packageSha256)),['base.json.gz']);
  assert.equal((await readdir(root)).includes('spool'),false);
  await assert.rejects(saveBase(root,data),{code:'EEXIST'});
  await assert.rejects(saveBase(root,{...data,base:{...data.base,mapId:'7533'}}),assert.AssertionError);
});

test('new BeatSaver job stages all objects without a real lease or publication',async t=>{
  const root=await mkdtemp(join(tmpdir(),'new-family-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const input=await fixture(root), spool=join(root,'spool');
  const stage=args=>stageEligible({...input,...args},spool,{maxBytes:50000000});
  await assert.rejects(stage({row:{...input.row,sourceVersionHash:'b'.repeat(40)}}),assert.AssertionError);
  await assert.rejects(stage({takedowns:{get:async()=>true}}),assert.AssertionError);
  await assert.rejects(stage({createPipeline:({queue})=>({async processNext(){
    await queue.fail(input.row.id,'local','bad audio\nhttps://example.invalid/private').catch(()=>{});
    return {jobId:input.row.id,ok:false,code:'generation_failed'};
  }})}),{message:`Stage ${input.row.mapId}: generation_failed: bad audio [url]`});
  assert.deepEqual(await readdir(root),['source.zip']);
  const candidate={...input,row:{status:'active',mapId:input.row.mapId},converter:input.deps.converter,
    closed:()=>false,catalog:{getChart:async()=>null},query:async()=>({Items:[]})};
  await assert.rejects(stageActive(candidate,spool,{}),/No unique queued job/);
  const queued={...input.row,provider:'beatsaver',state:'queued',priority:0,attempts:0,leaseId:null,
    leaseExpiresAt:0,payload:{purpose:'backfill',recipe:input.recipe}};
  const result=await stageActive({...candidate,query:async()=>({Items:[queued]})},spool,{maxBytes:50000000,maxSongs:1});
  assert.equal(result.status,'staged');
  const family=await readReady(result.dir);
  assert.deepEqual(family.pin,input.row);
  assert.equal(family.records.length,19);
  assert.deepEqual(family.previous,Array(19).fill(null));
  assert.equal(family.objects.length,24);
  assert.equal(family.covers.length,4);
  assert.deepEqual(new Set(family.objects.slice(0,4).map(o=>o.key)),new Set(family.covers.map(c=>c.key)));
  assert.equal((await readdir(root)).includes('blobs'),false);

  const {row,blobs}=input;
  const inbox=join(root,'inbox'), received=join(inbox,`${row.mapId}.ready`);
  const archive=execFileSync('tar',['cf','-',...await readdir(result.dir)],{cwd:result.dir,maxBuffer:50000000});
  execFileSync('python3',['-B','-c',`
import io,sys
from pathlib import Path
from receive_cpu import receive
inbox,song=Path(sys.argv[1]),sys.argv[2]
data=sys.stdin.buffer.read()
try:
    receive(inbox.parent/'cpu',song,io.BytesIO(data))
except ValueError as e:
    assert str(e)=='Unexpected object'
else:
    raise AssertionError('CPU receiver accepted new family')
receive(inbox,song,io.BytesIO(data),new_family=True)
`,inbox,row.mapId],{input:archive});
  assert.deepEqual(await readReady(received),family);
  let leaseId,active=[],claims=0,completed=0,puts=0,checks=0;
  const errors=[];
  const sourceDetail=async()=>({id:row.mapId,versions:[{state:'Published',hash:row.sourceVersionHash}]});
  const run=overrides=>publishEligible(received,{...input,start:0,cutoff:900000,now:()=>1,sourceDetail,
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

test('tempo replacement verifies immutable packages and switches the existing 19 pointers once',async t=>{
  const root=await mkdtemp(join(tmpdir(),'tempo-replace-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const input=await fixture(root), limits={maxBytes:50000000};
  const {dir}=await stageEligible(input,join(root,'old'),limits);
  const archive=await readReady(dir), replacement=await readReady(dir);
  const stored=new Map(archive.objects.map(o=>[o.key,o.body]));
  replacement.previous=archive.records;
  const [base]=replacement.records;
  for (const r of replacement.records) {
    const object=replacement.objects.find(o=>o.key===r.packageBlobKey);
    object.body=gzipSync(Buffer.concat([gunzipSync(object.body),Buffer.from('\n')]));
    r.packageSha256=createHash('sha256').update(object.body).digest('hex');
    object.key=r.manifestBlobKey=r.packageBlobKey=`converted/${r.chartKey}/${r.packageSha256}.json.gz`;
    if (r!==base) r.basePackageSha256=base.packageSha256;
  }
  replacement.baseBlobKey=base.packageBlobKey;
  const staged=await writeReady(join(root,'new'),replacement,limits);
  const inbox=join(root,'repairs'), next=join(inbox,`${base.mapId}.ready`);
  const transfer=execFileSync('tar',['cf','-',...await readdir(staged)],{cwd:staged,maxBuffer:50000000});
  execFileSync('python3',['-B','-c',`
import io,sys,subprocess
from pathlib import Path
from receive_cpu import receive
inbox,song=Path(sys.argv[1]),sys.argv[2]
data=sys.stdin.buffer.read()
try:
    receive(inbox.parent/'ordinary',song,io.BytesIO(data),new_family=True)
except subprocess.CalledProcessError:
    assert not (inbox.parent/'ordinary'/(song+'.ready')).exists()
else:
    raise AssertionError('Replacement admitted as new')
receive(inbox,song,io.BytesIO(data),replacement=True)
`,inbox,base.mapId],{input:transfer,stdio:'pipe'});
  const priorRoot=join(root,'gpu-1933b98'), mapId=base.mapId;
  await mkdir(join(priorRoot,'gpu-journal'),{recursive:true});
  await symlink(join(root,'old'),join(priorRoot,'archive'));
  const cwd=join(root,'runner');
  await mkdir(cwd);
  await symlink(inbox,join(cwd,'tempo-inbox'));
  await mkdir(join(cwd,'tempo-journal'));
  const digest=async d=>(await readFile(join(d,'manifest'),'utf8')).split('\n')[0];
  const events=[{status:'started',mapId,manifest:await digest(dir),pin:archive.pin},
    {status:'switched',mapId},{status:'db-verified',mapId,charts:19}];
  await writeFile(join(priorRoot,'gpu-journal',`${mapId}.jsonl`),events.map(e=>JSON.stringify(e)).join('\n'));
  await writeFile(join(cwd,'assignment.json'),JSON.stringify({mapId,manifest:await digest(next)}));
  const run=mode=>execFileSync(process.execPath,[fileURLToPath(new URL('./tempo-publish.mjs',import.meta.url)),mode,'assignment.json'],
    {cwd,env:{...process.env,TEMPO_REPLACE_GO:''},stdio:'pipe',encoding:'utf8'});
  assert.equal(JSON.parse(run('offline')).status,'offline-checked');
  assert.throws(()=>run('replace'),e=>e.stderr.includes('ERR_ASSERTION'));
  assert.deepEqual(await readdir(join(cwd,'tempo-journal')),[]);
  let active=archive.records, switches=0;
  const replace=overrides=>publishReplacement(next,{archive,checkWindow:()=>{},takedowns:input.takedowns,
    sourceDetail:async()=>({id:base.mapId,versions:[{state:'Published',hash:base.sourceVersionHash}]}),
    catalog:{getChart:async key=>active.find(r=>r.chartKey===key)},
    blobs:{get:async key=>stored.get(key)??null,put:async(key,body)=>{
      assert(!stored.has(key) && key.startsWith('converted/')); stored.set(key,body);
    }},
    publishFamily:async({records,previous})=>{
      assert.deepEqual(previous,archive.records); assert.equal(stored.size,43);
      active=records; switches++;
    },...overrides});
  await assert.rejects(replace({takedowns:{get:async()=>true}}),assert.AssertionError);
  await assert.rejects(replace({catalog:{getChart:async()=>null}}),/inactive_pointer/);
  assert.equal(stored.size,24);
  await assert.rejects(replace({sourceDetail:async()=>({id:base.mapId,versions:[]})}),/Source changed/);
  const wrongPrior={...archive,records:archive.records.map(r=>({...r,packageSha256:'0'.repeat(64)}))};
  await assert.rejects(replace({archive:wrongPrior}),assert.AssertionError);
  const missing=base.rawChartsKey;
  let rawReads=0, rawWrites=0;
  const scratch=new Map(stored);
  await assert.rejects(replace({blobs:{get:async key=>{
    if(key===missing){rawReads++;return null;} return scratch.get(key)??null;
  },put:async(key,body)=>{if(key===missing) rawWrites++; scratch.set(key,body);}}}),/readback mismatch/);
  assert.equal(rawReads,1);
  assert.equal(rawWrites,0);
  assert.equal(switches,0);
  await assert.rejects(replace({publishFamily:async()=>{throw Error('stale pointer');}}),/stale pointer/);
  assert.equal(active,archive.records);
  assert.equal((await replace({})).status,'switched');
  await assert.rejects(replace({}),/inactive_pointer/);
  assert.equal(switches,1);
  for (const o of archive.objects) assert.deepEqual(stored.get(o.key),o.body);
});
