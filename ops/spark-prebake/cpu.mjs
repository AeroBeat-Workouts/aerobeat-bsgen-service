// Install alongside cpu-worker.mjs under the isolated worker root. One phase
// per directory. Never change checkOnly flags inside this process.
import assert from 'node:assert/strict';
import {openSync, readFileSync, writeSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {sparkS3Config} from './put-transport.mjs';
import {runCpuShard} from './cpu-worker.mjs';
import {intakeWindow} from './pilot-worker.mjs';
import {createAwsStores} from '../vendor/src/index.js';
import {createBeatSaverProvider} from '../service/src/providers/beatsaver.js';
import {prepareStoredFamily} from '../service/src/pipeline/stored-family.js';
import {converterSourceHash} from '../service/src/pipeline/convert.js';

const [mode, tier] = process.argv.slice(2);
const env = process.env, spark = env.SPARK;
assert(['offline','inspect','repair'].includes(mode));
assert(['daily','popular','rest'].includes(tier));
assert(env.CUDA_VISIBLE_DEVICES === '' && env.AWS_MAX_ATTEMPTS === '1');
assert(env.AWS_PROFILE === 'aerobeat-spark-worker' && env.AWS_REGION === 'us-east-1');
const source = await converterSourceHash(new URL('../', import.meta.resolve('@aerobeat/web-content-authoring')).pathname);
assert.equal(source, 'web-content-authoring@0.1.0+src.8f8e1bae60f2');
const converter = {converterVersion:'web-content-authoring@0.1.0+src.105a65b55f8c', profileHash:'default'};
execFileSync(env.PYTHON,['-B','-c','from PIL import Image, ImageCms; import shutil; assert shutil.which("ktx")']);
const rows = readFileSync('cpu.jsonl','utf8').trim().split('\n').map(JSON.parse);
const repair = mode === 'repair';
if (mode === 'offline') {
  await runCpuShard({rows, spark, tier, repair, stopped:()=>true});
  console.log('Offline CPU assignment validated', spark, tier, rows.length);
} else {
  const window = intakeWindow(spark);
  assert(!window.stopped() && env.CPU_LIVE === `xyquq.5-${spark}-${mode}`);
  assert(/^aerobeat-charts-[0-9]{12}$/.test(env.CHART_BUCKET));
  const fd = openSync('cpu-results.jsonl','wx',0o600);
  const stores = await createAwsStores({bucket:env.CHART_BUCKET,ensure:false,s3:sparkS3Config(),
    tables:{catalog:'aerobeat-catalog',queue:'aerobeat-queue',takedowns:'aerobeat-takedowns'}});
  const provider = createBeatSaverProvider({attempts:1});
  await runCpuShard({rows, spark, tier, repair, stores, provider, converter, prepareStoredFamily,
    stopped:()=>window.stopped() || Date.now() >= window.cutoff(),
    log:event=>writeSync(fd, JSON.stringify({time:Date.now(),...event})+'\n')});
}
