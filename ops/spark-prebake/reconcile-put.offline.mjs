// Run in the isolated candidate with the paired vendor adapter. Loopback only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {createS3BlobStore} from '../vendor/src/index.js';
import {reconciledClient, sparkS3Config} from './put-transport.mjs';

const vendor = createRequire(new URL('../vendor/src/index.js', import.meta.url));
const {S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand} = vendor('@aws-sdk/client-s3');
const bucket = 'loopback-only';
const body = Buffer.alloc(308256, 0x5a);
const sha = createHash('sha256').update(body).digest('hex');
const key = `converted/${'a'.repeat(64)}/${sha}.json.gz`;
const md5 = createHash('md5').update(body).digest();
const etag = `"${md5.toString('hex')}"`;
const version = {'x-amz-version-id':'v1'};

// Exercise the actual adapter without opening a socket. A selected variant
// already uses reconciliation even when flat GPU chart retry is off.
for (const outcome of ['third succeeds', 'third resets', 'ambiguous absence', 'lost acknowledgment', 'corrupt readback']) {
  test(`offline GPU selected PUT: ${outcome}`, async () => {
    assert.equal(sparkS3Config().maxAttempts, 1);
    const calls = [];
    let puts = 0, resetPending = false;
    const client = reconciledClient({async send(command, options) {
      assert.equal(command.input.Key, key);
      if (command instanceof PutObjectCommand) {
        calls.push('PUT');
        assert.deepEqual(command.input.Body, body);
        assert.equal(command.input.ContentMD5, md5.toString('base64'));
        assert.equal(command.input.IfNoneMatch, '*');
        puts++;
        if (puts === 3 && outcome === 'third succeeds') return {};
        resetPending = true;
        throw Object.assign(new Error('reset'), {code:'ECONNRESET'});
      }
      if (command instanceof HeadObjectCommand) {
        calls.push('HEAD');
        if (resetPending) {
          assert.equal(options.freshRead, true);
          resetPending = false;
          if (!['lost acknowledgment', 'corrupt readback'].includes(outcome)) {
            throw Object.assign(new Error('absence'), {name:'NotFound', $metadata:{httpStatusCode:404},
              $response:{headers:outcome === 'ambiguous absence' ? version : {}}});
          }
        }
        return {ContentLength:body.length, ETag:etag};
      }
      assert.ok(command instanceof GetObjectCommand);
      calls.push('GET');
      return {Body:{transformToByteArray:async () => outcome === 'corrupt readback' ? Buffer.alloc(body.length) : body}};
    }});
    const operation = createS3BlobStore({bucket, client}).put(key, Buffer.from(body));
    if (outcome === 'third resets') await assert.rejects(operation, /reset/);
    else if (outcome === 'ambiguous absence') await assert.rejects(operation, /absence/);
    else if (outcome === 'corrupt readback') await assert.rejects(operation, /GET mismatch/);
    else await operation;
    const expected = Array(outcome.startsWith('third') ? 3 : 1).fill(['PUT','HEAD']).flat();
    if (!['third resets','ambiguous absence'].includes(outcome)) expected.push('GET');
    assert.deepEqual(calls, expected);
  });
}
for (const status of [{$metadata:{httpStatusCode:412}}, {$response:{statusCode:503}}]) {
  test(`offline GPU selected PUT: reset with ${Object.keys(status)[0]} status stops`, async () => {
    const failure = Object.assign(new Error('reset'), {code:'ECONNRESET', ...status});
    const calls = [];
    const client = reconciledClient({async send(command) {
      calls.push(command.constructor.name);
      throw failure;
    }});
    await assert.rejects(client.send(new PutObjectCommand({Bucket:bucket, Key:key, Body:body})), error => error === failure);
    assert.deepEqual(calls, ['PutObjectCommand']);
  });
}
const reset = ['PUT', 'reset'];
const absent = ['HEAD', 404];
const put = ['PUT', 200];
const exists = ['PUT', 412];
const head = ['HEAD', 200];
const get = ['GET', 200];

function scenario(name, steps, {reject = false, objectKey = key, cpuReadback = false,
  reconcileCovers, currentPin, gpuChartPutGo, gpu = false, image = false} = {}) {
  test(name, {timeout:15000}, async t => {
    const requests = [];
    const server = createServer((req, res) => {
      const [, status, headers, data] = steps[requests.length] ?? [];
      const request = {method:req.method, path:req.url.split('?')[0], headers:req.headers, socket:req.socket, at:performance.now()};
      requests.push(request);
      const chunks = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        request.body = Buffer.concat(chunks);
        request.responded = performance.now();
        if (status === 'reset') return req.socket.destroy();
        if (status === 'interrupted') {
          // Flush a valid response and a partial body before breaking the stream.
          res.writeHead(200, {'Content-Length':body.length});
          return res.write(body.subarray(0, 4096), () => req.socket.destroy());
        }
        if (status !== 200) return res.writeHead(status ?? 400, headers).end();
        if (req.method === 'HEAD') return res.writeHead(200, {'Content-Length':body.length, ETag:etag, ...headers}).end();
        res.writeHead(200, headers).end(req.method === 'GET' ? data ?? body : undefined);
      });
    });
    server.setTimeout(5000, socket => socket.destroy());
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => {
      server.close();
      server.closeAllConnections();
    });
    const client = new S3Client({...sparkS3Config(), region:'us-east-1', forcePathStyle:true,
      endpoint:`http://127.0.0.1:${server.address().port}`,
      credentials:{accessKeyId:'FAKELOOPBACK', secretAccessKey:'fake-loopback-only'}});
    t.after(() => client.destroy());
    const blobs = createS3BlobStore({bucket, client:reconciledClient(client, {cpuReadback, reconcileCovers, currentPin, gpuChartPutGo})});
    const operation = steps[0]?.[0] === 'GET' ? blobs.get(objectKey) : blobs.put(objectKey, Buffer.from(body),
      image ? {ifAbsent:true, contentType:'image/ktx2'} : undefined);
    if (reject) await assert.rejects(operation, reject instanceof RegExp ? reject :
      steps.at(-1) === corrupt ? /Converted GET mismatch/ : undefined);
    else if (steps[0]?.[0] === 'GET') assert.ok(body.equals(Buffer.from(await operation)));
    else await operation;
    assert.deepEqual(requests.map(r => r.method), steps.map(([method]) => method));
    let puts = 0, readRetries = 0;
    for (const [i, request] of requests.entries()) {
      assert.equal(request.path, `/${bucket}/${objectKey}`);
      const previous = requests[i - 1];
      if (previous?.method !== request.method) readRetries = 0;
      let retry;
      if (request.method === 'PUT') {
        assert.ok(body.equals(request.body), 'PUT bytes changed');
        if (objectKey !== key && !image && !gpu) continue;
        if (image) assert.equal(request.headers['content-type'], 'image/ktx2');
        assert.equal(request.headers['content-md5'], md5.toString('base64'));
        assert.equal(request.headers['if-none-match'], '*');
        retry = puts++;
        if (retry) assert.deepEqual(steps[i - 1], absent);
      } else if (previous?.method === request.method) {
        assert.ok(['reset', 'interrupted'].includes(steps[i - 1][1]));
        assert.equal(request.headers.connection, 'close');
        assert.ok(request.socket !== previous.socket, 'read retry reused a socket');
        retry = ++readRetries;
      }
      if (retry) {
        const elapsed = request.at - previous.responded;
        const delay = retry === 1 ? 500 : 2000;
        assert.ok(elapsed >= delay - 5, `${request.method} retry after ${elapsed} ms, expected at least ${delay} ms`);
      }
    }
  });
}

const headReset = ['HEAD', 'reset'];
const getReset = ['GET', 'reset'];
const interrupted = ['GET', 'interrupted'];
const corrupt = ['GET', 200, {}, Buffer.alloc(body.length)];
scenario('each verification read has its own three attempts', [reset, headReset, headReset, head, getReset, interrupted, get]);
scenario('new PUT gets a new HEAD budget', [reset, headReset, absent, put, headReset, head, get]);
scenario('CPU converted GET restarts partial body on fresh socket', [interrupted, getReset, get], {cpuReadback:true});
scenario('CPU converted GET exhausts body retries', [interrupted, interrupted, interrupted], {cpuReadback:true, reject:true});
scenario('CPU cover GET reset is terminal', [getReset], {cpuReadback:true, reject:true, objectKey:`playlist-covers/a-${'b'.repeat(40)}.512.ktx2`});
scenario('fresh HEAD retry confirms lost acknowledgment', [reset, headReset, head, get]);
scenario('fresh HEAD retry confirms success', [put, headReset, head, get]);
scenario('fresh HEAD retry confirms existing object', [exists, headReset, head, get]);
scenario('only definitive absence after PUT reset permits rewrite', [reset, headReset, absent, put, head, get]);
scenario('successful PUT verifies HEAD and GET', [put, head, get]);
scenario('existing package verifies HEAD and GET', [exists, head, get]);
scenario('lost acknowledgment verifies without rewriting', [reset, head, get]);
scenario('CPU delegates GET to the baker after matching HEAD', [reset, head], {cpuReadback:true});
scenario('absent after reset retries identical bytes', [reset, absent, put, head, get]);
scenario('late commit on retry requires full verification', [reset, absent, exists, head, get]);
scenario('three absent resets exhaust the budget', [reset, absent, reset, absent, reset, absent], {reject:true});
scenario('wrong local digest sends nothing', [], {reject:true, objectKey:key.replace(sha, '0'.repeat(64))});
const raw = `raw/${'a'.repeat(64)}.zip`;
const base = `converted/${'b'.repeat(64)}.json.gz`;
for (const objectKey of [raw, base]) {
  const label = objectKey.split('/')[0];
  scenario(`GPU ${label} reset is terminal by default`, [reset], {objectKey, reject:true});
  scenario(`GPU ${label} requires explicit GO`, [reset], {objectKey, gpuChartPutGo:'1', reject:true});
  const options = {objectKey, gpuChartPutGo:'GO', gpu:true};
  scenario(`GPU ${label} lost acknowledgment verifies without rewrite`, [reset, head, get], options);
  scenario(`GPU ${label} absent retries identical conditional bytes`, [reset, absent, put, head, get], options);
  scenario(`GPU ${label} existing bytes differ`, [exists, head, corrupt], {...options, reject:/GET mismatch/});
}
for (const [name, steps] of [
  ['third reset', [reset, absent, reset, absent, reset, absent]],
  ['versioned absence', [reset, ['HEAD', 404, version]]],
  ['denied HEAD', [reset, ['HEAD', 403]]],
  ['missing after conflict', [exists, absent]],
  ['unavailable PUT', [['PUT', 503]]],
]) scenario(`GPU stops on ${name}`, steps, {objectKey:base, gpuChartPutGo:'GO', gpu:true, reject:true});
for (const objectKey of [`transient-audio/${sha}`, `${base}.extra`, `raw/${sha}.json.gz`]) {
  scenario(`GPU excludes ${objectKey}`, [reset], {objectKey, gpuChartPutGo:'GO', reject:true});
}
const pin = {mapId:'8824', sourceVersionHash:'b'.repeat(40)};
const stem = `playlist-covers/${pin.mapId}-${pin.sourceVersionHash}`;
const cover = {objectKey:`${stem}.128.ktx2`, image:true, cpuReadback:true,
  reconcileCovers:true, currentPin:() => pin};
scenario('cover reset remains terminal by default even with a pin', [reset],
  {objectKey:cover.objectKey, currentPin:cover.currentPin, reject:true});
scenario('standalone cover GET stays single attempt when enabled', [getReset], {...cover, reject:true});
scenario('CPU cover lost acknowledgment requires full readback', [reset, head, get], cover);
scenario('cover success verifies even with CPU readback', [put, head, get], {...cover, objectKey:`${stem}.256.ktx2`});
scenario('cover absent then late commit verifies exact bytes', [reset, absent, exists, head, get],
  {...cover, objectKey:`${stem}.512.ktx2`, cpuReadback:false});
scenario('cover retries only after definitive absence', [reset, headReset, absent, put, head, interrupted, get], cover);
for (const [name, steps, reject = true] of [
  ['third absent reset', [reset, absent, reset, absent, reset, absent]],
  ['missing after success', [put, absent]],
  ['missing after conflict', [exists, absent]],
  ['versioned absence', [reset, ['HEAD', 404, version]]],
  ['delete marker', [reset, ['HEAD', 404, {'x-amz-delete-marker':'true'}]]],
  ['denied HEAD', [reset, ['HEAD', 403]]],
  ['read conflict', [exists, head, ['GET', 412]], /Cover verification precondition failed/],
  ['wrong length', [reset, ['HEAD', 200, {'Content-Length':1}]], /Cover HEAD mismatch/],
  ['opaque ETag', [exists, ['HEAD', 200, {ETag:'"opaque"'}]], /Cover HEAD mismatch/],
  ['different existing bytes', [exists, head, corrupt], /Cover GET mismatch/],
  ['versioned GET', [put, head, ['GET', 200, version]]],
  ['conflicting PUT', [['PUT', 409]]],
]) scenario(`cover stops on ${name}`, steps, {...cover, reject});
for (const [name, currentPin] of [
  ['missing pin', undefined], ['wrong map', () => ({...pin, mapId:'a'})],
  ['wrong version', () => ({...pin, sourceVersionHash:'c'.repeat(40)})],
]) scenario(`cover sends nothing for ${name}`, [], {...cover, currentPin, reject:/Cover pin mismatch/});
for (const objectKey of [`${stem}.256.png`, `${stem}.64.ktx2`, `${stem}.128.ktx2.extra`,
  `playlist-covers/8824-${'b'.repeat(39)}.128.ktx2`, `other/8824-${pin.sourceVersionHash}.128.ktx2`]) {
  scenario(`no reconciliation for ${objectKey}`, [reset], {...cover, objectKey, image:false, reject:true});
}

for (const [name, steps] of [
  ['missing after success', [put, absent]],
  ['missing after precondition failure', [exists, absent]],
  ['wrong size', [reset, ['HEAD', 200, {'Content-Length':body.length + 1}]]],
  ['wrong ETag', [exists, ['HEAD', 200, {ETag:`"${'0'.repeat(32)}"`}]]],
  ['multipart ETag', [put, ['HEAD', 200, {ETag:`"${md5.toString('hex')}-1"`}]]],
  ['wrong bytes of equal size', [reset, head, corrupt]],
  ['complete but short GET', [put, head, ['GET', 200, {}, body.subarray(1)]]],
  ['versioned PUT', [['PUT', 200, version]]],
  ['versioned HEAD', [reset, ['HEAD', 200, version]]],
  ['versioned GET', [exists, head, ['GET', 200, version]]],
  ['versioned absence', [reset, ['HEAD', 404, version]]],
  ['delete marker', [reset, ['HEAD', 404, {'x-amz-delete-marker':'true'}]]],
  ['unknown encryption', [reset, ['HEAD', 200, {'x-amz-server-side-encryption':'aws:kms'}]]],
  ['denied HEAD', [reset, ['HEAD', 403]]],
  ['unknown HEAD status', [reset, ['HEAD', 503]]],
  ['third HEAD reset', [reset, headReset, headReset, headReset]],
  ['HEAD retry denied', [reset, headReset, ['HEAD',403]]],
  ['HEAD retry versioned absence', [reset, headReset, ['HEAD',404,version]]],
  ['HEAD retry missing after success', [put, headReset, absent]],
  ['HEAD retry missing after conflict', [exists, headReset, absent]],
  ['HEAD retry ETag drift', [reset, headReset, ['HEAD', 200, {ETag:`"${'0'.repeat(32)}"`}]]],
  ['third GET reset', [reset, head, getReset, getReset, getReset]],
  ['third interrupted GET body', [put, head, interrupted, interrupted, interrupted]],
  ['GET retry body drift', [reset, head, interrupted, corrupt]],
  ['GET retry versioned', [exists, head, getReset, ['GET', 200, version]]],
  ['GET retry denied', [put, head, getReset, ['GET', 403]]],
  ['missing GET after reset', [reset, head, ['GET', 404]]],
  ['unavailable GET', [put, head, ['GET', 503]]],
  ['denied GET', [put, head, ['GET', 403]]],
  ['denied PUT', [['PUT', 403]]],
  ['conflicting PUT', [['PUT', 409]]],
  ['unavailable PUT', [['PUT', 503]]],
]) scenario(`${name} stops without retry`, steps, {reject:true});
