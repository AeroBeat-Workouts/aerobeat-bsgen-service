// Run beside the other Spark offline tests with the isolated service and vendor trees.
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync, gzipSync} from 'node:zlib';
import {packageScores, scoreKey} from '../service/src/pipeline/score-package.js';
import {fixture} from './gpu-fixture.offline.mjs';
import {publishEligible, stageEligible} from './gpu-split.mjs';
import {createScorePut, putBaseScores} from './publish-scores.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const timing = {anchorMs:0, tempoSegments:[{startBeat:0, bpm:120}], stopSegments:[],
  timeSignatureSegments:[{startBeat:0, numerator:4, denominator:4}]};
const entry = difficulty => ({difficulty, package:{packageId:difficulty, song:{timing}, charts:[
  {mode:'flow', beats:[0, 1, 2].map(start => ({start, type:'note'}))},
  {mode:'boxing', prototype:{rulesetId:'boxing_collider_v1'}, beats:[{start:0, type:'guard'}, {start:1, type:'hook_left'}]},
]}});
const bundle = {packages:['Easy', 'Hard'].map(entry)};
const baseBytes = gzipSync(JSON.stringify(bundle));
const baseSha = sha(baseBytes);
const expected = gzipSync(JSON.stringify(packageScores(bundle, bundle, undefined)));

function harness(put) {
  const events = [], stored = new Map([['base', baseBytes]]);
  const args = {blobs:{get:async key => stored.get(key) ?? null}, baseKey:'base', baseSha, mapId:'ac1',
    log:event => events.push(event), put:put ?? (async (key, body) => stored.set(key, body))};
  return {events, stored, args};
}

test('writes the base score file the service reads', async () => {
  const {events, stored, args} = harness();
  assert.deepEqual(await putBaseScores(args), {status:'score-written'});
  const key = `song-scores/v1/${baseSha}.json.gz`;
  assert.equal(scoreKey(baseSha), key);
  assert.deepEqual(stored.get(key), expected);
  assert.deepEqual(Object.keys(JSON.parse(gunzipSync(stored.get(key)))), ['Easy', 'Hard']);
  assert.deepEqual(events, [{mapId:'ac1', key, status:'score-written', bytes:expected.length}]);
});

test('a hung write is bounded and only logs a failure', async () => {
  const {events, args} = harness(() => new Promise(() => {}));
  assert.deepEqual(await putBaseScores({...args, timeoutMs:50}), {status:'score-failure'});
  assert.equal(events.at(-1).reason, 'timeout');
});

test('setup is opt-in and never throws', async () => {
  const {scorePutFromEnv} = await import('./publish-scores.mjs');
  assert.equal(await scorePutFromEnv({}, assert.fail), undefined);
  const events = [];
  // A broken setup (bad bucket config can still construct; force a failure with a throwing env getter).
  const env = {SCORE_PUT:'GO', get CHART_BUCKET() { throw Error('no bucket'); }};
  assert.equal(await scorePutFromEnv(env, event => events.push(event)), undefined);
  assert.equal(events[0].status, 'score-setup-failure');
});

test('a changed or missing base is skipped without a write', async () => {
  for (const bytes of [Buffer.from('other'), null]) {
    let puts = 0;
    const {events, stored, args} = harness(async () => { puts++; });
    stored.set('base', bytes);
    assert.deepEqual(await putBaseScores(args), {status:'score-skipped', reason:'base digest'});
    assert.equal(puts, 0);
    assert.equal(events[0].status, 'score-skipped');
  }
});

test('put and scoring failures only log; they never throw', async () => {
  const {events, args} = harness(async () => { throw Error('lost'); });
  assert.deepEqual(await putBaseScores(args), {status:'score-failure'});
  assert.deepEqual(events, [{mapId:'ac1', key:scoreKey(baseSha), status:'score-failure', reason:'lost'}]);
  const broken = gzipSync(JSON.stringify({packages:[{difficulty:'Easy', package:{}}]}));
  const bad = harness(assert.fail);
  bad.stored.set('base', broken);
  assert.deepEqual(await putBaseScores({...bad.args, baseSha:sha(broken)}), {status:'score-failure'});
  assert.deepEqual(await putBaseScores({...bad.args, log:() => { throw Error('journal'); }, blobs:null}), {status:'score-failure'});
});

// Minimal S3 double: records commands, rejects a second PUT with 412 like IfNoneMatch.
function s3Double({existing, headChecksum} = {}) {
  const sent = [], objects = new Map(existing ? [[existing.key, existing.body]] : []);
  return {sent, objects, async send(command) {
    const name = command.constructor.name, input = command.input;
    sent.push({name, input});
    if (name === 'PutObjectCommand') {
      if (objects.has(input.Key)) throw Object.assign(Error('PreconditionFailed'), {$metadata:{httpStatusCode:412}});
      objects.set(input.Key, input.Body);
      return {};
    }
    if (name === 'HeadObjectCommand') return {ChecksumSHA256:headChecksum};
    const bytes = objects.get(input.Key);
    return {Body:{transformToByteArray:async () => new Uint8Array(bytes)}};
  }};
}

test('S3 writer is create-only with a SHA-256 checksum and reads back', async () => {
  const key = scoreKey(baseSha), checksum = Buffer.from(sha(expected), 'hex').toString('base64');
  const s3 = s3Double();
  await createScorePut(s3, 'bucket')(key, expected);
  assert.deepEqual(s3.sent.map(c => c.name), ['PutObjectCommand', 'GetObjectCommand']);
  const {Body, ...put} = s3.sent[0].input;
  assert.deepEqual(put, {Bucket:'bucket', Key:key, IfNoneMatch:'*', ContentType:'application/gzip', ChecksumSHA256:checksum});
  assert.deepEqual(Buffer.from(Body), expected);
  await assert.rejects(createScorePut(s3, 'bucket')('converted/x.json.gz', expected), /Unexpected score key/);
});

test('412 is accepted only for the identical existing file', async () => {
  const key = scoreKey(baseSha), checksum = Buffer.from(sha(expected), 'hex').toString('base64');
  const same = s3Double({existing:{key, body:expected}, headChecksum:checksum});
  const {events, args} = harness(createScorePut(same, 'bucket'));
  assert.deepEqual(await putBaseScores(args), {status:'score-written'});
  assert.deepEqual(same.sent.map(c => c.name), ['PutObjectCommand', 'HeadObjectCommand', 'GetObjectCommand']);
  assert.deepEqual(same.sent[1].input, {Bucket:'bucket', Key:key, ChecksumMode:'ENABLED'});
  assert.equal(events[0].status, 'score-written');
  const other = gzipSync('{}');
  for (const double of [s3Double({existing:{key, body:other}, headChecksum:Buffer.from(sha(other), 'hex').toString('base64')}),
    s3Double({existing:{key, body:other}})]) {
    const run = harness(createScorePut(double, 'bucket'));
    assert.deepEqual(await putBaseScores(run.args), {status:'score-failure'});
    assert.match(run.events[0].reason, /differs|readback mismatch/);
    assert.deepEqual(double.objects.get(key), other);
  }
});

test('GPU publication writes the real base score file; a score failure leaves the switch unchanged', async t => {
  const root = await mkdtemp(join(tmpdir(), 'publish-scores-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  const input = await fixture(root);
  const {dir} = await stageEligible(input, join(root, 'spool'), {maxBytes:50000000});
  const {row, blobs} = input;
  async function run(scorePut) {
    let active = [];
    const events = [];
    const result = await publishEligible(dir, {...input, start:0, cutoff:900000, now:() => 1, scorePut,
      sourceDetail:async () => ({id:row.mapId, versions:[{state:'Published', hash:row.sourceVersionHash}]}),
      update:async ({ExpressionAttributeValues:v}) => ({Attributes:{id:row.id, attempts:1, leaseId:v[':newLease'], leaseExpiresAt:v[':end']}}),
      catalog:{getChart:async key => active.find(r => r.chartKey === key) ?? null},
      publishFamily:async ({records}) => { active = records; },
      queue:{complete:async () => {}}, log:event => events.push(event)});
    return {result, events, base:active[0]};
  }
  const failed = await run(async () => { throw Error('S3 unavailable'); });
  assert.deepEqual(failed.result, {status:'switched', mapId:row.mapId});
  assert.deepEqual(failed.events.filter(e => e.status).map(e => e.status), ['score-failure']);
  assert.deepEqual((await run()).events.filter(e => e.status), []);

  const written = new Map();
  const {result, events, base} = await run(async (key, body) => written.set(key, body));
  assert.deepEqual(result, {status:'switched', mapId:row.mapId});
  const key = scoreKey(base.packageSha256);
  assert.deepEqual([...written.keys()], [key]);
  assert.deepEqual(events.filter(e => e.status), [{mapId:row.mapId, key, status:'score-written', bytes:written.get(key).length}]);
  const real = JSON.parse(gunzipSync(await blobs.get(base.packageBlobKey)));
  assert.deepEqual(written.get(key), gzipSync(JSON.stringify(packageScores(real, real, undefined))));
  const scores = JSON.parse(gunzipSync(written.get(key)));
  assert.deepEqual(Object.keys(scores).sort(), real.packages.map(p => p.difficulty).sort());
  for (const level of Object.values(scores)) assert(level.xr.forward > 0 && level.boxing.camera.selected >= 0);
});
