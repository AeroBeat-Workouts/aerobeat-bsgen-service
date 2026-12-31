import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {gunzipSync, gzipSync} from 'node:zlib';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const scoreFile = /^song-scores\/v1\/[a-f0-9]{64}\.json\.gz$/;

// Write the base package's score counts after its family is live (he4qe).
// Serving tolerates a missing file and a separate backfill exists, so this never
// throws: a score failure must not fail or roll back a published family.
// Service code loads lazily so a service copy without it only logs a failure.
export async function putBaseScores({blobs, put, baseKey, baseSha, mapId,
  log = event => console.info(JSON.stringify(event)), timeoutMs = 60000}) {
  const note = event => { try { log(event); } catch {} };
  let key = null, timer;
  // Bound the whole step: a hung S3 call must not hold a publish open (review A2).
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); });
  try {
    return await Promise.race([timeout, work()]);
  } catch (error) {
    note({mapId, key, status:'score-failure', reason:String(error?.message ?? error).slice(0, 200)});
    return {status:'score-failure'};
  } finally { clearTimeout(timer); }
  async function work() {
    const {packageScores, scoreKey} = await import('../service/src/pipeline/score-package.js');
    key = scoreKey(baseSha);
    const bytes = await blobs.get(baseKey);
    if (!bytes || sha(bytes) !== baseSha) {
      note({mapId, key, status:'score-skipped', reason:'base digest'});
      return {status:'score-skipped', reason:'base digest'};
    }
    const bundle = JSON.parse(gunzipSync(bytes));
    const scores = packageScores(bundle, bundle, undefined);
    if (!bundle.packages?.length || !bundle.packages.every(p => scores[p.difficulty])) {
      throw new Error('Missing difficulty score');
    }
    const body = gzipSync(JSON.stringify(scores));
    await put(key, body);
    note({mapId, key, status:'score-written', bytes:body.length});
    return {status:'score-written'};
  }
}

// One place for opt-in setup (review A3/A5): any failure returns undefined and publishing continues.
export async function scorePutFromEnv(env, log) {
  if (env.SCORE_PUT !== 'GO') return undefined;
  try {
    const vendor = createRequire(new URL('../vendor/src/index.js', import.meta.url));
    const {sparkS3Config} = await import('./put-transport.mjs');
    return createScorePut(new (vendor('@aws-sdk/client-s3').S3Client)(sparkS3Config()), env.CHART_BUCKET);
  } catch (error) {
    try { log({status:'score-setup-failure', reason:String(error?.message ?? error).slice(0, 200)}); } catch {}
    return undefined;
  }
}

// Create-only PUT. An existing file is accepted only when its stored SHA-256
// checksum (when present) and its read-back bytes equal this body.
export function createScorePut(s3, bucket) {
  const vendor = createRequire(new URL('../vendor/src/index.js', import.meta.url));
  const {PutObjectCommand, HeadObjectCommand, GetObjectCommand} = vendor('@aws-sdk/client-s3');
  return async (key, body) => {
    if (!scoreFile.test(key)) throw new Error('Unexpected score key');
    const bytes = Buffer.from(body), digest = sha(bytes);
    const checksum = Buffer.from(digest, 'hex').toString('base64');
    try {
      await s3.send(new PutObjectCommand({Bucket:bucket, Key:key, Body:bytes, IfNoneMatch:'*',
        ContentType:'application/gzip', ChecksumSHA256:checksum}));
    } catch (error) {
      if (error?.$metadata?.httpStatusCode !== 412) throw error;
      const head = await s3.send(new HeadObjectCommand({Bucket:bucket, Key:key, ChecksumMode:'ENABLED'}));
      // Earlier backfill files may carry no stored checksum; the GET below decides those.
      if (head.ChecksumSHA256 != null && head.ChecksumSHA256 !== checksum) throw new Error('Existing score file differs');
    }
    const read = await s3.send(new GetObjectCommand({Bucket:bucket, Key:key}));
    if (sha(await read.Body.transformToByteArray()) !== digest) throw new Error('Score readback mismatch');
  };
}
