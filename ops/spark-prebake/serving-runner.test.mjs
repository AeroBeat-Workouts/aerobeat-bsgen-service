import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {runServing, servingFetch, storedFamilyLoader} from './serving-runner.mjs';

test('serving loader pins the requested version and refuses partial families without repair', async () => {
  const pin = {...first, checkOnly: false};
  let calls = 0;
  const deps = {stores: {}, prepareStoredFamily: async options => {
    assert.equal(options.repair, false);
    assert.equal(options.pin, pin);
    calls++;
    return {selected: []};
  }};
  assert.throws(() => storedFamilyLoader([pin, pin], deps), /duplicate_family_pin/);
  const load = storedFamilyLoader([pin], deps);
  await assert.rejects(load(second), /missing_family_pin/);
  await assert.rejects(load(first), /incomplete_job/);
  assert.equal(calls, 1);
});

const env = {AEROBEAT_SERVING_BEARER: 'synthetic-reader'};
const first = {mapId: '570', sourceVersionHash: 'a'.repeat(40)};
const second = {...first, sourceVersionHash: 'b'.repeat(40)};
const api = 'https://api.aerobeat-workouts.com/v1';
const sha = value => createHash('sha256').update(value).digest('hex');

// Enough real family data to reach the first lookup through the verifier.
function family(pair) {
  const base = {...pair, provider: 'beatsaver', recipe: {}, bsgenVersion: '1.5.3', converterVersion: '2',
    chartKey: sha('base'), inputDigest: sha('zip'), packageBlobKey: 'base.gz', packageSha256: sha('pkg')};
  const selected = [];
  for (const mode of ['boxing', 'flow', 'mixed']) for (const lane of ['off', '90', '360']) {
    for (const knees of [false, true]) {
      const profile = {profile: 'selected-v1', mode, lane, knees};
      selected.push({...base, chartKey: sha(JSON.stringify(profile)), recipe: {musicalVariants: profile},
        selectedMusicalProfile: profile, baseChartKey: base.chartKey, basePackageSha256: base.packageSha256,
        variantHeuristicVersion: '1.2.3'});
    }
  }
  return {base, selected, covers: {ktx128: sha('128'), ktx256: sha('256'), ktx512: sha('512')},
    getBlob: () => assert.fail('unexpected blob read')};
}

async function collect(songs, options) {
  const rows = [];
  for await (const row of runServing(songs, {env, readOnlyConfirmed: true, ...options})) rows.push(row);
  return rows;
}

test('confirmation, reader and pacing are mandatory before loading', async () => {
  let reads = 0;
  const run = options => collect([first], {loadActiveFamily: () => reads++, fetchImpl: () => reads++, ...options});
  await assert.rejects(run({readOnlyConfirmed: 'true'}), /read_only_route_unconfirmed/);
  await assert.rejects(run({env: {}}), /missing_or_invalid_reader/);
  await assert.rejects(run({intervalMs: 0}), /invalid_interval/);
  assert.equal(reads, 0);
});

test('only pinned map requests get credentials; public covers receive no inherited headers', () => {
  const calls = [];
  const get = servingFetch({env, fetchImpl: (url, options) => calls.push({url, options})});
  const options = {method: 'GET', headers: {Authorization: 'unexpected'}, redirect: 'follow'};
  const map = `${api}/maps/beatsaver/570`;
  get(`${map}?readOnly=1`, options);
  get(`${map}/package?readOnly=1&musicalVariants=x`, options);
  get(`${api}/song-covers/beatsaver/570-${first.sourceVersionHash}.128.ktx2`, options);
  assert.throws(() => get(map, options), /unexpected_serving_request/);
  assert.throws(() => get(`${map}?readOnly=1`, {method: 'POST'}), /unexpected_serving_request/);
  assert.throws(() => get(`${map.replace('.com', '.com.invalid')}?readOnly=1`, options), /unexpected_serving_request/);
  assert.deepEqual(calls.map(c => c.options.headers.Authorization), ['Bearer synthetic-reader', 'Bearer synthetic-reader', undefined]);
  assert.ok(calls.every(c => c.options.redirect === 'error'));
});

test('serial, deduplicated attempts share one throttle across versions and never retry', async () => {
  const events = [];
  const rows = await collect([first, first, second], {
    loadActiveFamily: async pair => { events.push(pair); return family(pair); },
    intervalMs: 1250, sleep: ms => events.push(ms),
    fetchImpl: async (url, options) => {
      events.push([url, options.method, options.headers.Authorization]);
      if (events.length === 2) return new Response('private detail', {status: 503});
      throw new Error('synthetic-reader');
    },
  });
  const request = [`${api}/maps/beatsaver/570?readOnly=1`, 'GET', 'Bearer synthetic-reader'];
  assert.deepEqual(events, [first, request, second, 1250, request]);
  assert.deepEqual(rows, [
    {...first, ok: false, stage: 'lookup.base', reason: 'http_503'},
    {...second, ok: false, stage: 'lookup.base', reason: 'read_or_decode_failed'},
  ]);
});

test('reject invalid songs, suppress loader secrets and refuse a stale family before GET', async () => {
  const loaded = [];
  let requests = 0;
  const rows = await collect([{...first, provider: 'upload'}, {...first, mapId: 'private'},
    {...first, extra: 'not for logging'}, second], {
    loadActiveFamily: pair => {
      loaded.push(pair);
      if (loaded.length === 1) throw new Error('synthetic-reader');
      return family(first);
    },
    fetchImpl: () => requests++,
  });
  assert.equal(requests, 0);
  assert.deepEqual(loaded, [first, second]);
  const invalid = {ok: false, stage: 'preflight', reason: 'invalid_song'};
  assert.deepEqual(rows, [invalid, invalid,
    {...first, ok: false, stage: 'active_family', reason: 'load_failed'},
    {...second, ok: false, stage: 'active_family', reason: 'identity_mismatch'},
  ]);
});
