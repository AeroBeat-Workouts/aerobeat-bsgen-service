import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {ensureSongCovers} from '../service/src/pipeline/song-covers.js';
import {bakeJobVariants} from '../service/src/pipeline/bake-stored-variant.js';
import {readActiveFamily} from './verify-serving.mjs';

// Explicit operator recovery only. Never regenerate or replace a flat-key base.
const sha = bytes=>createHash('sha256').update(bytes).digest('hex');
export async function finishStagedFamily(row, recovery, stores, converter) {
  const [record,...selected] = recovery.records;
  assert(record.mapId === row.mapId && record.inputDigest === row.inputDigest &&
    record.intermediateKey === row.intermediateKey && record.sourceVersionHash === row.sourceVersionHash);
  const {catalog,blobs,takedowns} = stores;
  const base = await blobs.get(record.packageBlobKey);
  assert.equal(sha(base),record.packageSha256);
  if (!selected.length) {
    assert.equal(await catalog.getChart(record.chartKey),null);
    await bakeJobVariants({catalog:{putChart:async r=>selected.push(r)},blobs,converter,base:record,
      bundle:JSON.parse(gunzipSync(base))});
  }
  const covers = await ensureSongCovers(blobs,row.mapId,row.sourceVersionHash,async()=>{
    const archive = await recovery.archive();
    assert.equal(sha(archive),row.inputDigest);
    return archive;
  });
  const out = {record,selected,covers};
  const records=[record,...selected];
  await readActiveFamily(out,{getChart:async key=>records.find(r=>r.chartKey===key)},blobs);
  let present = 0;
  for (const r of records) {
    if(r!==record) assert.equal(sha(await blobs.get(r.packageBlobKey)),r.packageSha256);
    if (await catalog.getChart(r.chartKey) !== null) present++;
  }
  assert(present === 0 || present === 19, 'mixed publication');
  if (!present) await stores.publishFamily({records, previous:records.map(()=>null)});
  const active = await readActiveFamily(out,catalog,blobs);
  assert.equal(await takedowns.get('beatsaver',row.mapId),null);
  return active;
}
