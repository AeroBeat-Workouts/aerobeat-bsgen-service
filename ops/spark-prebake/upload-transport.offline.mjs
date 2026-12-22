// Run beside cpu-worker.mjs in the isolated candidate, not against a live bucket.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {Agent, createServer} from 'node:http';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {runCpuShard} from './cpu-worker.mjs';
import {createS3BlobStore} from '../vendor/src/index.js';

const vendor = createRequire(new URL('../vendor/src/index.js', import.meta.url));
const {S3Client} = vendor('@aws-sdk/client-s3');
const {NodeHttpHandler} = createRequire(vendor.resolve('@aws-sdk/client-s3'))('@smithy/node-http-handler');
const bucket = 'loopback-only';
const variants = [4096, 32768, 131072, 65536].map((size, i) => {
  const body = Buffer.alloc(size, i + 1);
  const digest = createHash('sha256').update(body).digest('hex');
  return {key:`converted/${'a'.repeat(64)}/${digest}.json.gz`, body};
});
const lost = variants.at(-1);

import {reconciledClient, sparkS3Config} from './put-transport.mjs';

for (const mode of ['default pool', 'fresh', 'Spark PUT', 'Spark absent', 'Spark bad readback']) {
  const cpu = mode === 'Spark bad readback';
  const fresh = mode !== 'default pool';
  test(`lost PUT acknowledgment stops CPU shard (${mode})`,
    {timeout:15000}, async t => {
      const requests = [], objects = new Map(), sockets = new Set();
      const server = createServer((req, res) => {
        const path = req.url.split('?')[0];
        requests.push(`${req.method} ${path}`);
        sockets.add(req.socket);
        const chunks = [];
        req.on('data', chunk => chunks.push(chunk));
        req.on('end', () => {
          if (req.method === 'PUT') {
            if (mode === 'Spark absent' && path === `/${bucket}/${lost.key}`) return req.socket.destroy();
            objects.set(path, Buffer.concat(chunks));
            // Commit the entire body, then drop the response even on a fresh socket.
            if (path === `/${bucket}/${lost.key}`) return req.socket.destroy();
            res.end();
          } else if (cpu && req.method === 'HEAD' && objects.has(path)) {
            const data = objects.get(path);
            res.writeHead(200, {'Content-Length':data.length, ETag:`"${createHash('md5').update(data).digest('hex')}"`}).end();
          } else if (req.method === 'GET' && objects.has(path)) {
            res.end(cpu && path === `/${bucket}/${lost.key}` ? Buffer.alloc(lost.body.length) : objects.get(path));
          } else res.writeHead(400).end();
        });
      });
      server.setTimeout(5000, socket => socket.destroy());
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      t.after(() => {
        server.close();
        server.closeAllConnections();
      });
      const client = new S3Client({region:'us-east-1', forcePathStyle:true, maxAttempts:1,
        endpoint:`http://127.0.0.1:${server.address().port}`,
        credentials:{accessKeyId:'FAKELOOPBACK', secretAccessKey:'fake-loopback-only'},
        ...(mode.startsWith('Spark') ? sparkS3Config() : fresh && {requestHandler:new NodeHttpHandler({httpAgent:new Agent({keepAlive:false})})})});
      t.after(() => client.destroy());
      const blobs = createS3BlobStore({bucket, client:cpu ? reconciledClient(client, {cpuReadback:true}) : client});
      const rows = ['a','b'].map(mapId => ({mapId, spark:'d', tier:'popular',
        pin:{mapId, provider:'beatsaver', checkOnly:false, chartKey:mapId.repeat(64),
          sourceVersionHash:mapId.repeat(40), packageSha256:mapId.repeat(64)}}));
      const events = [], visited = [], switches = [];
      const start = performance.now();
      await assert.rejects(runCpuShard({rows, spark:'d', tier:'popular', repair:true,
        stopped:()=>false, log:event=>events.push(event), provider:{},
        stores:{blobs, takedowns:{}, catalog:{putChart:record=>switches.push(record)}},
        async prepareStoredFamily({pin, stores}) {
          visited.push(pin.mapId);
          for (const {key, body} of variants) {
            await stores.blobs.put(key, body);
            // Avoid building a huge assertion diff for the deliberately corrupt response.
            const readback = Buffer.from(await stores.blobs.get(key));
            if (!readback.equals(body)) throw new Error('variant readback mismatch');
          }
          await stores.catalog.putChart(pin);
        },
      }), /CPU shard requires reconciliation/);
      t.diagnostic(`${requests.length} requests, ${sockets.size} sockets, ${Math.round(performance.now()-start)} ms`);
      const expected = variants.flatMap(({key}) => [`PUT /${bucket}/${key}`, `GET /${bucket}/${key}`]);
      if (cpu) {
        assert.deepEqual(requests, variants.flatMap(({key}) => ['PUT','HEAD','GET'].map(m=>`${m} /${bucket}/${key}`)));
        assert.deepEqual(visited, ['a']);
        assert.deepEqual(switches, []);
        assert.deepEqual(events.map(e=>e.status), ['stop']);
        return;
      }
      assert.deepEqual(requests, expected.slice(0, -1));
      assert.deepEqual(objects.get(`/${bucket}/${lost.key}`), mode === 'Spark absent' ? undefined : lost.body);
      assert.equal(sockets.size, mode.startsWith('Spark') ? 5 : fresh ? requests.length : 1);
      assert.deepEqual(visited, ['a']);
      assert.deepEqual(switches, []);
      assert.deepEqual(events.map(e=>e.status), ['endpoint-error', 'stop']);
      assert.equal(events[1].reason, 'endpoint');
      const failure = events[0];
      assert.equal(failure.endpoint, 's3.put');
      assert.equal(failure.error, 'ECONNRESET');
      assert.equal(failure.objectKey, lost.key);
      assert.equal(failure.bytes, lost.body.length);
      assert.equal(failure.reusedSocket, !fresh);
      assert.equal(failure.attempts, 1);
    });
}
