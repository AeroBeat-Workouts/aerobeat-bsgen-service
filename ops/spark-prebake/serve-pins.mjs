// Operator entry point for a fresh, explicitly cleared serving batch. Install
// under the pinned worker root on the reader host, not on conversion workers.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, openSync, readFileSync, writeSync} from 'node:fs';
import {createAwsStores} from '../vendor/src/index.js';
import {prepareStoredFamily} from '../service/src/pipeline/stored-family.js';
import {runServing, storedFamilyLoader} from './serving-runner.mjs';
import {matchesCatalogObject} from './catalog-object.mjs';

const [mode] = process.argv.slice(2);
assert(['offline','confirmed-read-only'].includes(mode));
const pins = readFileSync('serving.jsonl','utf8').trim().split('\n').map(line=>JSON.parse(line).pin);
for (const p of pins) {
  assert(p.checkOnly === true && p.provider === 'beatsaver' && /^[a-f0-9]{1,16}$/.test(p.mapId));
  assert(/^[a-f0-9]{40}$/.test(p.sourceVersionHash) && /^[a-f0-9]{64}$/.test(p.chartKey) &&
    /^[a-f0-9]{64}$/.test(p.packageSha256));
}
const converter = {converterVersion:'web-content-authoring@0.1.0+src.105a65b55f8c',profileHash:'default'};
execFileSync(process.env.PYTHON || 'python3', ['-B','-c','from PIL import Image,ImageCms; import shutil; assert shutil.which("ktx")']);
if (mode === 'offline') {
  storedFamilyLoader(pins,{prepareStoredFamily,converter});
  console.log('Reader dependencies and public pins validated',pins.length);
} else {
  assert(process.env.AEROBEAT_SERVING_BEARER && !existsSync('STOP'));
  const bucket = process.env.CHART_BUCKET;
  assert(/^aerobeat-charts-[0-9]{12}$/.test(bucket));
  const config = {region:'us-east-1',maxAttempts:1};
  const raw = await createAwsStores({bucket,ensure:false,s3:config,dynamo:config,
    tables:{catalog:'aerobeat-catalog',takedowns:'aerobeat-takedowns',queue:'aerobeat-queue'}});
  const stores = {
    catalog:{async getChart(key) {
      const r = await raw.catalog.getChart(key);
      if (r) assert(matchesCatalogObject(r,key));
      return r;
    }},
    blobs:{get:key=>raw.blobs.get(key)},
    takedowns:{get:(provider,id)=>raw.takedowns.get(provider,id)},
  };
  const loadActiveFamily = storedFamilyLoader(pins,{prepareStoredFamily,stores,converter});
  const fd = openSync('serving-results.jsonl','wx',0o600);
  for await (const result of runServing(pins,{loadActiveFamily,readOnlyConfirmed:true,intervalMs:1000})) {
    writeSync(fd,JSON.stringify(result)+'\n');
    if (existsSync('STOP') || ['http_401','http_403'].includes(result.reason)) break;
  }
}
