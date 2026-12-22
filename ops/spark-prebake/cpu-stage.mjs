import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export function eligibility(error) {
  const message = error.message ?? '';
  if (message === 'Taken down') return 'takedown';
  if (message.startsWith('No eligible ')) return 'no_opportunity';
  if (message.startsWith('Rulebook Mixed needs ')) {
    if (message.includes('before the final 30 seconds')) return 'mixed_final30';
    if (message.includes('after knee priority')) return 'mixed_knee_priority';
    return 'mixed_anchor';
  }
}

// The installed baker calls putChart only after generating every pending
// variant. Buffer its provisional blobs until that boundary. Covers use the
// ordinary store after publication. A failed selection discards the whole map.
export function stageCpu({catalog, blobs, takedowns}, pin, journal) {
  const pending = new Map();
  let published = false;
  return {takedowns, blobs:{...blobs,
    get:key => pending.get(key) ?? blobs.get(key),
    async put(key, body, ...args) {
      if (!key.startsWith('converted/')) return blobs.put(key, body, ...args);
      const digest = sha(body);
      assert(!published && !pending.has(key) && pending.size < 18 && !args.length);
      assert(/^converted\/[a-f0-9]{64}\/[a-f0-9]{64}\.json\.gz$/.test(key) && key.endsWith(`/${digest}.json.gz`));
      pending.set(key, Buffer.from(body));
      journal({event:'candidate', key});
      return {sha256:digest};
    },
  }, catalog:{...catalog,
    async putChart(record) {
      if (!published) {
        assert(pending.has(record.packageBlobKey));
        for (const [key, bytes] of pending) {
          let verified = false;
          try {
            const stored = await blobs.put(key, bytes);
            assert.equal(stored.sha256, sha(bytes));
            const read = await blobs.get(key);
            assert(read && bytes.equals(read) && sha(read) === stored.sha256);
            verified = true;
          } finally { journal({event:'variant-readback', key, verified}); }
        }
        const base = await catalog.getChart(pin.chartKey);
        assert(base?.packageSha256 === pin.packageSha256 && base.sourceVersionHash === pin.sourceVersionHash);
        pending.clear();
        published = true;
      }
      return catalog.putChart(record);
    },
  }};
}
