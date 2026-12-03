// Local HTTP integration: actual createApi/domain/file stores; synthetic identity/data.
// Real HTTP is not intercepted. New check cases use explicit metadata/chart-miss fixtures.
// No AWS, production token, generated-chart or installed acceptance is claimed.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from '../src/api/handler.js';
import { createFriends } from '../src/domain/friends.js';
import { createFriendGraph } from '../src/domain/friend-graph.js';
import { createPlaylists } from '../src/domain/playlists.js';
import { createLocalSocialStore, createLocalActivityStore, createLocalRatingStore, createLocalSettingsStore, createLocalPlaylistStore } from '../src/local/settings-picks.js';
const root = await mkdtemp(join(tmpdir(), 'aerobeat-api013-http-'));
const who = { paid: { subject: 'paid', tier: 'paid', verified: true }, free: { subject: 'free', tier: 'free', verified: true }, child: { subject: 'child', tier: 'free', verified: true }, admin: { subject: 'local-admin', tier: 'admin', roles: ['admin'], verified: true } };
const social = createLocalSocialStore({ root });
const activity = createLocalActivityStore({ root });
const ratings = createLocalRatingStore({ root });
const settings = createLocalSettingsStore({ root }), playlistStore = createLocalPlaylistStore({ root });
const playlists = createPlaylists({ store: playlistStore, settings });
const friends = createFriends({ social, removeAccount: async (id) => { delete who[id]; } });
const fixtureInfo = {};
const api = createApi({ pipeline: { async lookup() { return { hit: false }; } }, friends, graph: createFriendGraph({ social }), activity, ratings, playlists, settings, fetchSongInfo: async (key) => fixtureInfo[key] ?? null, resolveIdentity: async (token) => who[token] ?? null });
const server = createServer(async (req, res) => {
  try {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    const u = new URL(req.url, 'http://localhost');
    const result = await api.handle({ method: req.method, path: u.pathname, query: Object.fromEntries(u.searchParams), headers: req.headers, body: raw ? JSON.parse(raw) : undefined });
    res.writeHead(result.status, { 'content-type': 'application/json', ...result.headers });
    res.end(JSON.stringify(result.body));
  } catch (e) { res.writeHead(500); res.end(JSON.stringify({ message: e.message })); }
});
server.listen(0, '127.0.0.1'); await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;
let checks = 0;
const ok = (test, label) => { assert.ok(test, label); checks++; console.log('PASS', label); };
const call = async (method, path, token, body) => {
  const r = await fetch(base + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json', 'x-aerobeat-actor': 'local-http-proof' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, body: await r.json() };
};
try {
  ok((await call('GET', '/v1/me', 'paid')).body.birthday === null, 'unknown birthday is null');
  ok((await call('PUT', '/v1/me/age', 'paid', { year: 1988, month: 2, day: 29 })).status === 200, 'valid leap-day accepted over HTTP');
  let me = (await call('GET', '/v1/me', 'paid')).body;
  ok(JSON.stringify(me.birthday) === JSON.stringify({ month: 2, day: 29 }) && !JSON.stringify(me).includes('1988'), 'own birthday has month/day but no year');
  ok(!Object.hasOwn((await call('GET', '/v1/friends/me', 'paid')).body, 'birthday'), 'friends view does not expose birthday');
  ok((await call('PUT', '/v1/me/age', 'paid', { year: 1989, month: 2, day: 29 })).status === 400, 'invalid Gregorian day rejected');
  ok((await call('PUT', '/v1/me/age', 'paid', { year: 1988, month: 2, day: null })).status === 400, 'explicit null day rejected');
  await call('PUT', '/v1/me/age', 'paid', { year: 1989, month: 2 });
  ok((await call('GET', '/v1/me', 'paid')).body.birthday.day === 29, 'legacy same-month correction preserves known day');
  await call('PUT', '/v1/me/age', 'paid', { year: 1989, month: 3 });
  ok((await call('GET', '/v1/me', 'paid')).body.birthday === null, 'legacy different-month correction clears unknown day');
  const before = (await call('GET', '/v1/rating', 'paid')).body;
  const event = { kind: 'song_play', song: 'beatsaver:local013', mode: 'flow', input: 'vr', ratingKey: 'flow-vr', durationSec: 200, sections: [{ stars: 5, notes: 50, s: 1 }], difficulty: { mode: 'fixed', level: 'Expert' } };
  const fixed = await call('POST', '/v1/activity', 'paid', event);
  ok(fixed.status === 201, 'paid fixed workout accepted');
  const after = (await call('GET', '/v1/rating', 'paid')).body;
  ok(JSON.stringify(after) === JSON.stringify(before), 'fixed workout leaves complete adaptive rating view unchanged');
  ok((await call('GET', '/v1/community', 'paid')).body.global.minutes > 0, 'fixed workout contributes community minutes');
  ok((await activity.recent('paid', '2000')).length === 1, 'fixed workout recorded once in actual file activity store');
  ok((await call('POST', '/v1/activity', 'free', { ...event, paid: true, tier: 'paid' })).status === 403, 'free cannot spoof entitlement for fixed activity');
  who.paid.tier = 'free';
  ok((await call('POST', '/v1/activity', 'paid', event)).status === 403, 'downgraded account cannot post fixed activity');
  const automatic = { ...event }; delete automatic.difficulty;
  ok((await call('POST', '/v1/activity', 'free', automatic)).status === 201, 'missing difficulty remains Automatic/backward compatible');
  const removal = await call('PUT', '/v1/me/age', 'child', { year: 2020, month: 1, day: 1 });
  ok(removal.status === 200 && removal.body.removed === true && (await call('GET', '/v1/me', 'child')).status === 401, 'under13 still removes synthetic account');
  // Owned synthetic reviewed fixtures only; production records are never touched.
  for (const status of ['approved', 'derrick_pending', 'scheduled']) {
    const id = `local-title-${status}`;
    const fixture = { id, title: 'Original title', status, date: '2027-01-16', songs: [{ provider: 'beatsaver', mapId: 'local1' }, { provider: 'beatsaver', mapId: 'local2' }], check: { passed: true, at: '2026-12-02T12:00:00Z' }, evidence: 'synthetic-reviewed-reference', log: [{ at: '2026-12-02T12:00:00Z', by: 'reviewer', from: 'submitted', to: status, reason: 'synthetic approval' }] };
    await playlistStore.put(fixture); if (status === 'scheduled') await playlistStore.setDay(fixture.date, id);
    const path = '/v1/admin/playlists/' + id;
    ok((await call('PATCH', path, undefined, { title: 'Changed' })).status === 401, `${status}: anonymous rename refused`);
    ok((await call('PATCH', path, 'free', { title: 'Changed' })).status === 403, `${status}: nonadmin rename refused`);
    const result = await call('PATCH', path, 'admin', { title: '  Renamed title  ' });
    ok(result.status === 200 && result.body.title === 'Renamed title', `${status}: admin title normalized and saved`);
    const { title: _oldTitle, log: oldLog, ...beforeFields } = fixture;
    const { title: _newTitle, log: newLog, ...afterFields } = result.body;
    ok(JSON.stringify(beforeFields) === JSON.stringify(afterFields) && JSON.stringify(newLog.slice(0, -1)) === JSON.stringify(oldLog), `${status}: songs/order/status/date/review/evidence preserved`);
    const last = newLog.at(-1);
    ok(last.by === 'local-http-proof' && last.oldTitle === 'Original title' && last.newTitle === 'Renamed title' && last.from === status && last.to === status, `${status}: existing audit records actor and title delta`);
    const noop = await call('PATCH', path, 'admin', { title: 'Renamed title' });
    ok(noop.status === 200 && JSON.stringify(noop.body) === JSON.stringify(result.body), `${status}: normalized no-op adds no audit entry`);
    ok((await call('PATCH', path, 'admin', { title: 'Oops', songs: [] })).status === 400 && (await playlistStore.get(id)).title === 'Renamed title', `${status}: content replacement fields rejected without mutation`);
    if (status === 'scheduled') ok(await playlistStore.getDay(fixture.date) === id, 'calendar mapping unchanged by title rename');
  }
  ok((await call('PATCH', '/v1/admin/playlists/local-missing', 'admin', { title: 'Missing' })).status === 404, 'unknown playlist returns 404');
  const movingId = 'local-title-scheduled', movePath = '/v1/admin/playlists/' + movingId + '/move';
  const moving = await playlistStore.get(movingId);
  ok((await call('POST', movePath, 'free', { date: '2027-02-01', reason: 'owned test' })).status === 403, 'nonadmin cannot move scheduled date');
  const moved = await call('POST', movePath, 'admin', { date: '2027-02-01', reason: 'owned local spacing test' });
  ok(moved.status === 200 && moved.body.date === '2027-02-01' && moved.body.id === movingId, 'supported date move preserves playlist identity');
  const withoutDateLog = ({ date, log, ...rest }) => rest;
  ok(JSON.stringify(withoutDateLog(moving)) === JSON.stringify(withoutDateLog(moved.body)) && JSON.stringify(moved.body.log.slice(0, -1)) === JSON.stringify(moving.log), 'date move preserves content, checks and earlier audit');
  ok(await playlistStore.getDay('2027-01-16') === null && await playlistStore.getDay('2027-02-01') === movingId, 'date move updates both calendar slots');
  const moveLog = moved.body.log.at(-1);
  ok(moveLog.oldDate === '2027-01-16' && moveLog.newDate === '2027-02-01' && moveLog.by === 'local-http-proof', 'date move audit records actor and old/new dates');
  const sameDate = await call('POST', movePath, 'admin', { date: '2027-02-01', reason: 'owned no-op' });
  ok(sameDate.status === 200 && JSON.stringify(sameDate.body) === JSON.stringify(moved.body), 'same-date no-op changes no audit');
  await playlistStore.put({ id: 'local-move-neighbor', title: 'Neighbor', status: 'scheduled', date: '2027-02-02', songs: [{ provider: 'beatsaver', mapId: 'LOCAL1' }], log: [] });
  await playlistStore.setDay('2027-02-02', 'local-move-neighbor');
  ok((await call('POST', movePath, 'admin', { date: '2027-02-02', reason: 'occupied' })).status === 400, 'occupied destination rejected');
  ok((await call('POST', movePath, 'admin', { date: '2027-02-03', reason: 'spacing' })).status === 400, '84-day song spacing conflict rejected case-insensitively');
  ok((await call('POST', movePath, 'admin', { date: '2027-02-30', reason: 'invalid' })).status === 400, 'invalid Gregorian move date rejected');
  ok((await playlistStore.get(movingId)).date === '2027-02-01' && await playlistStore.getDay('2027-02-03') === null, 'failed move preflights leave playlist/calendar untouched');

  const curveId = 'local-celebration', curvePath = '/v1/admin/playlists/' + curveId;
  const songs = ['101', '102', '103'].map((mapId) => ({ provider: 'beatsaver', mapId }));
  const metrics = [[4.057, 'Expert', 228, 80], [4.087, 'Hard', 169, 131], [0.893, 'Expert', 132, 256]];
  songs.forEach((s, i) => { const [nps, npsDifficulty, bpm, seconds] = metrics[i]; fixtureInfo['beatsaver:' + s.mapId] = { title: 'Synthetic song ' + i, artist: 'Fixture composer', nps, npsDifficulty, bpm, seconds, available: true, nsfw: false }; });
  await playlistStore.put({ id: curveId, title: 'Owned curve test', status: 'draft', date: '2027-01-28', songs, log: [] });
  const reportBefore = (await call('POST', curvePath + '/check', 'admin', {})).body;
  const rule = (report, name) => report.results.find((r) => r.rule === name);
  ok(!rule(reportBefore, 'length').ok && !rule(reportBefore, 'no repeated artist').ok, 'ordinary short repeated-composer playlist fails normal rules');
  ok(rule(reportBefore, 'warm-up first').ok && rule(reportBefore, 'hardest not last').ok && reportBefore.results.filter((r) => r.rule.endsWith(': NPS upstep')).every((r) => r.ok), 'canonical Expert/Hard NPS curve passes despite legacy BPM ordering');
  ok((await call('PUT', curvePath + '/celebration', 'free', { enabled: true, reason: 'test' })).status === 403, 'nonadmin cannot enable celebration exception');
  const flagged = await call('PUT', curvePath + '/celebration', 'admin', { enabled: true, reason: 'Derrick-approved rule, synthetic local fixture' });
  ok(flagged.status === 200 && flagged.body.celebration === true && flagged.body.checks.length === 1 && flagged.body.status === 'draft', 'admin flag preserves earlier check and review status');
  const reportAfter = (await call('POST', curvePath + '/check', 'admin', {})).body;
  ok(rule(reportAfter, 'length').ok && rule(reportAfter, 'no repeated artist').ok && rule(reportAfter, 'length').detail.includes('approved celebration exception'), 'approved celebration waives only the two labelled rules');
  fixtureInfo['beatsaver:102'].nps = 6.1;
  const over = (await call('POST', curvePath + '/check', 'admin', {})).body;
  ok(!rule(over, 'beatsaver:102: NPS maximum').ok && over.results.some((r) => r.rule.endsWith(': NPS upstep') && !r.ok), 'celebration does not waive NPS ceiling or absolute upstep');
  ok(!over.passed, 'missing source-chart fixture cannot become a false full-check pass');
  ok((await call('POST', '/v1/admin/playlists', 'admin', { id: 'local-forged-flag', title: 'No override', songs, celebration: true })).status === 400, 'draft payload cannot enable an unapproved celebration flag');
  console.log(`Local HTTP API013: ${checks}/${checks} passed; synthetic identity/data, actual handler/domain/file stores; NOT installed/generated-chart proof`);
} finally {
  server.close(); server.closeAllConnections(); await once(server, 'close');
  await rm(root, { recursive: true, force: true });
}
