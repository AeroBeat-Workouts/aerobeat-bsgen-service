// Install alongside cpu-worker.mjs under the isolated worker root. One phase
// per directory. Never change checkOnly flags inside this process.
import assert from 'node:assert/strict';
import {openSync, readFileSync, writeSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {prepareCpuFamily} from './cpu-stage.mjs';
import {sparkStores} from './put-transport.mjs';
import {runCpuShard} from './cpu-worker.mjs';
import {intakeWindow} from './pilot-worker.mjs';
import {createBeatSaverProvider} from '../service/src/providers/beatsaver.js';
import {prepareStoredFamily} from '../service/src/pipeline/stored-family.js';
import {converterSourceHash} from '../service/src/pipeline/convert.js';

const [mode, tier] = process.argv.slice(2);
const env = process.env, spark = env.SPARK;
assert(['offline','inspect','repair','stage','upload','family'].includes(mode));
const family = mode === 'family';
const uploading = mode === 'upload' || family;
assert(!uploading || spark === 'd');
assert(family ? tier === 'player' : ['daily','popular','rest'].includes(tier));
assert(env.CUDA_VISIBLE_DEVICES === '' && env.AWS_MAX_ATTEMPTS === '1');
assert(env.AWS_PROFILE === 'aerobeat-spark-worker' && env.AWS_REGION === 'us-east-1');
const source = await converterSourceHash(new URL('../', import.meta.resolve('@aerobeat/web-content-authoring')).pathname);
assert.equal(source, 'web-content-authoring@0.1.0+src.8f8e1bae60f2');
const converter = {converterVersion:'web-content-authoring@0.1.0+src.105a65b55f8c', profileHash:'default'};
execFileSync(env.PYTHON,['-B','-c','from PIL import Image, ImageCms; import shutil; assert shutil.which("ktx")']);
const rows = readFileSync('cpu.jsonl','utf8').trim().split('\n').map(JSON.parse);
const stageOnly = mode === 'stage';
const repair = mode === 'repair' || stageOnly;
const stage = stageOnly ? (await import('./cpu-split.mjs')).stageFamily : undefined;
if (mode === 'offline') {
  await runCpuShard({rows, spark, tier, repair, stopped:()=>true});
  console.log('Offline CPU assignment validated', spark, tier, rows.length);
} else {
  const window = intakeWindow(spark);
  assert(!window.stopped() && env.CPU_LIVE === `xyquq.5-${spark}-${mode}`);
  assert(/^aerobeat-charts-[0-9]{12}$/.test(env.CHART_BUCKET));
  const fd = openSync('cpu-results.jsonl','wx',0o600);
  const audit = openSync('cpu-transport.jsonl','wx',0o600);
  let mapId, counts, activePin;
  function journal(event) {
    if (event.method) counts[event.method]++;
    writeSync(audit, JSON.stringify({time:Date.now(),mapId,...event,counts})+'\n');
  }
  const stores = await sparkStores({bucket:env.CHART_BUCKET,ensure:false,
    tables:{catalog:'aerobeat-catalog',queue:'aerobeat-queue',takedowns:'aerobeat-takedowns'}}, {cpuReadback:true, journal,
      reconcileCovers:uploading || (repair && env.SPARK_COVER_RETRY === '1'), currentPin:()=>activePin});
  const stopped = ()=>window.stopped() || Date.now() >= window.cutoff();
  const log = event=>writeSync(fd, JSON.stringify({time:Date.now(),...event,counts})+'\n');
  function begin(pin) {
    mapId = pin.mapId;
    counts = {PUT:0, HEAD:0, GET:0};
    activePin = pin;
  }
  if (uploading) {
    const {exclusiveUpload,uploadShard} = await import('./cpu-upload-worker.mjs');
    const ip = execFileSync('tailscale',['ip','-4'],{encoding:'utf8'}).trim();
    // Both paths hold the same D lock. The player path takes it before claiming.
    async function runUpload() {
      const {createRequire} = await import('node:module');
      const vendor = createRequire(new URL('../vendor/src/index.js', import.meta.url));
      const {DynamoDBClient} = vendor('@aws-sdk/client-dynamodb');
      const {DynamoDBDocumentClient} = vendor('@aws-sdk/lib-dynamodb');
      const {createFamilyPublisher} = await import('../vendor/src/family-transaction.js');
      const doc = DynamoDBDocumentClient.from(new DynamoDBClient({maxAttempts:1}),
        {marshallOptions:{removeUndefinedValues:true}});
      const publishFamily = createFamilyPublisher({doc,catalogTable:'aerobeat-catalog',takedownTable:'aerobeat-takedowns'});
      if (env.SCORE_PUT === 'GO') {
        // Never let score setup fail an upload (he4qe review): journal and continue without scores.
        try {
          const {sparkS3Config} = await import('./put-transport.mjs');
          const {createScorePut} = await import('./publish-scores.mjs');
          stores.scorePut = createScorePut(new (vendor('@aws-sdk/client-s3').S3Client)(sparkS3Config()), env.CHART_BUCKET);
        } catch (error) { journal({event:'score-setup-failure',reason:String(error?.message ?? error).slice(0,200)}); }
      }
      stores.sourceDetail = async id=>{
        journal({event:'source-check'});
        const response = await fetch(`https://api.beatsaver.com/maps/id/${encodeURIComponent(id)}`,
          {redirect:'error',signal:AbortSignal.timeout(15000)});
        assert.equal(response.status,200);
        return response.json();
      };
      if (!family) return uploadShard({rows,tier,stores,publishFamily,begin,log,stopped});
      const {runAssignedFamily} = await import('./player-family.mjs');
      const {createDynamoQueueStore} = await import('../player/vendor/src/index.js');
      const queue = createDynamoQueueStore({doc,table:'aerobeat-queue'});
      await runAssignedFamily({rows,begin,log,ip,queue,stores,publishFamily,stopped,converter,
        provider:createBeatSaverProvider({attempts:1}),prepare:prepareStoredFamily,
        root:'spool',limits:{maxBytes:4 * 1024 ** 3,maxSongs:1}});
    }
    if (family) await runUpload();
    else await exclusiveUpload(ip, '/tmp/aerobeat-cpu-upload.lock', runUpload);
  } else {
    const provider = createBeatSaverProvider({attempts:1});
    const exclude = repair && env.SPARK_PROTOTYPE_SKIP === 'GO'
      ? (await import('./cpu-exclusions.mjs')).exclusionJournal('..') : undefined;
    await runCpuShard({rows, spark, tier, repair, stageOnly, stores, provider, converter, exclude, stopped, log,
      putAttempts:()=>counts.PUT,
      async prepareStoredFamily(args) {
        begin(args.pin);
        try {
          if (stageOnly) return await stage(prepareStoredFamily, args, 'spool', {
            maxBytes:50_000_000_000
          });
          return await prepareCpuFamily(prepareStoredFamily, args, journal);
        }
        finally { activePin = undefined; }
      }});
  }
}
