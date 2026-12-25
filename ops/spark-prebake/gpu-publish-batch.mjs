// Run from one persistent GPU directory immediately below the CPU upload root.
// node gpu-publish-batch.mjs offline|publish-batch assignment.json
// Freeze independently of the inbox: {start,cutoff,rows:[{spark,manifest,pin}]}.
// Times are epoch ms; manifest is the producer's first manifest line. Keep every
// journal (including empty/partial ones) across batches. Never retry or archive here.
import assert from 'node:assert/strict';
import {fstatSync,lstatSync,readFileSync} from 'node:fs';
import {open,readFile} from 'node:fs/promises';
import {normalizeRecipe,bsIntermediateKey} from '../service/src/domain/identity.js';
import {readReady} from './cpu-spool.mjs';
import {readActiveFamily} from './verify-serving.mjs';

const recipe = normalizeRecipe({musicalAnalysisVersion:'1.0.0',bsgenVersion:'1.5.3',
  weightsHash:'9616d0e03c4e370e68a45b9d247322a814e54dc9d121a448c67b0dc7198f235c'});
const digest = /^[a-f0-9]{64}$/;
const journalPath = id => `gpu-journal/${id}.jsonl`;
const inboxPath = id => `gpu-inbox/${id}.ready`;

function absent(path) {
  assert(!lstatSync(path,{throwIfNoEntry:false}),`Blocked by ${path}`);
}

function checkBatch({start,cutoff,rows}) {
  assert(Number.isSafeInteger(start) && Number.isSafeInteger(cutoff) && start > 0 && cutoff-start > 90000);
  assert(Array.isArray(rows) && rows.length > 0 && rows.length <= 150);
  for (const root of ['gpu-inbox','gpu-journal']) assert(lstatSync(root).isDirectory());
  const maps = new Set(['7232','349b3']), jobs = new Set();
  for (const {spark,manifest,pin} of rows) {
    assert(['a','c','d'].includes(spark) && typeof manifest === 'string' && digest.test(manifest));
    const {mapId,id,inputDigest,intermediateKey,sourceVersionHash,status} = pin;
    assert(status === 'eligible' && typeof mapId === 'string' && /^[a-f0-9]{1,16}$/.test(mapId));
    assert(typeof id === 'string' && id.trim() && !maps.has(mapId) && !jobs.has(id),'Duplicate, pilot or invalid job');
    maps.add(mapId);
    jobs.add(id);
    assert(typeof inputDigest === 'string' && digest.test(inputDigest));
    assert(typeof sourceVersionHash === 'string' && /^[a-f0-9]{40}$/.test(sourceVersionHash));
    assert.equal(intermediateKey,bsIntermediateKey(recipe,{provider:'beatsaver',mapId},inputDigest));
    absent(journalPath(mapId));
  }
}

function admit({start,cutoff}) {
  assert.equal(process.env.SPARK,'d');
  assert.equal(process.env.GPU_PUBLISH_LIVE,'iq566-d-GO');
  for (const [fd,path] of [[8,'/tmp/aerobeat-sparkd-prebake-verifier.lock'],[9,'/tmp/aerobeat-cpu-upload.lock']]) {
    const file = lstatSync(path), held = fstatSync(fd);
    assert(file.isFile() && held.dev === file.dev && held.ino === file.ino);
    assert.match(readFileSync(`/proc/self/fdinfo/${fd}`,'utf8'),/^lock:\s+\d+:\s+FLOCK\s+ADVISORY\s+WRITE\s/m);
  }
  const host = `${process.env.HOME}/aerobeat-prebake/host-d`;
  for (const path of ['STOP','../STOP','../active',`${host}/STOP`]) absent(path);
  assert(lstatSync(`${host}/guard.sock`).isSocket());
  const available = readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+) kB$/m);
  assert(available && Number(available[1]) >= 104857600);
  const now = Date.now();
  assert(start <= now && now+90000 < cutoff,'Outside intake window');
}

async function inspect({pin,manifest}) {
  const dir = inboxPath(pin.mapId);
  assert(lstatSync(dir).isDirectory());
  assert.equal((await readFile(`${dir}/manifest`,'utf8')).split('\n',1)[0],manifest);
  const family = await readReady(dir);
  assert.deepEqual(family.pin,pin);
  assert.deepEqual(family.previous,Array(19).fill(null));
  assert.equal(family.objects.length,24);
  assert.equal(family.covers.length,4);
  const [record,...selected] = family.records;
  for (const key of ['mapId','inputDigest','intermediateKey','sourceVersionHash']) assert.equal(record[key],pin[key]);
  const out = {record,selected,covers:family.covers};
  await readActiveFamily(out,{getChart:key=>family.records.find(r=>r.chartKey===key)},null);
  return out;
}

async function publish(batch,row,out,publishOne,catalog) {
  const {pin,manifest,spark} = row, {mapId} = pin;
  const file = await open(journalPath(mapId),'wx',0o600);
  async function log(status,extra={}) {
    const line = JSON.stringify({time:Date.now(),mapId,spark,status,...extra});
    await file.writeFile(`${line}\n`);
    await file.sync();
    console.log(line);
  }
  let phase = 'publish';
  try {
    await log('started',{pin,manifest,start:batch.start,cutoff:batch.cutoff});
    const root = await open('gpu-journal','r');
    try { await root.sync(); } finally { await root.close(); }
    admit(batch);
    const result = await publishOne(inboxPath(mapId),pin,recipe,batch.start,batch.cutoff,()=>admit(batch));
    assert.equal(result.mapId,mapId);
    if (result.status === 'unclaimed') {
      await log('unclaimed');
      return false;
    }
    assert.equal(result.status,'switched');
    phase = 'readback';
    await log('switched');
    await readActiveFamily(out,catalog,{});
    await log('db-verified',{charts:19});
    return true;
  } catch (error) {
    await log('uncertain',{phase,reason:error.code ?? error.name});
    throw error;
  } finally { await file.close(); }
}

const [mode,path,...rest] = process.argv.slice(2);
assert(['offline','publish-batch'].includes(mode) && path && !rest.length);
const batch = JSON.parse(await readFile(path,'utf8'));
checkBatch(batch);
if (mode === 'offline') {
  for (const row of batch.rows) {
    await inspect(row);
    console.log(JSON.stringify({status:'offline-checked',mapId:row.pin.mapId}));
  }
} else {
  admit(batch);
  const {publishOne} = await import('./gpu-publish-live.mjs');
  const {checkCatalog} = await import('./check-catalog.mjs');
  const catalog = checkCatalog();
  for (const row of batch.rows) {
    admit(batch);
    const out = await inspect(row);
    admit(batch);
    const verified = await publish(batch,row,out,publishOne,catalog);
    assert(verified,`Unclaimed ${row.pin.mapId}; batch stopped`);
  }
}
