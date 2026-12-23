// Install in a fresh run directory beneath the isolated worker root.
import assert from 'node:assert/strict';
import {appendFileSync, existsSync, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {intakeWindow, runPartition, meterQueue} from './pilot-worker.mjs';
import {sparkStores} from './put-transport.mjs';
import {createDynamoQueueStore} from '../vendor/src/index.js';
import {workerProcessOptions} from '../vendor/src/worker-options.js';
import {createPipeline} from '../service/src/pipeline/generate.js';
import {normalizeRecipe, bsIntermediateKey, chartKey, converterFingerprint} from '../service/src/domain/identity.js';
import {createBeatSaverProvider} from '../service/src/providers/beatsaver.js';
import {createLocalComputeRunner} from '../service/src/local/compute-runner.js';
import {createAeroBeatGate} from '../service/src/pipeline/beatsaver-gate.js';
import {converterSourceHash} from '../service/src/pipeline/convert.js';

const env = process.env, index = Number(process.argv[2]), offline = process.argv[3] === 'offline';
const spark = env.SPARK;
assert(['a','b','c','d'].includes(spark) && [0,1,2,3].includes(index));
assert(env.WORKER_POOL === 'spark' && env.NO_SHUTDOWN === '1' && env.AWS_MAX_ATTEMPTS === '1');
assert(env.AWS_PROFILE === 'aerobeat-spark-worker' && env.AWS_REGION === 'us-east-1');
const options = workerProcessOptions(env);
const analyzerPath = new URL('../musical_analysis.py', import.meta.url).pathname;
execFileSync(env.PYTHON, ['-B','-c',"import runpy,sys,numpy,soundfile; assert callable(runpy.run_path(sys.argv[1])['analyze_audio'])",analyzerPath]);
const compute = createLocalComputeRunner({bsgenRoot:env.BSGEN_ROOT, python:env.PYTHON, device:offline?'cpu':'cuda', analyzerPath});
const weights = await compute.weightsHash();
assert.equal(weights, '9616d0e03c4e370e68a45b9d247322a814e54dc9d121a448c67b0dc7198f235c');
assert.equal(await compute.version(), '1.5.3');
const recipe = normalizeRecipe({musicalAnalysisVersion:'1.0.0', bsgenVersion:'1.5.3', weightsHash:weights});
// Source hash pins the running authoring code. The API's configured converter
// namespace determines lookup keys; swapping it here alone makes every GET miss.
const source = await converterSourceHash(new URL('../', import.meta.resolve('@aerobeat/web-content-authoring')).pathname);
assert.equal(source, 'web-content-authoring@0.1.0+src.8f8e1bae60f2');
const converter = {converterVersion:'web-content-authoring@0.1.0+src.105a65b55f8c', profileHash:'default'};
console.log(JSON.stringify({source, namespace:converter.converterVersion}));
const require = createRequire(new URL('../vendor/src/index.js', import.meta.url));
const {DynamoDBClient} = require('@aws-sdk/client-dynamodb');
const {DynamoDBDocumentClient,UpdateCommand,QueryCommand,PutCommand} = require('@aws-sdk/lib-dynamodb');
const gate = createAeroBeatGate({vendorRepoPath:env.VENDOR_REPO});
const provider = createBeatSaverProvider({attempts: 1});
const stageBatch = existsSync('stage-batch') || env.IQ566_STAGE_BATCH !== undefined;
if (offline && !stageBatch && !existsSync('eligible.jsonl')) {
  console.log('Offline dependencies passed; manifest not present');
  process.exit(0);
}
const rows = readFileSync('eligible.jsonl','utf8').trim().split('\n').map(x=>JSON.parse(x));
const ids = JSON.parse(readFileSync('assigned.json','utf8'));
assert.equal(ids.spark, spark);
assert.deepEqual(rows.map(r=>r.mapId), ids.mapIds);
const existing = rows.filter(row=>row.status==='eligible');
assert.equal(new Set(ids.mapIds).size,rows.length);
for (const key of ['id','intermediateKey']) assert.equal(new Set(existing.map(r=>r[key])).size, existing.length);
for (const row of rows) {
  assert(/^[0-9a-f]{1,16}$/.test(row.mapId));
  if (row.status==='missing' || row.status==='active') {
    assert(Object.keys(row).every(k=>['status','mapId','sourceVersionHash'].includes(k)));
    assert(row.sourceVersionHash == null || /^[a-f0-9]{40}$/.test(row.sourceVersionHash));
    continue;
  }
  assert(row.status==='eligible' && row.id && row.inputDigest);
  assert.equal(row.intermediateKey, bsIntermediateKey(recipe,{provider:'beatsaver',mapId:row.mapId},row.inputDigest));
}
const stageOne = existsSync('stage-one');
if (stageBatch) {
  assert(!stageOne && env.IQ566_STAGE_ONE === undefined && index === 0);
  assert(['a','c','d'].includes(spark) && env.IQ566_STAGE_BATCH === spark && readFileSync('stage-batch','utf8').trim() === spark);
  assert(!existsSync('pilot-0.jsonl') && !existsSync('spool'));
  assert(rows.length && rows.every(row=>row.status === 'active'));
  assert(!env.GPU_FAMILY_TRANSACTION && !env.GPU_CHART_PUT_RETRY && !env.GPU_PUBLISH_LIVE);
} else if (stageOne || env.IQ566_STAGE_ONE !== undefined) {
  assert(stageOne && env.IQ566_STAGE_ONE === 'a' && spark === 'a' && index === 0);
  assert(rows.length === 1 && rows[0].status === 'active' && readFileSync('stage-one','utf8').trim() === rows[0].mapId);
  assert(!env.GPU_FAMILY_TRANSACTION && !env.GPU_CHART_PUT_RETRY && !env.GPU_PUBLISH_LIVE);
}
const capture = existsSync('capture-juep5');
if (capture) {
  assert(stageBatch && spark === 'd');
  assert.deepEqual(ids.mapIds,['560f','6e83']);
}
if (offline) { console.log('Offline manifest passed', rows.length); process.exit(0); }
assert(env.PILOT_LIVE === `xyquq.5-${spark}` && env.CUDA_VISIBLE_DEVICES === '0');
const window = intakeWindow(spark);
assert(!window.stopped());
const stores = await sparkStores({bucket:env.CHART_BUCKET,ensure:false,tables:{catalog:'aerobeat-catalog',queue:'aerobeat-queue',takedowns:'aerobeat-takedowns'}},
  {gpuChartPutGo:env.GPU_CHART_PUT_RETRY});
const deps = {compute,gate,workDir:`${process.cwd()}/scratch-${index}`,converter,
  versions:{stable:{version:'1.5.3',weightsHash:weights},preview:null,legacy:null}};
const doc = DynamoDBDocumentClient.from(new DynamoDBClient({maxAttempts:1}),{marshallOptions:{removeUndefinedValues:true}});
if (stageOne || stageBatch) {
  const {stageActive} = await import('./gpu-split.mjs');
  const closed = ()=>window.stopped() || Date.now()>=window.cutoff();
  const stage = row=>stageActive({row,recipe,options,provider,deps,createPipeline,converter,
    catalog:stores.catalog,query:cmd=>doc.send(new QueryCommand(cmd)),closed,
    takedowns:stores.takedowns},capture ? null : 'spool',capture ? {
      captureBase:async data=>{
        const {saveBase} = await import('./capture-base.mjs');
        return saveBase(`${env.HOME}/aerobeat-prebake/juep5/inputs`,data);
      },
    } : {maxBytes:50_000_000_000,maxSongs:rows.length});
  let first = true;
  const record = result=>{
    writeFileSync('pilot-0.jsonl',JSON.stringify(result)+'\n',{flag:first?'wx':'a',flush:true,mode:0o600});
    if (first && result.status === (capture ? 'captured' : 'staged')) writeFileSync('first-ok',String(Date.now()),{flag:'wx'});
    first = false;
  };
  if (stageBatch) {
    const {stageBatchRows} = await import('./stage-batch.mjs');
    await stageBatchRows(rows,closed,stage,record);
  } else record(await stage(rows[0]));
  process.exit(0);
}
const {wireFamilyPublisher} = await import('./gpu-stage.mjs');
await wireFamilyPublisher(stores, doc, env.GPU_FAMILY_TRANSACTION);
const log = event=>appendFileSync(`pilot-${index}.jsonl`,JSON.stringify({time:Date.now(),...event})+'\n',{mode:0o600});
const metered = meterQueue(doc, require('@aws-sdk/lib-dynamodb'), log);
stores.queue = createDynamoQueueStore({table:'aerobeat-queue',doc:metered});
await runPartition({rows,index,recipe,update:cmd=>metered.send(new UpdateCommand(cmd)),...window,options,stores,provider,createPipeline,log,
  missing:{bsIntermediateKey,chartKey:key=>chartKey(key,converterFingerprint(converter)),
    query:cmd=>doc.send(new QueryCommand(cmd)),put:cmd=>doc.send(new PutCommand(cmd))},
  deps:{compute,gate,workDir:`${process.cwd()}/scratch-${index}`,converter,
    versions:{stable:{version:'1.5.3',weightsHash:weights},preview:null,legacy:null}},
  // A partition fault closes this worker only. STOP remains a host-wide drain.
  stopped:()=>process.exitCode===1 || window.stopped(),
  stop:()=>{process.exitCode=1},
  ready:()=>{if(!existsSync('first-ok'))writeFileSync('first-ok',String(Date.now()),{flag:'wx'})},
});
