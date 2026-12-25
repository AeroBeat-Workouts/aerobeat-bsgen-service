import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {sparkS3Config} from './put-transport.mjs';

const vendor = createRequire(new URL('../vendor/src/index.js',import.meta.url));
const {S3Client,GetObjectCommand,PutObjectCommand} = vendor('@aws-sdk/client-s3');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const waits = [1000,4000,15000];

function resetWithoutStatus(error) {
  let reset = false;
  const seen = new Set();
  for (let e=error; e && !seen.has(e); e=e.cause) {
    seen.add(e);
    if (e.$metadata?.httpStatusCode != null || e.$response?.statusCode != null || e.statusCode != null || e.status != null) return false;
    if (e.code === 'ECONNRESET') reset = true;
  }
  return reset;
}

// Scheduled PNGs only. No nested blob-store or SDK retry around a conditional write.
export async function verifyPng({s3,bucket,object,guard,log,sleep=delay}) {
  const {key,body,sha256,args} = object;
  assert.match(key,/^playlist-covers\/[a-f0-9]{1,16}-[a-f0-9]{40}\.256\.png$/);
  assert(args[0].ifAbsent === true && args[0].contentType === 'image/png' && body.length && sha(body) === sha256);
  const target = {Bucket:bucket,Key:key};
  async function present() {
    let result;
    for (let attempt=1; ; attempt++) {
      guard();
      log({event:'request',method:'GET'});
      try {
        result = await s3.send(new GetObjectCommand(target),{freshRead:true});
        break;
      } catch (error) {
        const headers = error.$response?.headers;
        if (error.name === 'NoSuchKey' && error.$metadata?.httpStatusCode === 404 && headers &&
            headers['x-amz-delete-marker'] == null && headers['x-amz-version-id'] == null) return false;
        if (attempt > waits.length || !resetWithoutStatus(error)) throw error;
        guard();
        const ms = Math.floor(waits[attempt-1]*(1+Math.random()*0.2));
        log({event:'png-get-backoff',key,attempt,ms});
        await sleep(ms);
      }
    }
    // Headers already arrived. A broken body is not a status-free reset.
    const bytes = await result.Body.transformToByteArray();
    assert.equal(sha(bytes),sha256,'PNG readback mismatch');
    guard();
    return true;
  }
  for (let attempt=1; attempt<=4; attempt++) {
    if (await present()) return;
    guard();
    log({event:'request',method:'PUT'});
    let reset;
    try {
      await s3.send(new PutObjectCommand({...target,Body:body,ContentType:'image/png',IfNoneMatch:'*'}));
    } catch (error) {
      if (!resetWithoutStatus(error)) throw error;
      reset = error;
      log({status:'object-failure',operation:'put',attempt,key,reason:'ECONNRESET'});
    }
    // Even the final reset may be a committed write with a lost response.
    if (await present()) return;
    if (!reset) throw new Error('Missing PNG after successful PUT');
    if (attempt === 4) throw reset;
    guard();
    const ms = Math.floor(waits[attempt-1]*(1+Math.random()*0.2));
    log({event:'png-backoff',key,attempt,ms});
    await sleep(ms);
  }
}

export async function publishPng(bucket,object,guard,log) {
  const s3 = new S3Client(sparkS3Config());
  try { await verifyPng({s3,bucket,object,guard,log}); }
  finally { s3.destroy(); }
}
