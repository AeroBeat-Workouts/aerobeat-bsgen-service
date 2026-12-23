import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createAwsStores, createS3BlobStore} from '../vendor/src/index.js';
import {Agent as HttpAgent} from 'node:http';
import {Agent as HttpsAgent} from 'node:https';
import {createRequire} from 'node:module';

// Resolve the same handler version as the isolated vendor's S3 client.
const vendor = createRequire(new URL('../vendor/src/index.js', import.meta.url));
const {NodeHttpHandler} = createRequire(vendor.resolve('@aws-sdk/client-s3'))('@smithy/node-http-handler');

// PUT and explicit verification retries must not reuse idle sockets.
class SparkS3Handler extends NodeHttpHandler {
  #fresh = new NodeHttpHandler({
    httpAgent: new HttpAgent({keepAlive:false}),
    httpsAgent: new HttpsAgent({keepAlive:false}),
  });

  handle(request, options) {
    const fresh = request.method === 'PUT' || options?.freshRead;
    return fresh ? this.#fresh.handle(request, options) : super.handle(request, options);
  }

  destroy() {
    this.#fresh.destroy();
    super.destroy();
  }
}

export function sparkS3Config() {
  const pool = {keepAlive:true, maxSockets:4, keepAliveMsecs:30000};
  return {maxAttempts:1, requestHandler:new SparkS3Handler({
    httpAgent:new HttpAgent(pool), httpsAgent:new HttpsAgent(pool),
  })};
}

const {S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand} = vendor('@aws-sdk/client-s3');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const converted = /^converted\/[a-f0-9]{64}\/([a-f0-9]{64})\.json\.gz$/;

function checkStorage(response) {
  if (response.VersionId != null || response.DeleteMarker || response.SSECustomerAlgorithm ||
      (response.ServerSideEncryption && response.ServerSideEncryption !== 'AES256')) {
    throw new Error('Unsupported converted object storage');
  }
}

// Base GPU keys identify the recipe, not the content. Only reconcile the
// bytes supplied by this invocation; never recover a prior job by key.
const gpuChartKey = /^(?:raw\/[a-f0-9]{64}\.zip|converted\/[a-f0-9]{64}\.json\.gz)$/;
const coverKey = /^playlist-covers\/([a-f0-9]{1,16})-([a-f0-9]{40})\.(?:128|256|512)\.ktx2$/;

// The shard shares one client across rows. Resolve the current frozen pin at PUT
// entry, never from the request itself. Standalone cover reads do not retry.
export function reconciledClient(s3, {cpuReadback = false, journal, reconcileCovers = false, currentPin, gpuChartPutGo} = {}) {
  const client = {send(command, options) {
    const method = command instanceof PutObjectCommand ? 'PUT' : command instanceof HeadObjectCommand ? 'HEAD' : command instanceof GetObjectCommand ? 'GET' : null;
    if (method) journal?.({event:'request', method});
    return s3.send(command, options);
  }};
  async function verifyRead(Command, input, fresh = false) {
    for (let attempt = 1; ; attempt++) {
      let response;
      try {
        response = await client.send(new Command(input), {freshRead:fresh || attempt > 1 || coverKey.test(input.Key)});
        checkStorage(response);
        if (Command === HeadObjectCommand) return response;
        // Include interrupted body streams in the same bounded GET budget.
        const bytes = await response.Body.transformToByteArray();
        return {...response, Body:{transformToByteArray:async () => bytes}};
      } catch (error) {
        response?.Body?.destroy?.();
        // Never let the adapter mistake a verification failure for an ifAbsent PUT conflict.
        if (coverKey.test(input.Key) && (error.$metadata?.httpStatusCode === 412 || error.name === 'PreconditionFailed')) {
          throw new Error('Cover verification precondition failed', {cause:error});
        }
        const interrupted = ['ECONNRESET', 'EPIPE', 'ETIMEDOUT', 'ERR_STREAM_PREMATURE_CLOSE'].includes(error.code);
        if (attempt === 3 || !interrupted || error.$metadata?.httpStatusCode != null) throw error;
        const event = {event:'verification-read-retry', key:input.Key,
          read:Command === HeadObjectCommand ? 'HEAD' : 'GET', attempt, reason:error.code};
        if (journal) journal(event); else console.info(JSON.stringify(event));
        await delay(attempt === 1 ? 500 : 2000);
      }
    }
  }
  return {async send(command, {freshRead=false} = {}) {
    const {Key, Bucket, Body} = command.input;
    const match = command instanceof PutObjectCommand && converted.exec(Key);
    const cover = reconcileCovers === true && command instanceof PutObjectCommand &&
      typeof Key === 'string' && coverKey.exec(Key);
    if (cover) {
      const pin = currentPin?.();
      if (pin?.mapId !== cover[1] || pin.sourceVersionHash !== cover[2]) {
        throw new Error('Cover pin mismatch');
      }
    }
    const gpuChart = gpuChartPutGo === 'GO' && command instanceof PutObjectCommand &&
      typeof Key === 'string' && gpuChartKey.test(Key);
    if (!match && !cover && !gpuChart) {
      if (cpuReadback && command instanceof GetObjectCommand && converted.test(Key)) {
        return verifyRead(GetObjectCommand, command.input, freshRead);
      }
      return client.send(command, freshRead ? {freshRead:true} : undefined);
    }
    if (!(Body instanceof Uint8Array) || !Body.byteLength) {
      throw new Error(cover ? 'Invalid cover bytes' : 'Converted package digest mismatch');
    }
    const bytes = Buffer.from(Body);
    // The cover key pins the source archive, not the encoded image digest.
    const digest = sha(bytes);
    if (match && digest !== match[1]) throw new Error('Converted package digest mismatch');
    const md5 = createHash('md5').update(bytes).digest();
    const etag = `"${md5.toString('hex')}"`;
    const input = {...command.input, Body:bytes, ContentMD5:md5.toString('base64'), IfNoneMatch:'*'};
    for (let attempt = 1; attempt <= 3; attempt++) {
      let reset, result;
      try {
        result = await client.send(new PutObjectCommand(input));
      } catch (error) {
        if (error.code === 'ECONNRESET') {
          if (error.$metadata?.httpStatusCode != null || error.$response?.statusCode != null) throw error;
          reset = error;
        }
        else if (error.$metadata?.httpStatusCode !== 412) throw error;
      }
      if (!result) console.info(JSON.stringify({event:cover ? 'cover-put-check' : 'converted-put-check', key:Key, attempt,
        reason:reset ? 'ECONNRESET' : 'precondition'}));
      if (result) checkStorage(result);
      let head;
      try {
        head = await verifyRead(HeadObjectCommand, {Bucket, Key}, Boolean(reset));
      } catch (error) {
        const headers = error.$response?.headers;
        if (!reset || error.$metadata?.httpStatusCode !== 404 || error.name !== 'NotFound' ||
            !headers || headers['x-amz-version-id'] != null || headers['x-amz-delete-marker'] != null) throw error;
        if (attempt === 3) throw reset;
        await delay(attempt === 1 ? 500 : 2000);
        continue;
      }
      checkStorage(head);
      const verified = head.ContentLength === bytes.length && head.ETag === etag;
      journal?.({event:cover ? 'cover-head' : 'variant-head', key:Key, verified});
      if (!verified) throw new Error(cover ? 'Cover HEAD mismatch' : 'Converted HEAD mismatch');
      // Only CPU converted packages delegate GET verification to bakeStoredVariants.
      if (!match || !cpuReadback) {
        const read = await verifyRead(GetObjectCommand, {Bucket, Key});
        const stored = Buffer.from(await read.Body.transformToByteArray());
        if (!stored.equals(bytes) || sha(stored) !== digest) {
          throw new Error(cover ? 'Cover GET mismatch' : 'Converted GET mismatch');
        }
      }
      return result ?? head;
    }
  }};
}

export function sparkBlobs(bucket, s3, verification) {
  const client = reconciledClient(s3, verification);
  const fresh = createS3BlobStore({bucket, client:{send:command=>client.send(command,{freshRead:true})}});
  return {...createS3BlobStore({bucket,client}), getFresh:key=>fresh.get(key)};
}

export async function sparkStores(options, verification) {
  const stores = await createAwsStores(options);
  stores.blobs = sparkBlobs(options.bucket, new S3Client(sparkS3Config()), verification);
  return stores;
}
