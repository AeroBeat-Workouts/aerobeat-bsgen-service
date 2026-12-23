// Run in the completed D phase. Read back only the assigned, switched families.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readReady} from './cpu-spool.mjs';
import {readActiveFamily} from './verify-serving.mjs';
import {checkCatalog} from './check-catalog.mjs';
const catalog = checkCatalog();
const lines = path => readFileSync(path,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
const rows = new Map(lines('cpu.jsonl').map(r=>[r.mapId,r]));
const checked = new Set();
for (const {mapId,status} of lines('cpu-results.jsonl')) {
  if (status !== 'switched') continue;
  assert(!checked.has(mapId) && rows.has(mapId));
  const {pin,baseBlobKey,records,covers} = await readReady(`inbox/${mapId}.ready`);
  assert.deepEqual(pin,rows.get(mapId).pin);
  const record = await catalog.getChart(pin.chartKey);
  assert(record?.packageBlobKey===baseBlobKey && record.packageSha256===pin.packageSha256 && record.sourceVersionHash===pin.sourceVersionHash);
  await readActiveFamily({record,selected:records,covers},catalog,{});
  checked.add(mapId);
  console.log(JSON.stringify({mapId,spark:rows.get(mapId).spark,status:'db-verified',charts:19}));
}
