import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pinnedCatalog } from './pinned-catalog.mjs';

function stores(mapId = '32B4B') {
  const writes = [], checks = [];
  const catalog = {
    getChart: async chartKey => ({ mapId, chartKey }),
    putChart: async row => writes.push(row),
  };
  const takedowns = { get(provider, id) { checks.push([provider, id]); return this.removed; } };
  return { catalog, takedowns, writes, checks };
}

test('catch-up accepts lowercase pins but keeps the original base spelling', async () => {
  for (const id of ['32B4B', '32b4b']) {
    const { catalog, takedowns, writes, checks } = stores(id);
    const pinned = await pinnedCatalog(catalog, takedowns, '32b4b');
    const base = await pinned.getChart('base');
    await pinned.putChart({ ...base, chartKey: 'variant' });
    assert.deepEqual(writes, [{ mapId: id, chartKey: 'variant' }]);
    assert.deepEqual(checks, [['beatsaver', '32b4b'], ['beatsaver', '32b4b']]);
  }
});

test('rejects a different base, rewritten spelling or wrong Daily key', async () => {
  const { catalog, takedowns, writes } = stores();
  const other = await pinnedCatalog(catalog, takedowns, '32b4c');
  await assert.rejects(other.getChart('base'), /Unexpected base map ID/);
  const daily = await pinnedCatalog(catalog, takedowns, '32b4b', 'variant');
  const base = await daily.getChart('base');
  await assert.rejects(daily.putChart({ mapId: '32b4b', chartKey: 'variant' }), /Unexpected output key/);
  await assert.rejects(daily.putChart({ ...base, chartKey: 'wrong' }), /Unexpected output key/);
  assert.equal(writes.length, 0);
});

test('a takedown before the read or before publication stops the write', async () => {
  const { catalog, takedowns, writes } = stores();
  const pinned = await pinnedCatalog(catalog, takedowns, '32b4b');
  const base = await pinned.getChart('base');
  takedowns.removed = true;
  await assert.rejects(pinned.putChart({ ...base, chartKey: 'variant' }), /Takedown 32b4b/);
  await assert.rejects(pinnedCatalog(catalog, takedowns, '32b4b'), /Takedown 32b4b/);
  assert.equal(writes.length, 0);
});
