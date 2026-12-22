import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runCpuShard} from './cpu-worker.mjs';
import {exclusionJournal} from './cpu-exclusions.mjs';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const mismatch = 'Musical variants require valid unchanged authored package hashes: package[0]: prototype_content_hash_mismatch, hash mismatch';
function mismatchCase() {
  const {options, events, calls} = setup();
  options.repair = true;
  for (const row of options.rows) row.pin.checkOnly = false;
  options.putAttempts = () => 0;
  options.exclude = () => { calls.push('flush'); return 1; };
  options.stores.catalog.getChart = async key => ({...options.rows[0].pin, packageBlobKey:`converted/${key}.json.gz`});
  options.prepareStoredFamily = async ({pin,stores}) => {
    calls.push(pin.mapId);
    if (pin.mapId === 'b') throw new Error('Taken down');
    await stores.catalog.getChart(pin.chartKey);
    throw new TypeError(mismatch);
  };
  return {options,events,calls};
}

test('exact pinned prototype exclusion flushes before next row; count survives reopening',async t=>{
  const dir = mkdtempSync(join(tmpdir(),'exclusions-'));
  t.after(()=>rmSync(dir,{recursive:true}));
  for (const expected of [1,2]) {
    const {options,events,calls} = mismatchCase();
    const flush = exclusionJournal(dir);
    options.exclude = async event => {
      const total = flush(event);
      await Promise.resolve();
      calls.push('flush');
      return total;
    };
    await runCpuShard(options);
    assert.deepEqual(calls,['a','flush','b']);
    assert.equal(events[0].total,expected);
    const last = JSON.parse(readFileSync(join(dir,'prototype-exclusions.jsonl'),'utf8').trim().split('\n').at(-1));
    assert.equal(last.errorReason,'prototype_content_hash_mismatch');
    assert.deepEqual(last.pin,options.rows[0].pin);
    assert.equal(last.total,expected);
  }
});

test('near match, stale pin, attempted mutation, failed journal or missing transport counter stop',async()=>{
  for (const kind of ['suffix','flow','wrong class','pin','catalog','cover','blob','retry','journal','counter']) {
    const {options,calls} = mismatchCase();
    const prepare = options.prepareStoredFamily;
    if (kind==='pin') options.stores.catalog.getChart=async()=>null;
    if (kind==='retry') options.putAttempts=()=>2;
    if (kind==='counter') delete options.putAttempts;
    if (kind==='journal') options.exclude=()=>{throw new Error('flush failed')};
    options.stores.catalog.putChart=options.stores.blobs.put=async()=>{};
    options.prepareStoredFamily=async args=>{
      if(kind==='catalog') await args.stores.catalog.putChart({});
      if(kind==='cover'||kind==='blob') await args.stores.blobs.put(kind==='cover'?'playlist-covers/a.ktx2':'converted/a',Buffer.alloc(1));
      try { return await prepare(args); } catch (e) {
        if(kind==='wrong class') throw new Error(mismatch);
        if(kind==='suffix') throw new TypeError(mismatch+'!');
        if(kind==='flow') throw new TypeError(mismatch.replace('prototype','flow'));
        throw e;
      }
    };
    await assert.rejects(runCpuShard(options),kind==='journal'?/flush failed/:/reconciliation/);
    assert.deepEqual(calls,['a'],kind);
  }
});

function setup() {
  const events = [], calls = [];
  const rows = ['a','b'].map(mapId=>({spark:'d',tier:'daily',mapId,
    pin:{mapId,provider:'beatsaver',checkOnly:true,chartKey:mapId.repeat(64),
      sourceVersionHash:mapId.repeat(40),packageSha256:mapId.repeat(64)}}));
  const options = {spark:'d',tier:'daily',rows,log:e=>events.push(e),stopped:()=>false,
    provider:{},stores:{catalog:{},blobs:{},takedowns:{}},
    async prepareStoredFamily({pin,repair}) {
      calls.push(pin.mapId); assert.equal(repair,false); return {needed:18,repaired:0};
    }};
  return {events,calls,options};
}

test('stage reports only pinned local readiness, never an active switch',async()=>{
  for (const kind of ['ok','missing pin','wrong song','wrong status','attempted write']) {
    const {options,events} = mismatchCase();
    options.stageOnly = true;
    options.rows.length = 1;
    options.stores.catalog.putChart = async()=>{};
    options.prepareStoredFamily = async ({pin,stores})=>{
      if (kind !== 'missing pin') await stores.catalog.getChart(pin.chartKey);
      if (kind === 'attempted write') await stores.catalog.putChart({});
      return {status:kind === 'wrong status' ? 'switched' : 'staged',
        mapId:kind === 'wrong song' ? 'b' : pin.mapId, repaired:18};
    };
    if (kind === 'ok') {
      await runCpuShard(options);
      assert.deepEqual(events,[{mapId:'a',status:'staged',repaired:18}]);
    } else {
      await assert.rejects(runCpuShard(options),/reconciliation/);
      assert.equal(events.at(-1).status,'stop',kind);
    }
  }
});

test('rejects mixed authorization and duplicate keys before processing',async()=>{
  const {calls,options}=setup();
  await assert.rejects(runCpuShard({...options,repair:true}));
  options.rows[1].pin.chartKey=options.rows[0].pin.chartKey;
  await assert.rejects(runCpuShard(options));assert.deepEqual(calls,[]);
});

test('logs only endpoint, holds a read reset, continues once',async()=>{
  const {events,calls,options}=setup();const prepare=options.prepareStoredFamily;
  options.stores.blobs.get=async()=>{throw Object.assign(new Error('private'),{code:'ECONNRESET'})};
  options.prepareStoredFamily=async args=>args.pin.mapId==='a'?args.stores.blobs.get('private'):prepare(args);
  await runCpuShard(options);assert.deepEqual(calls,['b']);
  assert.deepEqual(events.map(e=>e.status),['endpoint-error','held','inspected']);
  assert.equal(events[0].endpoint,'s3.get');assert(!JSON.stringify(events).includes('private'));
});

test('reads historical dotted, plain and nested objects but refuses another digest',async()=>{
  const digest='f'.repeat(64);
  for (const suffix of ['', `.${digest}`, `/${digest}`, `.${'e'.repeat(64)}`]) {
    const {options}=setup();
    options.stores.catalog.getChart=async chartKey=>({chartKey,packageSha256:digest,
      packageBlobKey:`converted/${chartKey}${suffix}.json.gz`});
    options.prepareStoredFamily=async({pin,stores})=>stores.catalog.getChart(pin.chartKey);
    if (suffix.startsWith('.e')) await assert.rejects(runCpuShard(options), /reconciliation/);
    else await runCpuShard(options);
  }
});

test('upload errors expose only public keys and scalar diagnostics, never guess socket reuse', async()=>{
  const cover = `playlist-covers/a-${'b'.repeat(40)}.512.ktx2`;
  for (const key of [cover, `${cover}?private`, 'private/audio']) {
    const {events,options}=setup();
    options.repair=true;
    for (const row of options.rows) row.pin.checkOnly=false;
    const failure=Object.assign(new Error('private'),{code:'ECONNRESET',$metadata:{attempts:1,requestId:'private'}});
    options.stores.blobs.put=async()=>{throw failure};
    options.prepareStoredFamily=async({stores})=>stores.blobs.put(key,Buffer.from('private'));
    await assert.rejects(runCpuShard(options), /reconciliation/);
    assert.deepEqual(events.map(e=>e.status),['endpoint-error','stop']);
    assert.equal(events[0].objectKey,key===cover ? cover : null);
    assert.equal(events[0].bytes,7);
    assert.equal(events[0].attempts,1);
    assert.equal(events[0].reusedSocket,null);
    assert(!JSON.stringify(events).includes('private'));
  }
});

test('preparation stops log only a fixed class and site, never exception fields',async()=>{
  const {events,options}=setup();
  const failure=Object.assign(new TypeError('https://private.invalid/?token=secret'),{
    name:'private-account',code:'private-code',stack:'at private (/private/path:1:2)'});
  options.prepareStoredFamily=async()=>{throw failure};
  await assert.rejects(runCpuShard(options),{message:'CPU shard requires reconciliation'});
  assert.deepEqual(events,[{mapId:'a',status:'stop',eligibility:undefined,reason:'integrity-or-unknown',
    errorClass:'TypeError',errorSite:'prepareStoredFamily'}]);
});

test('authored Flow mismatch records only the known comparison and slot, still stops',async()=>{
  const {events,options}=setup();
  options.prepareStoredFamily=async()=>{throw new TypeError('Musical variants require valid unchanged authored package hashes: package[1]: flow_content_hash_mismatch, hash mismatch')};
  await assert.rejects(runCpuShard(options),/reconciliation/);
  assert.deepEqual(events,[{mapId:'a',status:'stop',eligibility:undefined,reason:'integrity-or-unknown',
    errorClass:'TypeError',errorSite:'prepareStoredFamily',errorReason:'flow_content_hash_mismatch',packageIndex:1}]);
});

test('missing cover and eligibility holds keep their original diagnostics and continue',async()=>{
  const {events,options}=setup();
  options.prepareStoredFamily=async({pin})=>{
    throw new Error(pin.mapId==='a'?'Missing verified BeatSaver ZIP for covers':'Taken down');
  };
  await runCpuShard(options);
  assert.deepEqual(events,[{mapId:'a',status:'held',eligibility:undefined,reason:'missing-cover'},
    {mapId:'b',status:'held',eligibility:'takedown',reason:'ineligible'}]);
});

test('ambiguous writes and failed active readback stop the shard',async()=>{
  for(const write of [true,false]) {
    const {events,options}=setup();options.repair=true;
    for(const row of options.rows)row.pin.checkOnly=false;
    options.stores.catalog.putChart=async()=>{throw new Error('unknown write result')};
    options.prepareStoredFamily=async({stores})=>write?stores.catalog.putChart({}):{selected:[]};
    await assert.rejects(runCpuShard(options),/reconciliation/);
    assert.deepEqual(events.at(-1),{mapId:'a',status:'stop',eligibility:undefined,
      ...(write ? {reason:'endpoint'} : {reason:'integrity-or-unknown',errorClass:'Error',errorSite:'readActiveFamily'})});
    assert(events.every(e=>e.mapId==='a'));
  }
});
