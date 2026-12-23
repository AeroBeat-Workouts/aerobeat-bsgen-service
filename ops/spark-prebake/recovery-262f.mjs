// Inactive. Only for an isolated sibling of D's gpu-1933b98, never the normal batch.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import {readReady,writeReady} from './cpu-spool.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const original = '../gpu-1933b98/gpu-inbox/262f.ready';
const historical = '299d86ae6acd35e4c5d3a5544b0f41bdd67eddec445dc752037f9fddf0362c6d';
const id = '1af3321d-d967-472e-92a0-2636d6ebda3e';

async function expected() {
  assert.equal(sha(await readFile('../gpu-1933b98/gpu-journal/262f.jsonl')),
    'adbcbd6dcb53df5e1afe642b46313d7992005444056107c9d864959c2f8c75d0');
  const family = await readReady(original); // verifies the header and all 24 bodies
  const {objects,covers,pin} = family;
  assert.equal(pin.id,id);
  assert.equal(objects.length,24);
  const metadata = objects.map(({body,...rest})=>rest);
  const json = JSON.stringify({...family,objects:metadata});
  assert.equal(sha(`${sha(json)}\n${json}`),'90f1a573aedb836b2c133e77a8522c706cc17fd2762406da9a800df0cfd95a37');
  assert.equal(sha(JSON.stringify(metadata.filter((_,i)=>i!==1))),
    '993f7f871ede38c5f4bee1feb1de48434ec2e04b3b7afbbc2581789db6eca1d1');
  const target = objects[1];
  assert.equal(target.key,covers[1].key);
  const body = execFileSync('python3',['-B','-c',
    'import sys,cover_262f_offline as c; sys.stdout.buffer.write(c.bake(sys.argv[1],sys.stdin.buffer.read()))',
    target.key],{input:objects[0].body});
  assert.equal(body.length,5978);
  assert.equal(sha(body),historical);
  Object.assign(target,{body,sha256:historical});
  Object.assign(covers[1],{bytes:body.length,sha256:historical});
  return family;
}

// Offline preparation only. Refuse any existing ready/tmp family via writeReady.
export async function prepare262f() {
  const family = await expected();
  const dir = await writeReady('gpu-inbox',family,{maxSongs:1,maxBytes:64*1024*1024});
  assert(isDeepStrictEqual(await readReady(dir),family));
  const manifest = (await readFile(`${dir}/manifest`,'utf8')).split('\n',1)[0];
  return {spark:'a',manifest,pin:family.pin};
}

export async function check262f(family) {
  assert(isDeepStrictEqual(family,await expected()),'Not the exact reconciled 262f family');
}

export async function priorLease(row,recipe,get) {
  assert(row.id===id && row.mapId==='262f');
  const {Item:job} = await get({TableName:'aerobeat-queue',Key:{id},ConsistentRead:true});
  assert(['id','mapId','intermediateKey','inputDigest'].every(k=>job?.[k]===row[k]));
  assert(job.provider==='beatsaver' && job.priority===0 && job.payload?.purpose==='backfill');
  assert(isDeepStrictEqual(job.payload.recipe,recipe));
  const {leaseId,leaseExpiresAt,attempts} = job;
  assert(job.state==='leased' && attempts===1 && typeof leaseId==='string' && leaseId.length>0);
  assert(job.leasedAt===1798064771304 && leaseExpiresAt===1798065671304 && leaseExpiresAt<=Date.now());
  return {leaseId,leaseExpiresAt,attempts};
}
