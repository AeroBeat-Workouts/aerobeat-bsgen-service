import test from 'node:test';
import assert from 'node:assert/strict';
import { createPipeline } from '../src/pipeline/generate.js';
import { createApi } from '../src/api/handler.js';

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
    blobs: { async has(key) { assert.equal(key, 'converted/base.json.gz'); state.heads++; return state.exists; } }
  });
  const api = createApi({ pipeline });
  return { state, post: maps => api.handle({ method: 'POST', path: '/v1/charts/readiness', body: { maps } }) };
}

test('Guest Search checks stored versions only, in order, with duplicate and warm cache hits', async () => {
  const { state, post } = fixture();
  const wrong = { ...map, sourceVersionHash: '0'.repeat(40) };
  const missing = { ...map, mapId: 'abc' };
  const response = await post([{ ...map, mapId: '198F3' }, wrong, missing, map]);
  assert.deepEqual(response, { status: 200, body: { maps: [
    { ...map, ready: true }, { ...wrong, ready: false }, { ...missing, ready: false }, { ...map, ready: true }
  ] } });
  assert.equal((await post(Array(50).fill(map))).body.maps.length, 50);
  assert.equal(state.reads, 3);
  assert.equal(state.heads, 1);
  state.denied = true;
  assert.equal((await post([map])).body.maps[0].ready, false);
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
