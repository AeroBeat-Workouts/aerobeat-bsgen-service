import test from 'node:test';
import assert from 'node:assert/strict';
import { createPipeline } from '../src/pipeline/generate.js';
import { createApi } from '../src/api/handler.js';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

test('Stored mapper charts use exact levels, original audio and normal moderation without generated lookup', async () => {
  const id = '570', hash = 'a'.repeat(40);
  const source = { provider: 'beatsaver', sourceId: id, sourceVersionHash: hash };
  const bytes = gzipSync(JSON.stringify({ songFilename: 'song.egg', audioContentHash: 'sha256:' + 'b'.repeat(64),
    packages: ['Normal', 'Expert'].map(difficulty => ({ difficulty, package: { source } })) }));
  const sha = createHash('sha256').update(bytes).digest('hex');
  const index = Buffer.from(JSON.stringify({ [id]: { hash, sha, archiveSha256: 'd'.repeat(64), difficulties: [2, 4], url: `https://r2cdn.beatsaver.com/${hash}.zip` } }));
  let denied = false, nsfw = false;
  const pipeline = createPipeline({ takedowns: { get: async () => denied }, catalog: { listByMap: async () => [] },
    blobs: { get: async key => key.endsWith('/index.json') ? index : bytes } });
  const api = createApi({ pipeline, fetchSongInfo: async () => ({ available: true, nsfw }) });
  const get = difficulty => api.handle({ method: 'GET', path: `/v1/maps/beatsaver/${id}/package`, query: { charts: 'beatsaver', difficulty } });
  assert.deepEqual(await pipeline.storedBeatSaverChart(id, hash), { ready: false, beatsaverDifficulties: [2, 4] });
  assert.deepEqual((await pipeline.storedBeatSaverChart(id, 'c'.repeat(40))).beatsaverDifficulties, []);
  const result = await get('4');
  assert.equal(result.status, 200);
  const bundle = JSON.parse(result.body);
  assert.deepEqual(bundle.packages.map(p => p.difficulty), ['Expert']);
  assert.equal(bundle.chartFallback, false);
  assert.equal(bundle.audioManifest.source.archiveSha256, 'd'.repeat(64));
  assert.equal(bundle.audioManifest.verify.sha256, 'b'.repeat(64));
  assert.equal((await get('3')).status, 404);
  assert.equal((await get('1')).status, 400);
  nsfw = true;
  assert.equal((await get('4')).status, 403);
  denied = true;
  assert.deepEqual((await pipeline.storedBeatSaverChart(id, hash)).beatsaverDifficulties, []);
});

const map = { mapId: '198f3', sourceVersionHash: '09246637fa63ac55aa518718fd1eb4b876960480' };
function fixture() {
  const state = { denied: false, reads: 0, heads: 0, exists: true };
  const pipeline = createPipeline({
    takedowns: { get: async () => state.denied },
    catalog: { async listByMap(provider, mapId) {
      state.reads++;
      if (mapId !== map.mapId) return [];
      return [{ ...map, provider, packageBlobKey: 'converted/base.json.gz', difficulties: ['Easy'] }];
    } },
    blobs: { async get() { return null; }, async has(key) {
      if (key.endsWith('.128.ktx2')) return state.smallCover === true;
      if (key.startsWith('playlist-covers/')) return state.covers === true;
      assert.equal(key, 'converted/base.json.gz'); state.heads++; return state.exists;
    } }
  });
  const api = createApi({ pipeline });
  return { state, search: query => api.handle({ method: 'GET', path: '/v1/beatsaver/search', query }),
    post: maps => api.handle({ method: 'POST', path: '/v1/charts/readiness', body: { maps } }) };
}

test('Guest combined Search refreshes pages while warm readiness still respects takedowns', async t => {
  const { state, search } = fixture();
  const requests = [];
  const doc = { id: map.mapId.toUpperCase(), versions: [{ hash: map.sourceVersionHash.toUpperCase() }] };
  const wrong = { ...doc, versions: [{ hash: '0'.repeat(40) }, ...doc.versions] };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    return Response.json({ docs: [doc, wrong, doc], info: { total: requests.length } });
  });
  const query = { q: 'a & b', tags: 'pop,dance', order: 'Rating' };
  const first = await search(query);
  assert.equal(first.status, 200);
  assert.equal(first.headers['cache-control'], 'no-store');
  assert.deepEqual(first.body.docs, [doc, wrong, doc]);
  assert.deepEqual(first.body.readiness.map(r => r.ready), [true, false, true]);
  assert.deepEqual(first.body.readiness[0], { ...map, ready: true, beatsaverDifficulties: [] });
  assert.equal(requests[0].url, 'https://api.beatsaver.com/search/text/0?q=a+%26+b&pageSize=20&order=Rating&tags=pop%2Cdance');
  assert.equal(requests[0].options.headers, undefined);
  assert.equal((await search({ ...query, tags: 'rock' })).body.info.total, 2);
  assert.match(requests[1].url, /text\/0\?.*tags=rock$/);
  assert.equal(state.reads, 2);
  state.denied = true;
  assert.deepEqual((await search({ ...query, page: '1' })).body.readiness.map(r => r.ready), [false, false, false]);
  assert.match(requests[2].url, /text\/1\?/);
});

test('Combined Search validates before fetch, keeps unknown rows distinct and rejects upstream failures', async t => {
  const api = createApi({ pipeline: { storedBeatSaverChart: async () => { throw new Error('offline'); } } });
  const search = query => api.handle({ method: 'GET', path: '/v1/beatsaver/search', query });
  const docs = [{ id: map.mapId, versions: [{ hash: map.sourceVersionHash }] }];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ docs }));
  for (const query of [{ page: '../' }, { q: 'x'.repeat(257) }, { pageSize: '100' }, { order: 'bad' }]) {
    assert.equal((await search(query)).status, 400);
  }
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual((await search()).body, { docs, readiness: [] });
  fetch.mock.mockImplementation(async () => new Response('', { status: 429 }));
  assert.equal((await search()).status, 502);
});

test('Guest Search checks stored versions only, in order, with duplicate and warm cache hits', async () => {
  const { state, post } = fixture();
  const wrong = { ...map, sourceVersionHash: '0'.repeat(40) };
  const missing = { ...map, mapId: 'abc' };
  const response = await post([{ ...map, mapId: '198F3' }, wrong, missing, map]);
  assert.deepEqual(response, { status: 200, body: { maps: [
    { ...map, ready: true, beatsaverDifficulties: [] }, { ...wrong, ready: false, beatsaverDifficulties: [] },
    { ...missing, ready: false, beatsaverDifficulties: [] }, { ...map, ready: true, beatsaverDifficulties: [] }
  ] } });
  assert.equal((await post(Array(50).fill(map))).body.maps.length, 50);
  assert.equal(state.reads, 3);
  assert.equal(state.heads, 1);
  state.denied = true;
  assert.equal((await post([map])).body.maps[0].ready, false);
});

test('Search only links stored siblings of a ready version and honors takedowns on warm hits', async () => {
  const { state, post } = fixture();
  state.covers = true;
  const [hit, miss] = (await post([map, { ...map, sourceVersionHash: '0'.repeat(40) }])).body.maps;
  const base = `https://api.aerobeat-workouts.com/v1/song-covers/beatsaver/${map.mapId}-${map.sourceVersionHash}`;
  assert.deepEqual(hit.coverVariants, { png: `${base}.256.png`, ktx256: `${base}.256.ktx2`, ktx512: `${base}.512.ktx2` });
  assert.equal(miss.coverVariants, undefined);
  state.smallCover = true;
  assert.equal((await post([map])).body.maps[0].coverVariants.ktx128, `${base}.128.ktx2`);
  state.denied = true;
  assert.equal((await post([map])).body.maps[0].coverVariants, undefined);
});

test('Catalog record without an object is not ready', async () => {
  const { state, post } = fixture();
  state.exists = false;
  assert.equal((await post([map])).body.maps[0].ready, false);
});

test('Reject invalid and oversized batches before reading storage', async () => {
  const { state, post } = fixture();
  for (const maps of [undefined, [], [null], [map, { ...map, mapId: '../x' }], [{ ...map, sourceVersionHash: 'a' }], Array(51).fill(map)]) {
    assert.equal((await post(maps)).status, 400);
  }
  assert.equal(state.reads, 0);
});
