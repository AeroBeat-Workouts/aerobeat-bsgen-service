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

test('all four public routes expose description, not notes or removed content', async () => {
  const p = { ...draft, status: 'scheduled', description: 'Follow the bass.' };
  const removed = { ...p, id: 'gone', status: 'removed', date: '2026-12-01', removed: { previousStatus: 'scheduled' } };
  const playlists = { daily: async () => p, archive: async () => [p], get: async id => id === 'gone' ? removed : p, today: async () => '2026-12-15' };
  const api = createApi({ playlists, activity: { since: async () => [] }, resolveIdentity: async () => null });
  for (const path of ['', '/daily', '/popular', '/day', '/gone']) {
    const { status, body } = await api.handle({ method: 'GET', path: '/v1/playlists' + path });
    assert.equal(status, 200);
    const row = body.playlists?.[0] ?? body;
    assert.equal(row.description, path === '/gone' ? undefined : p.description);
    assert.ok(!('themeNotes' in row));
  }
});
