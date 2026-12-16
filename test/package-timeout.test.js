import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api/handler.js';

const range = { rangeTimedOut: true, nsfw: false };
for (const [name, info, known, status] of [
  ['range timeout with safe catalog match', range, true, 200],
  ['range timeout without safe match', range, false, 503],
  ['range timeout without fresh safety flag', { rangeTimedOut: true }, true, 503],
  ['metadata timeout', new DOMException('Timed out', 'TimeoutError'), true, 503],
  ['archive 404', { available: false }, true, 403],
  ['NSFW', { ...range, nsfw: true }, true, 403],
  ['takedown', range, true, 410],
  ['premium', range, true, 403],
]) test(`guest cached package: ${name}`, async () => {
  let reads = 0, probes = 0;
  const api = createApi({
    pipeline: {
      lookup: async () => ({ hit: true, record: { provider: 'beatsaver', mapId: '133b', packageSha256: 'test' } }),
      isTakenDown: async () => name === 'takedown',
      fetchPackage: async () => { reads++; return new Uint8Array([1]); },
    },
    resolveIdentity: async () => null,
    fetchSongInfo: async (key, options) => {
      probes++;
      assert.equal(key, 'beatsaver:133b');
      assert.equal(options.packageProbe, true);
      if (info instanceof Error) throw info;
      return info;
    },
    activity: { getSongInfo: async key => known && key === 'beatsaver:133b' ? { available: true, nsfw: false } : null },
  });
  const response = await api.handle({ method: 'GET', path: '/v1/maps/beatsaver/133b/package',
    query: name === 'premium' ? { modes: 'boxing' } : {} });
  assert.equal(response.status, status, JSON.stringify(response.body));
  if (status === 503) assert.equal(response.body.retryable, true);
  assert.equal(reads, Number(status === 200));
  assert.equal(probes, Number(!['premium', 'takedown'].includes(name)));
});
