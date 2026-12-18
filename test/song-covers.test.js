import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api/handler.js';

test('Released song siblings, opener projection and independent search availability', async () => {
  const stem = `abc-${'1'.repeat(40)}`;
  const prefix = `https://api.aerobeat-workouts.com/v1/song-covers/day/${stem}`;
  const coverVariants = { png: `${prefix}.256.png`, ktx256: `${prefix}.256.ktx2`, ktx512: `${prefix}.512.ktx2` };
  const song = { provider: 'beatsaver', mapId: 'abc', coverVariants };
  const p = { id: 'day', status: 'scheduled', songs: [song], cover: 'existing' };
  let held = false, ready = true;
  const api = createApi({ playlists: { archive: async () => [p], daily: async () => p }, pipeline: {
    isTakenDown: async ref => held && ref === song,
    storedBeatSaverChart: async () => ({ ready, beatsaverDifficulties: [] }),
    playlistCover: async file => Buffer.from(file),
  } });
  const get = path => api.handle({ method: 'GET', path });
  const daily = (await get('/v1/playlists/daily')).body;
  assert.deepEqual(daily.coverVariants, coverVariants);
  assert.equal(daily.cover, 'existing');
  for (const url of Object.values(coverVariants)) {
    const path = new URL(url).pathname;
    const result = await get(path);
    assert.equal(result.status, 200);
    assert.equal(result.headers['content-type'], url.endsWith('.png') ? 'image/png' : 'image/ktx2');
    assert.equal(result.body.toString(), path.split('/').pop());
    assert.equal((await get(path.replace('/day/', '/future/'))).status, 404);
  }
  const path = new URL(coverVariants.ktx512).pathname;
  assert.equal((await get(path.replace('512.', '1024.'))).status, 404);
  assert.equal((await get(path.replace('abc-', 'def-'))).status, 404);
  held = true;
  assert.equal((await get(path)).status, 404);
  held = false;
  p.status = 'removed';
  assert.equal((await get(path)).status, 404);
  const search = path.replace('/day/', '/beatsaver/');
  assert.equal((await get(search)).status, 200);
  ready = false;
  assert.equal((await get(search)).status, 404);
});
