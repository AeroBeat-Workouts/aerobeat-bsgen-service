import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAchievements } from '../src/domain/achievements.js';
import { normalizeEvent } from '../src/domain/activity.js';
import { createLocalSocialStore } from '../src/local/settings-picks.js';

const zone = 'America/New_York';
const song = { kind: 'song_play', song: 'beatsaver:abc', completed: true, partial: false, context: 'workout' };
const radio = { ...song, context: 'radio', stationId: 'dance', slot: 3, durationSec: 180, joinedAtSec: 0 };

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'daily-workout-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const social = createLocalSocialStore({ root });
  const awards = createAchievements({ social, now: () => Date.parse('2026-12-24T18:00Z') });
  const post = (body, at = '2026-12-22T04:59Z') => awards.onActivity('a', normalizeEvent(body, 'a', () => Date.parse(at)), zone);
  return { social, awards, post };
}

test('whole songs mark each local day once without granting workout or seasonal awards', async t => {
  const { social, awards, post } = await fixture(t);
  assert.deepEqual(await post({ kind: 'song_play', song: song.song, completed: true }), { counted: false });
  assert.deepEqual((await awards.progress('a', zone)).days, [true, false, false, false, false, false, false]);
  await post(radio, '2026-12-22T05:00Z'); // Tuesday midnight, same UTC date as Monday's song.
  await post(song, '2026-12-23T01:00Z'); // Still Tuesday locally.
  assert.deepEqual((await awards.progress('a', zone)).days, [true, true, false, false, false, false, false]);
  assert.equal((await awards.progress('b', zone)).completedDays, 0);
  const rows = await social.query('achievements#a', 'day#');
  assert.deepEqual(rows.map(r => r.at).sort(), ['2026-12-22T04:59:00.000Z', '2026-12-22T05:00:00.000Z']);
  const view = await awards.view('a', 'paid');
  assert.equal(view.completedWorkouts, 0);
  assert.ok(view.achievements.every(a => a.earnedAt === null));
  await awards.forget('a');
  assert.equal((await awards.progress('a', zone)).completedDays, 0);
});

test('missing or invalid write timezone falls back to UTC without overwriting the first song', async t => {
  const { awards, social } = await fixture(t);
  const event = { ...song, at: '2026-12-22T04:59:00.000Z' };
  await awards.onActivity('a', event);
  await awards.onActivity('a', { ...event, at: '2026-12-22T05:00:00.000Z' }, 'invalid');
  assert.deepEqual((await social.query('achievements#a', 'day#')).map(r => r.at), [event.at]);
});

test('mid-song joins, partial or incomplete plays and non-workout contexts earn no day', async t => {
  const { awards, post } = await fixture(t);
  await post({ ...radio, joinedAtSec: 19, completed: false, partial: true });
  await post({ ...song, partial: true });
  await post({ ...song, completed: false });
  for (const context of ['preview', 'test', 'replay']) await post({ ...song, context });
  assert.equal((await awards.progress('a', zone)).completedDays, 0);
});

test('prior completion days survive and only distinct full workouts advance First Steps and Aero', async t => {
  const { awards, post } = await fixture(t);
  const summary = { kind: 'playlist_play', playlist: 'daily', completed: true, partial: false, context: 'workout' };
  await post({ ...summary, completionId: 'old' });
  const tuesday = '2026-12-22T12:00Z';
  await post(song, tuesday);
  for (const completionId of ['two', 'two', 'three', 'four']) await post({ ...summary, completionId }, tuesday);
  const view = await awards.view('a', 'free');
  assert.equal(view.completedWorkouts, 4);
  assert.equal(view.achievements.find(a => a.id === 'first-steps').earnedAt, '2026-12-22T04:59:00.000Z');
  assert.equal(view.achievements.find(a => a.id === 'aero').earnedAt, null);
  await post({ ...summary, completionId: 'five' }, tuesday);
  assert.ok((await awards.view('a', 'paid')).earnedThemeIds.includes('frutiger-aero'));
  assert.equal((await awards.progress('a', zone)).completedDays, 2);
});
