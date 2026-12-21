import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { ensureSongCovers } from '../src/pipeline/song-covers.js';

const version = 'A'.repeat(40);
const stem = `playlist-covers/abc-${version.toLowerCase()}`;
const zip = zipSync({
  'map/Info.dat': strToU8('{"coverImageFilename":"Cover.ppm"}'),
  'map/cover.ppm': Buffer.concat([Buffer.from('P6\n32 16\n255\n'), Buffer.alloc(32 * 16 * 3, 120)]),
});

test('rejects unpinned or absent input before conversion', async () => {
  await assert.rejects(ensureSongCovers({}, 'abc', null, zip), /Missing BeatSaver cover version/);
  await assert.rejects(ensureSongCovers({ get: async () => null }, 'abc', version), /Missing verified/);
});

// Worker integration: requires the deployed Pillow and ktx CLI, not a fake encoder.
test('verified ZIP produces immutable versioned covers, repairs gaps and checks readback', async () => {
  const stored = new Map();
  const writes = [];
  const blobs = {
    async get(key) { return stored.get(key) ?? null; },
    async put(key, body, options) {
      assert.equal(stored.has(key), false);
      assert.deepEqual(options, { ifAbsent: true, contentType: key.endsWith('.png') ? 'image/png' : 'image/ktx2' });
      writes.push(key);
      stored.set(key, new Uint8Array(body));
    },
  };
  const ensure = bytes => ensureSongCovers(blobs, 'ABC', version, bytes);
  const first = await ensure(zip);
  assert.deepEqual(writes, ['256.png', '128.ktx2', '256.ktx2', '512.ktx2'].map(s => `${stem}.${s}`));
  assert.deepEqual(first.map(c => c.width), [256, 128, 256, 512]);
  for (const cover of first) {
    const body = Buffer.from(stored.get(cover.key));
    assert.equal(cover.reused, false);
    assert.equal(cover.bytes, body.length);
    assert.equal(cover.sha256, createHash('sha256').update(body).digest('hex'));
    if (cover.contentType === 'image/png') {
      assert.equal(body.readUInt32BE(16), cover.width);
      assert.equal(body.readUInt32BE(20), cover.height);
    } else {
      assert.equal(body.readUInt32LE(20), cover.width);
      assert.equal(body.readUInt32LE(24), cover.height);
    }
  }
  writes.length = 0;
  assert.deepEqual(await ensure(), first.map(c => ({ ...c, reused: true })));
  assert.deepEqual(writes, []);
  const key = `${stem}.256.ktx2`;
  stored.delete(key);
  const repaired = await ensure(zip);
  assert.deepEqual(repaired.filter(c => !c.reused).map(c => c.key), [key]);
  assert.deepEqual(writes, [key]);

  writes.length = 0;
  stored.set(key, stored.get(`${stem}.128.ktx2`));
  stored.delete(`${stem}.256.png`);
  await assert.rejects(ensure(zip), /Invalid cover texture or dimensions/);
  assert.deepEqual(writes, []);
  stored.delete(key);
  const put = blobs.put;
  blobs.put = async (...args) => {
    await put(...args);
    stored.get(args[0])[0] ^= 1;
  };
  await assert.rejects(ensure(zip), /Cover readback mismatch/);
  assert.deepEqual(writes, [`${stem}.256.png`]);
});
