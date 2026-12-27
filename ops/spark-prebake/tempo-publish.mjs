// Run in a separate D directory alongside gpu-1933b98. One song per call.
// A journal of any length requires reconciliation; never replay here.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fstatSync,lstatSync,readFileSync} from 'node:fs';
import {open,readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {archivedFamily} from './tempo-archive.mjs';
import {inspectReplacement,publishReplacement} from './gpu-split.mjs';
import {wireFamilyPublisher} from './gpu-stage.mjs';

const [mode,path,...extra]=process.argv.slice(2);
assert(['offline','replace'].includes(mode) && path && !extra.length);
const {mapId,manifest,start,cutoff}=JSON.parse(await readFile(path,'utf8'));
assert(/^[a-f0-9]{1,16}$/.test(mapId) && /^[a-f0-9]{64}$/.test(manifest));
assert(!['1ddf2','262f','8f8f563e'].includes(mapId));
const env=process.env, dir=`tempo-inbox/${mapId}.ready`, journal=`tempo-journal/${mapId}.jsonl`;
const absent=p=>assert(!lstatSync(p,{throwIfNoEntry:false}),`Blocked by ${p}`);
absent(journal);
const archive=await archivedFamily('../gpu-1933b98',mapId);
assert.equal((await readFile(`${dir}/manifest`,'utf8')).split('\n',1)[0],manifest);
await inspectReplacement(dir,archive);
if (mode==='offline') {
  console.log(JSON.stringify({mapId,status:'offline-checked',manifest}));
} else {
  assert.equal(env.TEMPO_REPLACE_GO,`sv949-d-${mapId}-${manifest}`);
  assert(env.SPARK==='d' && env.CUDA_VISIBLE_DEVICES==='' && env.AWS_MAX_ATTEMPTS==='1');
  assert(env.AWS_PROFILE==='aerobeat-spark-worker' && env.AWS_REGION==='us-east-1');
  assert(/^aerobeat-charts-[0-9]{12}$/.test(env.CHART_BUCKET));
  assert.equal(env.GPU_FAMILY_TRANSACTION,'GO');
  assert.equal(execFileSync('tailscale',['ip','-4'],{encoding:'utf8'}).trim(),'100.106.162.35');
  assert(Number.isSafeInteger(start) && Number.isSafeInteger(cutoff) && cutoff-start<=1800000);
  for (const [fd,p] of [[8,'/tmp/aerobeat-sparkd-prebake-verifier.lock'],[9,'/tmp/aerobeat-cpu-upload.lock']]) {
    const file=lstatSync(p), held=fstatSync(fd);
    assert(file.isFile() && held.dev===file.dev && held.ino===file.ino);
    assert.match(readFileSync(`/proc/self/fdinfo/${fd}`,'utf8'),/^lock:\s+\d+:\s+FLOCK\s+ADVISORY\s+WRITE\s/m);
  }
  function checkWindow() {
    const host=`${env.HOME}/aerobeat-prebake/host-d`;
    for (const p of ['STOP','../STOP','../active','../gpu-1933b98/STOP',`${host}/STOP`]) absent(p);
    assert(lstatSync(`${host}/guard.sock`).isSocket());
    const available=readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+) kB$/m);
    assert(available && Number(available[1])>=114294784);
    const now=Date.now();
    assert(start<=now && now+90000<cutoff);
  }
  checkWindow();
  const {sparkStores}=await import('./put-transport.mjs');
  const vendor=createRequire(new URL('../vendor/src/index.js',import.meta.url));
  const {DynamoDBClient}=vendor('@aws-sdk/client-dynamodb');
  const {DynamoDBDocumentClient}=vendor('@aws-sdk/lib-dynamodb');
  const doc=DynamoDBDocumentClient.from(new DynamoDBClient({maxAttempts:1}),{marshallOptions:{removeUndefinedValues:true}});
  const tables={catalog:'aerobeat-catalog',queue:'aerobeat-queue',takedowns:'aerobeat-takedowns'};
  function log(event) {
    console.log(JSON.stringify({time:Date.now(),mapId,...event}));
    assert(![429,503].includes(event.httpStatus),'Stop on throttling or unavailability');
  }
  const stores=await sparkStores({bucket:env.CHART_BUCKET,ensure:false,tables},{cpuReadback:true,journal:log});
  await wireFamilyPublisher(stores,doc,env.GPU_FAMILY_TRANSACTION);
  const file=await open(journal,'wx',0o600);
  async function record(status,fields={}) {
    const event={time:Date.now(),mapId,status,...fields};
    await file.writeFile(`${JSON.stringify(event)}\n`);
    await file.sync();
    log(event);
  }
  try {
    await record('started',{manifest,start,cutoff});
    const root=await open('tempo-journal','r');
    try { await root.sync(); } finally { await root.close(); }
    const result=await publishReplacement(dir,{archive,checkWindow,log,catalog:stores.catalog,
      takedowns:stores.takedowns,blobs:stores.blobs,publishFamily:stores.publishFamily,
      async sourceDetail(id) {
        const response=await fetch(`https://api.beatsaver.com/maps/id/${id}`,{redirect:'error',signal:AbortSignal.timeout(15000)});
        assert.equal(response.status,200);
        return response.json();
      }});
    assert(result.status==='switched' && result.mapId===mapId);
    await record('db-verified',{charts:19});
  } catch (error) {
    await record('uncertain',{reason:error.code??error.name,httpStatus:error.$metadata?.httpStatusCode});
    throw error;
  } finally { await file.close(); }
}
