import assert from 'node:assert/strict';
import test from 'node:test';
import {runPartition, intakeWindow, meterQueue} from './pilot-worker.mjs';
import {createRequire} from 'node:module';

test('only a bounded same-host renewal before expiry can extend claims', () => {
  let t = 150000;
  const w = {start: 100, intake: 200, spark: 'b'};
  const {cutoff} = intakeWindow('b', () => w, () => t);
  w.spark = 'a';
  assert.throws(cutoff);
  w.spark = 'b';
  w.intake = 90000;
  assert.throws(cutoff);
  w.intake = 300;
  assert.equal(cutoff(), 300000);
  t = 300000;
  w.intake = 400;
  assert.equal(cutoff(), 300000);
});
// The installed Spark pipeline forwards all pinned worker filters; this branch's
// older API implementation does not. Never weaken keyedClaim to accommodate it.
const sparkTest = process.env.PILOT_PIPELINE ? test : test.skip;
const {createPipeline} = process.env.PILOT_PIPELINE ? await import(process.env.PILOT_PIPELINE) : {};

sparkTest('missing public map resolves once and yields to a late takedown before compute', async () => {
  const events=[], writes=[], failures=[];
  let reads=0, resolves=0, queries=0, stopped=false;
  const args={rows:[{mapId:'abc',status:'missing'}],index:0,start:0,cutoff:Date.now()+60000,
    recipe:{musicalAnalysisVersion:'1.0.0'},deps:{},createPipeline,
    options:{provider:'beatsaver',purpose:'backfill',minPriority:0,maxPriority:0,leaseMs:900000},
    provider:{async resolve(ref){resolves++;return {ref,archiveDigest:'a'.repeat(64),sourceVersionHash:'f'.repeat(40)};}},
    stores:{takedowns:{get:async()=>++reads===2?{}:null},catalog:{getChart:async()=>null},blobs:{},
      queue:{fail:async(id,lease)=>failures.push([id,lease])}},
    missing:{bsIntermediateKey:()=> 'b'.repeat(64),chartKey:()=> 'c'.repeat(64),reserve:async()=>true,
      query:async()=>{queries++;return {Items:writes.map(({id})=>({id}))};},
      put:async cmd=>{writes.push(cmd.Item);return {ConsumedCapacity:{CapacityUnits:4}};}},
    stopped:()=>stopped,stop:()=>{stopped=true;},log:e=>events.push(e)};
  await runPartition(args);
  assert.deepEqual([resolves,queries,writes.length,reads,stopped],[1,2,1,2,false]);
  assert.deepEqual(failures,[[writes[0].id,writes[0].leaseId]]);
  assert.equal(events.at(-1).code,'taken_down');
  args.stores.catalog.getChart=async()=>({});
  await runPartition(args);
  assert.equal(events.at(-1).endpoint,'base_present');
  args.stores.catalog.getChart=async()=>null;
  args.missing.query=async()=>({Items:[]});
  args.missing.put=async()=>{throw new Error('ambiguous');};
  await assert.rejects(runPartition(args),/ambiguous/);
  assert(stopped);
});

sparkTest('metered vendor completion and failure pass consistent reads and measure only updates', async () => {
  const {createDynamoQueueStore} = await import('../vendor/src/index.js');
  const sdk = createRequire(new URL('../vendor/src/index.js', import.meta.url))('@aws-sdk/lib-dynamodb');
  const calls=[], logs=[];
  const doc = meterQueue({async send(cmd) {
    assert.equal(cmd.input.Key.id,'job');
    if (cmd instanceof sdk.GetCommand) {
      assert.equal(cmd.input.ConsistentRead,true);
      calls.push('get'); return {Item:{id:'job'}};
    }
    assert(cmd instanceof sdk.UpdateCommand);
    assert.equal(cmd.input.ReturnConsumedCapacity,'INDEXES');
    assert.equal(cmd.input.ExpressionAttributeValues[':mine'],'lease');
    calls.push(cmd.input.ExpressionAttributeValues[':done'] ?? cmd.input.ExpressionAttributeValues[':f']);
    return {ConsumedCapacity:{CapacityUnits:3}};
  }},sdk,e=>logs.push(e.writeUnits));
  const queue=createDynamoQueueStore({table:'offline',doc});
  await queue.complete('job','lease');
  await queue.fail('job','lease','held');
  assert.deepEqual(calls,['get','done','get','failed']);
  assert.deepEqual(logs,[3,3]);
});

async function inject(message, {failWrite = false, pipeline = createPipeline, centerStop = false, methods={}, onStop=()=>{}} = {}) {
  const recipe = {musicalAnalysisVersion: '1.0.0'};
  const rows = Array.from({length: 5}, (_, i) => ({id: `job${i}`, status: 'eligible',
    mapId: `${i}`, inputDigest: 'digest', intermediateKey: `key${i}`}));
  const events = [], claims = [], failures = [];
  let stopped = false;
  await runPartition({rows, index: 0, start: 0, cutoff: Date.now() + 60000, recipe,
    options: {provider: 'beatsaver', purpose: 'backfill', minPriority: 0, maxPriority: 0, leaseMs: 900000},
    update: async cmd => {
      claims.push(cmd.Key.id);
      if (cmd.Key.id === 'job4') throw Object.assign(new Error(), {name: 'ConditionalCheckFailedException'});
      return {Attributes: {...rows[0], leaseId: cmd.ExpressionAttributeValues[':newLease'],
        attempts: 1, provider: 'beatsaver', payload: {recipe}}};
    },
    stores: {queue: {...methods, async fail(id, lease, error) {
      assert(lease); failures.push([id, error]);
      if (failWrite) throw new Error('write failed');
    }}, blobs: {}, catalog: {async putChart() { throw new Error('write uncertain'); }}, takedowns: {}},
    provider: {async resolve() { throw new Error(message); }},
    deps: {}, createPipeline: pipeline, stopped: () => stopped || (centerStop && claims.length > 0),
    stop: () => { stopped = true; onStop(); },
    ready: () => assert.fail('unverified result'), log: event => events.push(event),
  });
  return {events, claims, failures, stopped};
}

sparkTest('recorded read reset fails one job and continues to next key exactly once', async () => {
  const {events, claims, failures, stopped} = await inject('read ECONNRESET');
  assert.equal(stopped, false);
  assert.deepEqual(claims, ['job0', 'job4']);
  assert.deepEqual(failures, [['job0', 'read ECONNRESET']]);
  assert.deepEqual(events.map(e => e.status), ['attempt', 'endpoint-error', 'failed', 'attempt', 'skipped']);
  assert.deepEqual(events[1], {i: 0, status: 'endpoint-error', endpoint: 'beatsaver.resolve', error: 'ECONNRESET'});
});

sparkTest('unconfirmed failure write still stops intake', async () => {
  const {events, claims, stopped} = await inject('read ECONNRESET', {failWrite: true});
  assert(stopped);
  assert.deepEqual(claims, ['job0']);
  assert(events.some(e => e.endpoint === 'dynamodb.queue.fail'));
});

sparkTest('confirmed non-reset provider failure holds one key and logs only its endpoint', async () => {
  const {events, claims, stopped} = await inject('unexpected sensitive text');
  assert.equal(stopped, false);
  assert.deepEqual(claims, ['job0', 'job4']);
  assert.equal(events.find(e => e.held)?.endpoint, 'beatsaver.resolve');
  assert(!JSON.stringify(events).includes('sensitive'));
});

for (const operation of ['heartbeat','complete']) {
  test(`uncertain ${operation} stops before pipeline returns and prevents repeated mutation`, async () => {
    let immediate=false, sends=0;
    const result=await inject('', {onStop:()=>{immediate=true;},
      methods:{async [operation](){sends++; throw new Error('uncertain');}},
      pipeline:({queue})=>({async processNext(options){
        const {id,leaseId}=await queue.claim(options);
        await assert.rejects(queue[operation](id,leaseId),/uncertain/);
        assert(immediate);
        if(operation==='heartbeat') await queue.heartbeat(id,900000);
        else await queue.fail(id,leaseId,'failed').catch(()=>{});
        return {jobId:id,ok:false,code:'generation_failed'};
      }})});
    assert.equal(result.events.at(-1).endpoint,`dynamodb.queue.${operation}`);
    assert.equal(sends,1);
    assert.deepEqual(result.failures,[]);
    assert.deepEqual(result.claims,['job0']);
  });
}

// Exercise the worker boundary even without the installed Spark module. Reproduce
// the two nested catches in runClaimed/processNext, including swallowed rejections.
function nestedFailure({code = 'generation_failed', write = false, wrongLease = false} = {}) {
  return ({queue, catalog}) => ({async processNext(options) {
    const job = await queue.claim(options);
    if (!job) return null;
    if (write) await catalog.putChart({}).catch(() => {});
    const fail = () => queue.fail(job.id, wrongLease ? 'other' : job.leaseId, 'failed').catch(() => {});
    await fail();
    await fail();
    return {jobId: job.id, ok: false, code};
  }});
}

test('nested failure writes once, advances past a held job and skips claim conflict', async () => {
  const result = await inject('', {pipeline: nestedFailure({code: 'provider_unavailable'})});
  assert.equal(result.stopped, false);
  assert.deepEqual(result.claims, ['job0', 'job4']);
  assert.deepEqual(result.failures, [['job0', 'failed']]);
  assert.equal(result.events.at(-1).status, 'skipped');
});

for (const [name, opts] of Object.entries({
  'ambiguous catalog write': {write: true}, 'unconfirmed failure': {failWrite: true},
  'wrong lease': {wrongLease: true}, 'input integrity': {code: 'input_stale'},
})) {
  test(`${name} stops intake without retry`, async () => {
    const result = await inject('', {pipeline: nestedFailure(opts), failWrite: opts.failWrite});
    assert(result.stopped);
    assert.deepEqual(result.claims, ['job0']);
    assert.equal(result.failures.length, opts.wrongLease ? 0 : 1);
  });
}

test('Center stop prevents the next claim after a confirmed failure', async () => {
  const result = await inject('', {pipeline: nestedFailure(), centerStop: true});
  assert.equal(result.stopped, false);
  assert.deepEqual(result.claims, ['job0']);
});
