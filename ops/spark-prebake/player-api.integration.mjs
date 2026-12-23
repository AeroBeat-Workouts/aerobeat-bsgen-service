// Offline Preview bundle with test-only exports. No Lambda initialization or cloud stores.
import test from 'node:test';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {createApi, createQueueEstimator} from './preview.mjs';
import {harness, ref, recipe, requested} from './fixture.mjs';

async function setup(t) {
  const {pipeline, queue, calls, catalog, blobs} = await harness(t);
  const counters = {charges:0, lists:0, wakes:0};
  const {handle} = createApi({pipeline,
    resolveIdentity:async tier => tier ? {subject:'fixture', tier} : null,
    fetchSongInfo:async () => ({available:true, nsfw:false}),
    usage:{charge:async () => counters.charges++},
    onQueued:async () => counters.wakes++,
    queueEstimate:createQueueEstimator({list:async () => {counters.lists++; return queue.list();}, get:id=>queue.get(id)}),
  });
  async function request(method, location, tier, body) {
    const url = new URL(location, 'https://fixture.invalid');
    return handle({method, path:url.pathname, query:Object.fromEntries(url.searchParams),
      headers:tier ? {authorization:`Bearer ${tier}`} : {}, body});
  }
  const post = (input,tier) => request('POST','/v1/requests',tier,{...ref,recipe:input});
  const poll = (response,tier) => request('GET',response.headers.location,tier);
  return {pipeline,queue,calls,counters,post,poll,request,catalog,blobs};
}

test('public guest base, paid selection join, ETA and cached result', async t => {
  const {pipeline,queue,calls,counters,post,poll,request,catalog,blobs} = await setup(t);
  const {musicalAnalysisVersion} = recipe;
  const ordinary = {stars:recipe.stars};
  const selection = {...recipe,musicalVariants:requested};
  const base = await post(ordinary);
  assert.equal(base.status,202,JSON.stringify(base.body));
  assert.equal(base.body.counted,false);
  assert.equal(base.body.etaSeconds,null);
  assert.equal(base.headers.location,`/v1/requests/${base.body.jobId}`);
  assert.equal((await queue.get(base.body.jobId)).payload.recipe.musicalAnalysisVersion,musicalAnalysisVersion);
  assert.equal((await post(selection,'guest')).body.code,'forbidden_tier');
  const joined = await post(selection,'paid');
  assert.equal(joined.status,202,JSON.stringify(joined.body));
  assert.equal(joined.body.jobId,base.body.jobId);
  assert.equal(joined.body.counted,false);
  assert.equal((await queue.get(base.body.jobId)).priority,2);
  assert.deepEqual(counters,{charges:0,lists:0,wakes:2});
  assert.equal((await poll(joined)).body.code,'forbidden_tier');
  const waiting = await poll(joined,'paid');
  assert.equal(waiting.status,200,JSON.stringify(waiting.body));
  assert.equal(waiting.body.queuePosition,1);
  assert.ok(waiting.body.etaSecondsMin > 0 && waiting.body.etaSecondsMax >= waiting.body.etaSecondsMin);
  assert.equal(counters.lists,1);
  const result = await pipeline.processNext();
  assert.equal(result.ok,true,result.error);
  for (const [response,tier] of [[base,undefined],[joined,'paid']]) {
    const done = await poll(response,tier);
    assert.equal(done.body.state,'done',JSON.stringify(done.body));
    assert.equal(done.body.chartKey,response.body.chartKey);
    assert.equal('etaSeconds' in done.body,false);
    if (tier) assert.deepEqual(done.body.selectedMusicalProfile,requested);
    const path = `/v1/maps/beatsaver/${ref.mapId}`;
    const query = new URLSearchParams({readOnly:'1',stars:recipe.stars.join(',')});
    if (tier) query.set('musicalVariants',JSON.stringify(requested));
    const get = (suffix,identity) => request('GET',`${path}${suffix}?${query}`,identity);
    if (tier) {
      for (const suffix of ['', '/package']) assert.equal((await get(suffix,'guest')).body.code,'forbidden_tier');
    }
    const lookup = await get('','paid');
    assert.equal(lookup.status,200,JSON.stringify(lookup.body));
    assert.equal(lookup.body.chartKey,done.body.chartKey);
    assert.equal(lookup.body.packageSha256,done.body.packageSha256);
    assert.deepEqual(lookup.body.selectedMusicalProfile,done.body.selectedMusicalProfile);
    const pkg = await get('/package','paid');
    assert.equal(pkg.status,200,pkg.body?.message);
    const record = await catalog.getChart(done.body.chartKey);
    const stored = await blobs.get(record.packageBlobKey);
    const sha = bytes => createHash('sha256').update(bytes).digest('hex');
    assert.equal(sha(stored),lookup.body.packageSha256);
    assert.equal(sha(pkg.body),pkg.headers['x-aerobeat-sha256']);
    assert.deepEqual(Buffer.from(pkg.body),gunzipSync(stored));
  }
  const cached = await post(selection,'paid');
  assert.equal(cached.status,200,JSON.stringify(cached.body));
  assert.equal(cached.body.chartKey,joined.body.chartKey);
  assert.equal(cached.body.counted,false);
  assert.equal(calls.model,1);
  assert.deepEqual(counters,{charges:0,lists:1,wakes:2});
});

test('explicit null stays unanalysed and failed polls retain classification', async t => {
  const {queue,post,poll} = await setup(t);
  const response = await post({stars:recipe.stars,musicalAnalysisVersion:null});
  assert.equal(response.status,202,JSON.stringify(response.body));
  const job = await queue.claim();
  assert.equal(job.id,response.body.jobId);
  assert.equal(job.payload.recipe.musicalAnalysisVersion,null);
  await queue.fail(job.id,job.leaseId,'Worker lost');
  // The local store lacks Dynamo's lastErrorCode column.
  const get = queue.get.bind(queue);
  queue.get = async id => ({...await get(id),lastErrorCode:'worker_lost'});
  const failed = await poll(response);
  assert.equal(failed.body.state,'failed');
  assert.equal(failed.body.code,'worker_lost');
  assert.equal(failed.body.retryable,true);
  assert.equal('etaSeconds' in failed.body,false);
});
