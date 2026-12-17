import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api/handler.js';
import { createPlaylists } from '../src/domain/playlists.js';

const draft = { id: 'day', title: 'Night Run', themeNotes: 'private', songs: [
  { provider: 'beatsaver', mapId: '12', title: 'Artist - Begin', bpm: 100 },
  { provider: 'beatsaver', mapId: '13', title: 'Sprint', bpm: 155 }] };

test('curator draft derives copy, updates pace and preserves authored text', async () => {
  let saved;
  const playlists = createPlaylists({ store: { get: async () => saved, put: async p => { saved = p; } } });
  await playlists.createDraft(draft, 'editor');
  assert.equal(saved.description, 'Night Run opens with Begin. Pick up the pace with Sprint.');
  await playlists.createDraft({ ...draft, songs: [...draft.songs].reverse() }, 'editor');
  assert.equal(saved.description, 'Night Run opens with Sprint. Ease back with Begin.');
  await playlists.createDraft({ ...draft, description: '  Follow the bass.  ' }, 'editor');
  await playlists.createDraft(draft, 'editor');
  assert.equal(saved.description, 'Follow the bass.');
});

test('draft keeps ambiguous titles and describes the final tempo transition', async () => {
  let saved;
  const playlists = createPlaylists({ store: { get: async () => null, put: async p => { saved = p; } } });
  await playlists.createDraft({ id: 'daily-2027-01-31', title: 'Radiant Signals', songs: [
    { provider: 'beatsaver', mapId: '242c9', title: 'Zedd - Clarity - Zedd ft. Foxes', bpm: 128 },
    { provider: 'beatsaver', mapId: '1311', title: 'Subtact - Restart', bpm: 155 },
    { provider: 'beatsaver', mapId: '33321', title: 'YOASOBI - Idol', bpm: 166 },
    { provider: 'beatsaver', mapId: 'a90b', title: 'TheFatRat - Xenogenesis', bpm: 145 },
  ] }, 'editor');
  assert.equal(saved.description, 'Radiant Signals opens with Zedd - Clarity - Zedd ft. Foxes. Ease back with Xenogenesis.');
});

test('all four public routes expose description and cover, not notes or removed content', async () => {
  const p = { ...draft, songs: [{ ...draft.songs[0], video: 'https://media.example.org/song.webm' }, draft.songs[1]],
    status: 'scheduled', description: 'Follow the bass.',
    coverLarge: { webp: 'https://example.org/art.webp', ktx2: 'https://example.org/art.ktx2' },
    cover: 'https://cfcdn.beatsaver.com/172b9d6d206a3fb679426b2934daad3191b10ec7.jpg' };
  const removed = { ...p, id: 'gone', status: 'removed', date: '2026-12-01', removed: { previousStatus: 'scheduled' } };
  const playlists = { daily: async () => p, archive: async () => [p], get: async id => id === 'gone' ? removed : p, today: async () => '2026-12-15' };
  const api = createApi({ playlists, activity: { since: async () => [] }, resolveIdentity: async () => null });
  for (const path of ['', '/daily', '/popular', '/day', '/gone']) {
    const { status, body } = await api.handle({ method: 'GET', path: '/v1/playlists' + path });
    assert.equal(status, 200);
    const row = body.playlists?.[0] ?? body;
    assert.equal(row.description, path === '/gone' ? undefined : p.description);
    assert.equal(row.cover, path === '/gone' ? undefined : p.cover);
    assert.deepEqual(row.coverLarge, path === '/gone' ? undefined : p.coverLarge);
    assert.deepEqual(row.songs, path === '/gone' ? [] : p.songs);
    assert.ok(!('themeNotes' in row));
  }
  delete p.coverLarge;
  assert.ok(!('coverLarge' in (await api.handle({ method: 'GET', path: '/v1/playlists/daily' })).body));
});

test('playlist artwork serves only linked released files and honors opener takedown', async () => {
  const prefix = '/v1/playlist-covers/day/';
  const p = { ...draft, id: 'day', status: 'scheduled', coverLarge: {} };
  const reads = [];
  let held = false;
  const api = createApi({ playlists: { archive: async () => [p] }, pipeline: {
    isTakenDown: async ref => held && ref === p.songs[0],
    playlistCover: async file => { reads.push(file); return Uint8Array.of(7); },
  }, resolveIdentity: async () => null });
  const get = path => api.handle({ method: 'GET', path });
  for (const ext of ['webp', 'ktx2']) {
    const file = 'a'.repeat(64) + '.' + ext;
    p.coverLarge[ext] = 'https://example.org' + prefix + file;
    const res = await get(prefix + file);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], `image/${ext}`);
    assert.deepEqual(res.body, Uint8Array.of(7));
    assert.equal(reads.at(-1), file);
    assert.equal((await get(prefix + file.replace('a', 'b'))).status, 404);
    assert.equal((await get(prefix.replace('day', 'future') + file)).status, 404);
    held = true;
    assert.equal((await get(prefix + file)).status, 404);
    held = false;
  }
  assert.equal((await get(prefix + '../secret')).status, 404);
  assert.equal(reads.length, 2);
});
