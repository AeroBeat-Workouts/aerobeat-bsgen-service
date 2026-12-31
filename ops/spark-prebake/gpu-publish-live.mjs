import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {publishEligible} from './gpu-split.mjs';
import {wireFamilyPublisher} from './gpu-stage.mjs';
import {meterQueue} from './pilot-worker.mjs';

// Caller holds the host upload lock across this call and journals the outcome.
// Pass the frozen assignment (not the received pin) and epoch milliseconds.
// A rejection can follow a successful write. Reconcile it; never replay here.
export async function publishOne(dir,row,recipe,start,cutoff,admitPng) {
  const env = process.env;
  assert(env.SPARK === 'd' || env.SPARK === 'a');
  assert.equal(env.GPU_PUBLISH_LIVE, `iq566-${env.SPARK}-GO`);
  assert(env.GPU_FAMILY_TRANSACTION === 'GO' && env.GPU_CHART_PUT_RETRY === 'GO');
  assert(env.CUDA_VISIBLE_DEVICES === '' && env.AWS_MAX_ATTEMPTS === '1');
  assert(env.AWS_PROFILE === 'aerobeat-spark-worker' && env.AWS_REGION === 'us-east-1');
  assert(/^aerobeat-charts-[0-9]{12}$/.test(env.CHART_BUCKET));
  assert.equal(execFileSync('tailscale',['ip','-4'],{encoding:'utf8'}).trim(),
    env.SPARK === 'd' ? '100.106.162.35' : '100.100.104.55');
  assert(Number.isSafeInteger(start) && Number.isSafeInteger(cutoff) && start <= Date.now() && Date.now() < cutoff);
  assert(!existsSync('STOP'));
  assert(row.status === 'eligible' && /^[0-9a-f]{1,16}$/.test(row.mapId) && /^[0-9a-f]{40}$/.test(row.sourceVersionHash));
  const {bsIntermediateKey} = await import('../service/src/domain/identity.js');
  assert.equal(row.intermediateKey,bsIntermediateKey(recipe,{provider:'beatsaver',mapId:row.mapId},row.inputDigest));

  const {sparkStores} = await import('./put-transport.mjs');
  const {createDynamoQueueStore} = await import('../vendor/src/index.js');
  const vendor = createRequire(new URL('../vendor/src/index.js',import.meta.url));
  const {DynamoDBClient} = vendor('@aws-sdk/client-dynamodb');
  const sdk = vendor('@aws-sdk/lib-dynamodb');
  const doc = sdk.DynamoDBDocumentClient.from(new DynamoDBClient({maxAttempts:1}),
    {marshallOptions:{removeUndefinedValues:true}});
  const log = event => console.log(JSON.stringify({time:Date.now(),mapId:row.mapId,...event}));
  const tables = {catalog:'aerobeat-catalog',queue:'aerobeat-queue',takedowns:'aerobeat-takedowns'};
  const stores = await sparkStores({bucket:env.CHART_BUCKET,ensure:false,tables},
    {cpuReadback:true,reconcileCovers:true,currentPin:()=>row,gpuChartPutGo:env.GPU_CHART_PUT_RETRY,journal:log});
  await wireFamilyPublisher(stores,doc,env.GPU_FAMILY_TRANSACTION);
  const metered = meterQueue(doc,sdk,log);
  const queue = createDynamoQueueStore({table:tables.queue,doc:metered});
  let scorePut;
  if (env.SCORE_PUT === 'GO') {
    // Never let score setup fail a publish (he4qe review): log and publish without scores.
    try {
      const {sparkS3Config} = await import('./put-transport.mjs');
      const {createScorePut} = await import('./publish-scores.mjs');
      scorePut = createScorePut(new (vendor('@aws-sdk/client-s3').S3Client)(sparkS3Config()),env.CHART_BUCKET);
    } catch (error) { log({status:'score-setup-failure',reason:String(error?.message ?? error).slice(0,200)}); }
  }
  return publishEligible(dir,{row,recipe,start,cutoff,log,scorePut,
    scheduledPng:admitPng && (async (object,checkLease)=>{
      const {publishPng} = await import('./gpu-png.mjs');
      await publishPng(env.CHART_BUCKET,object,()=>{ admitPng(); checkLease(); },log);
    }),
    catalog:stores.catalog,takedowns:stores.takedowns,blobs:stores.blobs,publishFamily:stores.publishFamily,
    queue:{complete:(id,lease)=>queue.complete(id,lease)},
    update(command) {
      assert(!existsSync('STOP'));
      return metered.send(new sdk.UpdateCommand(command));
    },
    async sourceDetail(id) {
      log({event:'source-check'});
      const response = await fetch(`https://api.beatsaver.com/maps/id/${encodeURIComponent(id)}`,
        {redirect:'error',signal:AbortSignal.timeout(15000)});
      assert.equal(response.status,200);
      return response.json();
    },
  });
}
