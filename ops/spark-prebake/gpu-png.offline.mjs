import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import test from 'node:test';
import {verifyPng} from './gpu-png.mjs';
import {sparkS3Config} from './put-transport.mjs';

const vendor = createRequire(new URL('../vendor/src/index.js',import.meta.url));
const {S3Client,GetObjectCommand,PutObjectCommand} = vendor('@aws-sdk/client-s3');
const body = Buffer.from('89504e470d0a1a0a','hex');
const object = {key:`playlist-covers/321c7-${'a'.repeat(40)}.256.png`,body,
  sha256:createHash('sha256').update(body).digest('hex'),args:[{ifAbsent:true,contentType:'image/png'}]};
const bucket = 'offline';
const defaults = {bucket,object,guard(){},log(){}};

test('three lost PUTs: reconcile immediately and recheck after each backoff on fresh sockets', async t => {
  const events = [], sockets = new Set(), puts = [], waits = [];
  let stored;
  const server = createServer((req,res) => {
    events.push(req.method);
    sockets.add(req.socket);
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      if (req.method === 'PUT') {
        const bytes = Buffer.concat(chunks);
        puts.push([req.headers['if-none-match'],req.headers['content-type'],bytes]);
        if (puts.length <= 3) return req.socket.destroy();
        stored = bytes;
        return res.end();
      }
      if (stored) return res.end(stored);
      res.writeHead(404,{'content-type':'application/xml'});
      res.end('<Error><Code>NoSuchKey</Code><Message>Missing</Message></Error>');
    });
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const s3 = new S3Client({...sparkS3Config(),region:'us-east-1',forcePathStyle:true,
    endpoint:`http://127.0.0.1:${server.address().port}`,
    credentials:{accessKeyId:'offline',secretAccessKey:'offline'}});
  try {
    await verifyPng({...defaults,s3,sleep:async ms => { events.push('wait'); waits.push(ms); }});
  } finally { s3.destroy(); }
  assert.equal(events.join(' '),'GET PUT GET wait GET PUT GET wait GET PUT GET wait GET PUT GET');
  assert.equal(sockets.size,12);
  for (const put of puts) assert.deepEqual(put,['*','image/png',body]);
  for (const [i,base] of [1000,4000,15000].entries()) {
    assert.ok(waits[i] >= base && waits[i] <= base*1.2,`wait ${i+1}: ${waits[i]}ms`);
  }
});

function mock({putError,readback,stopDuringWait=false}) {
  let stopped = false, puts = 0;
  const events = [];
  const s3 = {async send(command,options) {
    if (command instanceof PutObjectCommand) {
      events.push('PUT');
      puts++;
      if (putError) throw putError;
      return {};
    }
    events.push('GET');
    assert.ok(command instanceof GetObjectCommand);
    assert.equal(options?.freshRead,true);
    const bytes = readback?.(puts);
    if (bytes) return {Body:{transformToByteArray:async () => bytes}};
    throw Object.assign(new Error('missing'),{name:'NoSuchKey',$metadata:{httpStatusCode:404},$response:{headers:{}}});
  }};
  return {events,run:() => verifyPng({...defaults,s3,
    guard(){ if (stopped) throw new Error('STOP'); },
    async sleep(){ events.push('wait'); stopped = stopDuringWait; },
  })};
}

const reset = () => new Error('transport failed',{cause:Object.assign(new Error('reset'),{code:'ECONNRESET'})});
const fourAttempts = 'GET PUT GET wait '.repeat(3)+'GET PUT GET';

test('nested reset on final PUT succeeds only after matching readback', async () => {
  const {run,events} = mock({putError:reset(),readback:n => n === 4 && body});
  await run();
  assert.equal(events.join(' '),fourAttempts);
});

test('four resets with no object exhaust the retry budget', async () => {
  const error = reset();
  const {run,events} = mock({putError:error});
  await assert.rejects(run,e => e === error);
  assert.equal(events.join(' '),fourAttempts);
});

test('wrong checksum after reset fails without another PUT', async () => {
  const {run,events} = mock({putError:reset(),readback:n => n && Buffer.alloc(body.length)});
  await assert.rejects(run,/mismatch/i);
  assert.equal(events.join(' '),'GET PUT GET');
});

test('STOP during backoff prevents even the next GET', async () => {
  const {run,events} = mock({putError:reset(),stopDuringWait:true});
  await assert.rejects(run,/STOP/);
  assert.equal(events.join(' '),'GET PUT GET wait');
});

for (const httpStatusCode of [429,503]) {
  test(`HTTP ${httpStatusCode} with a nested reset is not retried`, async () => {
    const error = Object.assign(reset(),{$metadata:{httpStatusCode}});
    const {run,events} = mock({putError:error});
    await assert.rejects(run,e => e === error);
    assert.equal(events.join(' '),'GET PUT');
  });
}
