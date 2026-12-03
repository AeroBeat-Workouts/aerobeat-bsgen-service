// Local HTTP integration: real createApi/domain/file stores, synthetic identity only.
// No AWS, network mocks, production token, or deployed acceptance is claimed.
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
const api = createApi({ pipeline: {}, friends, graph: createFriendGraph({ social }), activity, ratings, playlists, resolveIdentity: async (token) => who[token] ?? null });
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
  console.log(`Local HTTP API013: ${checks}/${checks} passed; synthetic identity, real handler/domain/stores; NOT installed proof`);
} finally {
  server.close(); server.closeAllConnections(); await once(server, 'close');
  await rm(root, { recursive: true, force: true });
}
