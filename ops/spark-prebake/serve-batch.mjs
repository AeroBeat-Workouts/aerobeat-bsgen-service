// Run beside stage-local.mjs on Spark C under the same exclusive CPU lock.
import { readFileSync, appendFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createAwsStores } from '../src/aerobeat-vendor-aws/src/index.js';
const sdk = createRequire(new URL('../src/aerobeat-vendor-aws/package.json', import.meta.url));
const { S3Client, PutObjectCommand, HeadObjectCommand } = sdk('@aws-sdk/client-s3');
const [manifest, offset, size, action] = process.argv.slice(2);
const read = path => JSON.parse(readFileSync(path));
const start = Number(offset), count = Number(size);
if (hostname() !== 'dgx-spark-c' || process.env.CUDA_VISIBLE_DEVICES !== '' ||
    process.env.AWS_PROFILE !== 'aerobeat-spark-worker' || process.env.AWS_REGION !== 'us-east-1' ||
    !['check','serve'].includes(action) || !Number.isInteger(start) || start < 0 || !Number.isInteger(count) || count < 1 || count > 25) throw Error('Invalid batch');
const jobs = read(manifest).slice(start, start + count);
if (jobs.length !== count) throw Error('Incomplete batch');
const Bucket = 'aerobeat-charts-843645575621';
const s3 = new S3Client({region:'us-east-1', maxAttempts:1});
const {catalog,takedowns} = await createAwsStores({bucket:Bucket, tables:{catalog:'aerobeat-catalog',queue:'aerobeat-queue',takedowns:'aerobeat-takedowns'},ensure:false});
const check = async job => {
  if (!/^[0-9a-f]+$/.test(job.mapId) || ['860','32b4b','66e6','567','238a','56fc'].includes(job.mapId) || await takedowns.get('beatsaver',job.mapId)) throw Error('Excluded song');
  const base = await catalog.getChart(job.chartKey);
  if (base?.mapId !== job.mapId || base.provider !== 'beatsaver' || base.packageSha256 !== job.packageSha256) throw Error('Changed base');
};
// Overlap independent selectors only within one song. Drain in-flight requests
// before surfacing a failure; never advance to another song on a partial group.
async function eachSelection(items, fn) {
  for (let i = 0; i < items.length; i += 6) {
    const results = await Promise.allSettled(items.slice(i, i + 6).map(fn));
    const failed = results.find(r => r.status === 'rejected');
    if (failed) throw failed.reason;
  }
}
const batch = [], keys = new Set();
for (const job of jobs) {
  await check(job);
  await eachSelection(job.targets, async sel => {
    const name = `data/${job.mapId}/${job.packageSha256}/1.2.8-${sel.mode}-${sel.lane}-${Number(sel.knees)}`;
    const {record:r,path} = read(name+'.json');
    if (r.provider !== 'beatsaver' || r.mapId !== job.mapId || r.baseChartKey !== job.chartKey || r.basePackageSha256 !== job.packageSha256 ||
        r.variantHeuristicVersion !== '1.2.8' || r.bsgenVersion !== '1.5.3' || keys.has(r.chartKey) ||
        Object.keys(sel).some(k => r.selectedMusicalProfile[k] !== sel[k]) || path !== `${process.cwd()}/${name}.json.gz` ||
        r.packageBlobKey !== `converted/${r.chartKey}/${r.packageSha256}.json.gz` || r.manifestBlobKey !== r.packageBlobKey) throw Error('Invalid staging record');
    keys.add(r.chartKey);
    const old = await catalog.getChart(r.chartKey);
    if (old && (old.mapId !== job.mapId || old.provider !== 'beatsaver' || old.basePackageSha256 !== job.packageSha256 ||
      Object.keys(sel).some(k => old.selectedMusicalProfile?.[k] !== sel[k]) ||
      (old.variantHeuristicVersion === '1.2.8' && old.packageSha256 !== r.packageSha256))) throw Error('Conflicting chart');
    batch.push({r,path,previous:old?.packageSha256});
  });
}
const log = (r,status,bytes) => appendFileSync('served.jsonl',JSON.stringify({status,at:new Date().toISOString(),mapId:r.mapId,chartKey:r.chartKey,key:r.packageBlobKey,sha256:r.packageSha256,bytes})+'\n',{mode:0o600});
let bytes = 0;
const entriesFor = job => batch.filter(e => e.r.mapId === job.mapId);
for (const job of jobs) await eachSelection(entriesFor(job), async entry => {
  const {r,path} = entry, Body = readFileSync(path);
  const digest = createHash('sha256').update(Body).digest();
  if (digest.toString('hex') !== r.packageSha256) throw Error('Local checksum mismatch');
  bytes += entry.bytes = Body.length;
  if (action === 'check') return;
  const target = { Bucket, Key:r.packageBlobKey }, checksum = digest.toString('base64');
  try {
    await s3.send(new PutObjectCommand({...target,Body,IfNoneMatch:'*',Tagging:'project=aerobeat',ChecksumSHA256:checksum,ChecksumAlgorithm:'SHA256'}));
  } catch (err) { if (err.$metadata?.httpStatusCode !== 412) throw err; }
  const head = await s3.send(new HeadObjectCommand({...target,ChecksumMode:'ENABLED'}));
  if (head.ChecksumSHA256 !== checksum || head.ContentLength !== Body.length) throw Error('S3 verification failed');
  log(r,'uploaded',Body.length);
});
let switched = 0;
if (action === 'serve') {
  for (const job of jobs) {
    await check(job);
    await eachSelection(entriesFor(job), async ({r,previous,bytes}) => {
      const current = await catalog.getChart(r.chartKey);
      if (current?.packageSha256 !== previous) throw Error('Pointer changed during upload');
      if (previous !== r.packageSha256) { await catalog.putChart(r); switched++; }
      const live = await catalog.getChart(r.chartKey);
      if (live?.packageSha256 !== r.packageSha256 || live.packageBlobKey !== r.packageBlobKey || live.basePackageSha256 !== job.packageSha256 || live.variantHeuristicVersion !== '1.2.8') throw Error('Pointer verification failed');
      log(r,'serving',bytes);
    });
  }
}
console.log({action,songs:jobs.map(j=>j.mapId),selectors:batch.length,bytes,switched});
