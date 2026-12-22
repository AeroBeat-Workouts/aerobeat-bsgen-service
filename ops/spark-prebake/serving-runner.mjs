import {createServingVerifier, readActiveFamily} from './verify-serving.mjs';

// Use pinned public rows only. Serving verification never invokes repair or a provider.
export function storedFamilyLoader(pins, {prepareStoredFamily, stores, converter}) {
  const byVersion = new Map();
  for (const pin of pins) {
    const key = `${pin.mapId}:${pin.sourceVersionHash}`;
    if (byVersion.has(key)) throw new Error('duplicate_family_pin');
    byVersion.set(key, pin);
  }
  return async ({mapId, sourceVersionHash}) => {
    const pin = byVersion.get(`${mapId}:${sourceVersionHash}`);
    if (!pin) throw new Error('missing_family_pin');
    const out = await prepareStoredFamily({pin, stores, converter, repair: false});
    return readActiveFamily(out, stores.catalog, stores.blobs);
  };
}

const origin = 'https://api.aerobeat-workouts.com';

// Covers live on the same host as entitled map reads. Never forward the
// reader's credentials based on origin alone, or follow a redirect.
export function servingFetch({env = process.env, fetchImpl = fetch} = {}) {
  const token = env.AEROBEAT_SERVING_BEARER;
  if (typeof token !== 'string' || !token || /\s/.test(token)) throw new Error('missing_or_invalid_reader');
  return (url, {method, signal}) => {
    const target = new URL(url);
    const map = /^\/v1\/maps\/beatsaver\/[a-f0-9]{1,16}(?:\/package)?$/.test(target.pathname);
    const cover = target.pathname.startsWith('/v1/song-covers/beatsaver/');
    if (method !== 'GET' || target.origin !== origin || target.username || target.password ||
        !(cover || (map && target.searchParams.getAll('readOnly').join(',') === '1'))) {
      throw new Error('unexpected_serving_request');
    }
    const headers = map ? {Authorization: `Bearer ${token}`} : {};
    return fetchImpl(target.href, {method, signal, headers, redirect: 'error'});
  };
}

// Consume public BeatSaver {mapId, sourceVersionHash} pairs in priority order.
// loadActiveFamily(pair) must return the result of readActiveFamily for this
// exact version. Configuration errors stop the run before any catalog reads.
export async function* runServing(songs, {loadActiveFamily, readOnlyConfirmed, env, fetchImpl, intervalMs, sleep} = {}) {
  if (readOnlyConfirmed !== true) throw new Error('read_only_route_unconfirmed');
  if (typeof loadActiveFamily !== 'function') throw new Error('missing_family_loader');
  const verify = createServingVerifier({readOnlyConfirmed, noRepairQuery: {readOnly: '1'},
    fetchImpl: servingFetch({env, fetchImpl}), intervalMs, sleep});
  const seen = new Set();
  for await (const song of songs) {
    const {mapId, sourceVersionHash, provider = 'beatsaver'} = song ?? {};
    if (provider !== 'beatsaver' || typeof mapId !== 'string' || !/^[a-f0-9]{1,16}$/.test(mapId) ||
        typeof sourceVersionHash !== 'string' || !/^[a-f0-9]{40}$/.test(sourceVersionHash)) {
      yield {ok: false, stage: 'preflight', reason: 'invalid_song'};
      continue;
    }
    const key = `${mapId}:${sourceVersionHash}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const pair = {mapId, sourceVersionHash};
    let family;
    try {
      family = await loadActiveFamily({...pair});
    } catch {
      yield {...pair, ok: false, stage: 'active_family', reason: 'load_failed'};
      continue;
    }
    if (family?.base?.mapId !== mapId || family.base.sourceVersionHash !== sourceVersionHash) {
      yield {...pair, ok: false, stage: 'active_family', reason: 'identity_mismatch'};
      continue;
    }
    yield {...pair, ...await verify(family)};
  }
}
