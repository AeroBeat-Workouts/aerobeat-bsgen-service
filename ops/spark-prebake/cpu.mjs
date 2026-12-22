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
assert(['offline','inspect','repair','stage'].includes(mode));
assert(['daily','popular','rest'].includes(tier));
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
      reconcileCovers:repair && env.SPARK_COVER_RETRY === '1', currentPin:()=>activePin});
  const provider = createBeatSaverProvider({attempts:1});
  const exclude = repair && env.SPARK_PROTOTYPE_SKIP === 'GO'
    ? (await import('./cpu-exclusions.mjs')).exclusionJournal('..') : undefined;
  await runCpuShard({rows, spark, tier, repair, stageOnly, stores, provider, converter, exclude, putAttempts:()=>counts.PUT,
    async prepareStoredFamily(args) {
      mapId = args.pin.mapId;
      counts = {PUT:0, HEAD:0, GET:0};
      activePin = args.pin;
      try {
        if (stageOnly) return await stage(prepareStoredFamily, args, 'spool', {maxBytes:4 * 1024 ** 3, maxSongs:256});
        return await prepareCpuFamily(prepareStoredFamily, args, journal);
      }
      finally { activePin = undefined; }
    },
    stopped:()=>window.stopped() || Date.now() >= window.cutoff(),
    log:event=>writeSync(fd, JSON.stringify({time:Date.now(),...event,counts})+'\n')});
}
