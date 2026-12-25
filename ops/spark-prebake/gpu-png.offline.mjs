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

async function loopback(t,{lostPuts=0,resetReadback=false}) {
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
        if (puts.length <= lostPuts) return req.socket.destroy();
        stored = bytes;
        return res.end();
      }
      if (stored && resetReadback) {
        resetReadback = false;
        return req.socket.destroy(); // No response headers or HTTP status.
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
  return {events,sockets,puts,waits};
}

test('successful PUT then status-free GET reset: retry only the read on a fresh socket', async t => {
  const {events,sockets,puts,waits} = await loopback(t,{resetReadback:true});
  assert.equal(events.join(' '),'GET PUT GET wait GET');
  assert.equal(sockets.size,4);
  assert.deepEqual(puts,[['*','image/png',body]]);
  assert.ok(waits[0] >= 1000 && waits[0] <= 1200);
});

test('three lost PUTs: reconcile immediately and recheck after each backoff on fresh sockets', async t => {
  const {events,sockets,puts,waits} = await loopback(t,{lostPuts:3});
  assert.equal(events.join(' '),'GET PUT GET wait GET PUT GET wait GET PUT GET wait GET PUT GET');
  assert.equal(sockets.size,12);
  for (const put of puts) assert.deepEqual(put,['*','image/png',body]);
  for (const [i,base] of [1000,4000,15000].entries()) {
    assert.ok(waits[i] >= base && waits[i] <= base*1.2,`wait ${i+1}: ${waits[i]}ms`);
  }
});

function mock({putError,readback,stopDuringWait=false}) {
  let stopped = false, puts = 0;
  const events = [], waits = [];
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
  return {events,waits,run:() => verifyPng({...defaults,s3,
    guard(){ if (stopped) throw new Error('STOP'); },
    async sleep(ms){ events.push('wait'); waits.push(ms); stopped = stopDuringWait; },
  })};
}

const reset = () => new Error('transport failed',{cause:Object.assign(new Error('reset'),{code:'ECONNRESET'})});
const fourAttempts = 'GET PUT GET wait '.repeat(3)+'GET PUT GET';
const fourReads = 'GET wait GET wait GET wait GET';

test('initial GET exhaustion stops after four reads without a blind PUT', async () => {
  const error = reset();
  const {run,events,waits} = mock({readback(){ throw error; }});
  await assert.rejects(run,e => e === error);
  assert.equal(events.join(' '),fourReads);
  for (const [i,base] of [1000,4000,15000].entries()) {
    assert.ok(waits[i] >= base && waits[i] <= base*1.2,`GET wait ${i+1}: ${waits[i]}ms`);
  }
});

test('each presence check gets four reads; exhausted readback never repeats the PUT', async () => {
  const error = reset();
  let initialReads = 0;
  const {run,events} = mock({readback(puts) {
    if (puts || ++initialReads < 4) throw error;
    return undefined; // Definitive NoSuchKey on the fourth initial GET.
  }});
  await assert.rejects(run,e => e === error);
  assert.equal(events.join(' '),`${fourReads} PUT ${fourReads}`);
});

test('retried GET must still match the PNG digest after successful PUT', async () => {
  let reads = 0;
  const {run,events} = mock({readback(puts) {
    if (!puts) return undefined;
    if (++reads === 1) throw reset();
    return Buffer.alloc(body.length);
  }});
  await assert.rejects(run,/mismatch/i);
  assert.equal(events.join(' '),'GET PUT GET wait GET');
});

test('STOP during GET backoff prevents another read or write', async () => {
  const {run,events} = mock({stopDuringWait:true,readback(){ throw reset(); }});
  await assert.rejects(run,/STOP/);
  assert.equal(events.join(' '),'GET wait');
});

for (const httpStatusCode of [429,503]) {
  test(`GET HTTP ${httpStatusCode} with a nested reset stops without retry or write`, async () => {
    const error = Object.assign(reset(),{$metadata:{httpStatusCode}});
    const {run,events} = mock({readback(){ throw error; }});
    await assert.rejects(run,e => e === error);
    assert.equal(events.join(' '),'GET');
  });
}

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
