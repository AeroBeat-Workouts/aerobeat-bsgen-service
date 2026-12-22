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
const {S3Client} = vendor('@aws-sdk/client-s3');
const bucket = 'loopback-only';
const body = Buffer.alloc(308256, 0x5a);
const sha = createHash('sha256').update(body).digest('hex');
const key = `converted/${'a'.repeat(64)}/${sha}.json.gz`;
const md5 = createHash('md5').update(body).digest();
const etag = `"${md5.toString('hex')}"`;
const version = {'x-amz-version-id':'v1'};
const reset = ['PUT', 'reset'];
const absent = ['HEAD', 404];
const put = ['PUT', 200];
const exists = ['PUT', 412];
const head = ['HEAD', 200];
const get = ['GET', 200];

function scenario(name, steps, {reject = false, objectKey = key, cpuReadback = false} = {}) {
  test(name, {timeout:15000}, async t => {
    const requests = [];
    const server = createServer((req, res) => {
      const [, status, headers, data] = steps[requests.length] ?? [];
      const request = {method:req.method, path:req.url.split('?')[0], headers:req.headers, at:performance.now()};
      requests.push(request);
      const chunks = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        request.body = Buffer.concat(chunks);
        request.responded = performance.now();
        if (status === 'reset') return req.socket.destroy();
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
    const blobs = createS3BlobStore({bucket, client:reconciledClient(client, {cpuReadback})});
    const upload = blobs.put(objectKey, Buffer.from(body));
    if (reject) await assert.rejects(upload);
    else await upload;
    assert.deepEqual(requests.map(r => r.method), steps.map(([method]) => method));
    let attempts = 0;
    for (const [i, request] of requests.entries()) {
      assert.equal(request.path, `/${bucket}/${objectKey}`);
      if (request.method !== 'PUT') continue;
      assert.deepEqual(request.body, body);
      if (objectKey !== key) continue;
      assert.equal(request.headers['content-md5'], md5.toString('base64'));
      assert.equal(request.headers['if-none-match'], '*');
      if (attempts) {
        const elapsed = request.at - requests[i - 1].responded;
        const delay = attempts === 1 ? 500 : 2000;
        assert.ok(elapsed >= delay - 5, `retry after ${elapsed} ms, expected at least ${delay} ms`);
      }
      attempts++;
    }
  });
}

scenario('successful PUT verifies HEAD and GET', [put, head, get]);
scenario('existing package verifies HEAD and GET', [exists, head, get]);
scenario('lost acknowledgment verifies without rewriting', [reset, head, get]);
scenario('CPU delegates GET to the baker after matching HEAD', [reset, head], {cpuReadback:true});
scenario('absent after reset retries identical bytes', [reset, absent, put, head, get]);
scenario('late commit on retry requires full verification', [reset, absent, exists, head, get]);
scenario('three absent resets exhaust the budget', [reset, absent, reset, absent, reset, absent], {reject:true});
scenario('wrong local digest sends nothing', [], {reject:true, objectKey:key.replace(sha, '0'.repeat(64))});
scenario('cover reset is not reconciled', [reset], {reject:true, objectKey:`playlist-covers/a-${'b'.repeat(40)}.512.ktx2`});

for (const [name, steps] of [
  ['missing after success', [put, absent]],
  ['missing after precondition failure', [exists, absent]],
  ['wrong size', [reset, ['HEAD', 200, {'Content-Length':body.length + 1}]]],
  ['wrong ETag', [exists, ['HEAD', 200, {ETag:`"${'0'.repeat(32)}"`}]]],
  ['multipart ETag', [put, ['HEAD', 200, {ETag:`"${md5.toString('hex')}-1"`}]]],
  ['wrong bytes of equal size', [reset, head, ['GET', 200, {}, Buffer.alloc(body.length)]]],
  ['versioned PUT', [['PUT', 200, version]]],
  ['versioned HEAD', [reset, ['HEAD', 200, version]]],
  ['versioned GET', [exists, head, ['GET', 200, version]]],
  ['versioned absence', [reset, ['HEAD', 404, version]]],
  ['delete marker', [reset, ['HEAD', 404, {'x-amz-delete-marker':'true'}]]],
  ['unknown encryption', [reset, ['HEAD', 200, {'x-amz-server-side-encryption':'aws:kms'}]]],
  ['denied HEAD', [reset, ['HEAD', 403]]],
  ['unknown HEAD status', [reset, ['HEAD', 503]]],
  ['HEAD reset', [reset, ['HEAD', 'reset']]],
  ['GET reset', [reset, head, ['GET', 'reset']]],
  ['denied GET', [put, head, ['GET', 403]]],
  ['denied PUT', [['PUT', 403]]],
  ['conflicting PUT', [['PUT', 409]]],
  ['unavailable PUT', [['PUT', 503]]],
]) scenario(`${name} stops without retry`, steps, {reject:true});
