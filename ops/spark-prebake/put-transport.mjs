import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createAwsStores, createS3BlobStore} from '../vendor/src/index.js';
import {Agent as HttpAgent} from 'node:http';
import {Agent as HttpsAgent} from 'node:https';
import {createRequire} from 'node:module';

// Resolve the same handler version as the isolated vendor's S3 client.
const vendor = createRequire(new URL('../vendor/src/index.js', import.meta.url));
const {NodeHttpHandler} = createRequire(vendor.resolve('@aws-sdk/client-s3'))('@smithy/node-http-handler');

// Do not reuse an idle socket for a write. GET/HEAD retain the SDK pool.
// A reset on a fresh connection is still ambiguous; never retry it here.
class SparkS3Handler extends NodeHttpHandler {
  #writes = new NodeHttpHandler({
    httpAgent: new HttpAgent({keepAlive:false}),
    httpsAgent: new HttpsAgent({keepAlive:false}),
  });

  handle(request, options) {
    return request.method === 'PUT' ? this.#writes.handle(request, options) : super.handle(request, options);
  }

  destroy() {
    this.#writes.destroy();
    super.destroy();
  }
}

export function sparkS3Config() {
  return {maxAttempts:1, requestHandler:new SparkS3Handler()};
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

// Keep the adapter's project tags. Covers and all non-package commands retain
// the existing single-attempt behavior. Never retry a failed verification read.
export function reconciledClient(s3, {cpuReadback = false, journal} = {}) {
  const client = {send(command) {
    const method = command instanceof PutObjectCommand ? 'PUT' : command instanceof HeadObjectCommand ? 'HEAD' : command instanceof GetObjectCommand ? 'GET' : null;
    if (method) journal?.({event:'request', method});
    return s3.send(command);
  }};
  return {async send(command) {
    const {Key, Bucket, Body} = command.input;
    const match = command instanceof PutObjectCommand && converted.exec(Key);
    if (!match) {
      const response = await client.send(command);
      if (cpuReadback && command instanceof GetObjectCommand && converted.test(Key)) {
        try { checkStorage(response); }
        catch (error) { response.Body?.destroy(); throw error; }
      }
      return response;
    }
    if (!(Body instanceof Uint8Array) || !Body.byteLength || sha(Body) !== match[1]) {
      throw new Error('Converted package digest mismatch');
    }
    const bytes = Buffer.from(Body);
    const md5 = createHash('md5').update(bytes).digest();
    const etag = `"${md5.toString('hex')}"`;
    const input = {...command.input, Body:bytes, ContentMD5:md5.toString('base64'), IfNoneMatch:'*'};
    for (let attempt = 1; attempt <= 3; attempt++) {
      let reset, result;
      try {
        result = await client.send(new PutObjectCommand(input));
      } catch (error) {
        if (error.code === 'ECONNRESET') reset = error;
        else if (error.$metadata?.httpStatusCode !== 412) throw error;
      }
      if (!result) console.info(JSON.stringify({event:'converted-put-check', key:Key, attempt,
        reason:reset ? 'ECONNRESET' : 'precondition'}));
      if (result) checkStorage(result);
      let head;
      try {
        head = await client.send(new HeadObjectCommand({Bucket, Key}));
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
      journal?.({event:'variant-head', key:Key, verified});
      if (!verified) throw new Error('Converted HEAD mismatch');
      // bakeStoredVariants already does its own immediate GET and SHA check
      // before the CPU switch. The GPU batch requires that check here instead.
      if (!cpuReadback) {
        const read = await client.send(new GetObjectCommand({Bucket, Key}));
        const stored = Buffer.from(await read.Body.transformToByteArray());
        checkStorage(read);
        if (!stored.equals(bytes) || sha(stored) !== match[1]) throw new Error('Converted GET mismatch');
      }
      return result ?? head;
    }
  }};
}

export async function sparkStores(options, verification) {
  const stores = await createAwsStores(options);
  const client = reconciledClient(new S3Client(sparkS3Config()), verification);
  stores.blobs = createS3BlobStore({bucket:options.bucket, client});
  return stores;
}
