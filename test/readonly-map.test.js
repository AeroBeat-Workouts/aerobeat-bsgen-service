import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api/handler.js';
import { createAccounts } from '../src/domain/accounts.js';

test('verification cannot provision a first-time external identity', async () => {
  let reads = 0, writes = 0;
  const { resolveIdentity } = createAccounts({ identity: async () => ({ identity: 'new' }), athletes: {
    async findByIdentity() { reads++; return null; },
    async findOrCreateByIdentity() { writes++; return { athleteId: 'created', tier: 'free' }; },
  } });
  const api = createApi({ resolveIdentity, pipeline: { lookup: async () => ({ hit: false }) },
    dmca: { accountStatus: async () => ({ terminated: false }) } });
  for (const route of [path, `${path}/package`]) {
    const result = await api.handle({ method: 'GET', path: route, query: readOnly, headers: { authorization: 'Bearer external' } });
    assert.equal(result.status, 404);
  }
  assert.equal(reads, 2);
  assert.equal(writes, 0);
  assert.equal((await resolveIdentity('external')).subject, 'created');
  assert.equal(writes, 1);
});

const mapId = '63ea';
const hash = 'a'.repeat(40);
const stem = `${mapId}-${hash}`;
const path = `/v1/maps/beatsaver/${mapId}`;
const cover = `/v1/song-covers/beatsaver/${stem}.128.ktx2`;
const base = `https://api.aerobeat-workouts.com/v1/song-covers/beatsaver/${stem}`;
const older = { png: `${base}.256.png`, ktx256: `${base}.256.ktx2`, ktx512: `${base}.512.ktx2` };
const readOnly = { readOnly: '1' };

function fixture({ hit = true, small = true, siblings = true, held = false, published = true, paid = true } = {}) {
  const lookups = [], packages = [], charts = [], files = [];
  const pipeline = {
    async lookup(ref, recipe, options) {
      lookups.push({ ref, recipe, options });
      return hit ? { hit, record: { ...ref, chartKey: 'cached', sourceVersionHash: hash,
        selectedMusicalProfile: recipe.musicalVariants } } : { hit };
    },
    async fetchPackage(record, options) {
      packages.push({ record, options });
      return Buffer.from(JSON.stringify({ selection: record.selectedMusicalProfile ?? null }));
    },
    async isTakenDown() { return held; },
    async storedBeatSaverChart(id, version) {
      charts.push([id, version]);
      return { ready: published && !held && id === mapId && version === hash, beatsaverDifficulties: [] };
    },
    async hasSongCovers(key) { return siblings && key === stem; },
    async hasSongCover128(key) { return small && key === stem; },
    async playlistCover(file) {
      files.push(file);
      return small ? Buffer.from(file) : null;
    },
  };
  const api = createApi({ pipeline, resolveIdentity: async token => token === 'paid'
    ? { subject: 'athlete', tier: 'paid', verified: true } : null,
    fetchSongInfo: async () => ({ available: true, nsfw: false }) });
  const get = (path, query = {}) => api.handle({ method: 'GET', path, query,
    headers: paid ? { authorization: 'Bearer paid' } : {} });
  return { get, lookups, packages, charts, files };
}

test('readOnly reaches both map lookups and package fetch outside the recipe for base and all 18 selections', async () => {
  const profiles = [null];
  for (const mode of ['flow', 'boxing', 'mixed']) for (const lane of ['off', '90', '360']) {
    for (const knees of [false, true]) profiles.push({ profile: 'selected-v1', mode, lane, knees });
  }
  for (const selection of profiles) {
    const { get, lookups, packages } = fixture();
    const query = selection ? { ...readOnly, musicalVariants: JSON.stringify(selection) } : readOnly;
    const metadata = await get(path, query);
    assert.equal(metadata.status, 200, JSON.stringify(selection));
    assert.equal(metadata.body.cache, 'hit');
    assert.deepEqual(metadata.body.selectedMusicalProfile ?? null, selection);
    const result = await get(`${path}/package`, query);
    assert.equal(result.status, 200);
    assert.deepEqual(JSON.parse(result.body.toString()), { selection });
    assert.equal(lookups.length, 2);
    for (const { ref, recipe, options } of lookups) {
      assert.equal(ref.mapId, mapId);
      assert.deepEqual(recipe, selection ? { musicalVariants: selection } : {});
      assert.equal(options?.readOnly, true);
    }
    assert.equal(packages.length, 1);
    assert.equal(packages[0].options?.readOnly, true);
  }
});

test('ordinary requests retain normal reads without cover probes', async () => {
  const { get, lookups, packages, charts } = fixture();
  const metadata = await get(path);
  assert.equal(metadata.status, 200);
  assert.equal(metadata.body.coverVariants, undefined);
  assert.equal((await get(`${path}/package`)).status, 200);
  assert.equal(lookups.length, 2);
  assert.equal(packages.length, 1);
  for (const call of [...lookups, ...packages]) assert.ok(!call.options?.readOnly);
  assert.deepEqual(charts, []);
});

test('read-only misses return 404 without reading a package or cover', async () => {
  const { get, lookups, packages, charts } = fixture({ hit: false });
  const miss = await get(path, readOnly);
  assert.equal(miss.status, 404);
  assert.equal(miss.body.cache, 'miss');
  assert.equal((await get(`${path}/package`, readOnly)).status, 404);
  assert.deepEqual(lookups.map(call => call.options?.readOnly), [true, true]);
  assert.deepEqual(packages, []);
  assert.deepEqual(charts, []);
});

test('read-only does not bypass premium selection access', async () => {
  const { get, lookups } = fixture({ paid: false });
  const query = { ...readOnly, musicalVariants: JSON.stringify({ profile: 'selected-v1', mode: 'boxing', lane: '90', knees: true }) };
  for (const route of [path, `${path}/package`]) assert.equal((await get(route, query)).status, 403);
  assert.deepEqual(lookups, []);
});

test('base metadata advertises exact-version covers, retaining older sets without 128', async () => {
  for (const small of [true, false]) {
    const { get, charts } = fixture({ small });
    const result = await get(path, readOnly);
    assert.equal(result.status, 200);
    assert.deepEqual(charts, [[mapId, hash]]);
    assert.deepEqual(result.body.coverVariants, small ? { ...older, ktx128: `${base}.128.ktx2` } : older);
  }
  for (const options of [{ published: false }, { siblings: false }]) {
    const result = await fixture(options).get(path, readOnly);
    assert.equal(result.status, 200);
    assert.equal(result.body.coverVariants, undefined);
  }
});

test('128 KTX2 requires exact published chart and existing object; no private or taken-down reads', async () => {
  const { get, charts, files } = fixture();
  const result = await get(cover);
  assert.equal(result.status, 200);
  assert.equal(result.headers['content-type'], 'image/ktx2');
  assert.deepEqual(result.body, Buffer.from(`${stem}.128.ktx2`));
  assert.deepEqual(charts, [[mapId, hash]]);
  assert.equal((await get(cover.replace(hash, 'b'.repeat(40)))).status, 404);
  assert.equal((await get(cover.replace('/beatsaver/', '/private/'))).status, 404);
  assert.deepEqual(files, [`${stem}.128.ktx2`]);
  for (const options of [{ held: true }, { published: false }]) {
    const denied = fixture(options);
    assert.equal((await denied.get(cover)).status, 404);
    assert.deepEqual(denied.files, []);
  }
  assert.equal((await fixture({ small: false }).get(cover)).status, 404);
});
