// QA-only loopback host: real live identity/tier, local Friends and private ghost data.
// Never prints, persists, or passes tokens in argv/environment. Not a production auth adapter.
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from '../src/api/handler.js';
import { createGhosts } from '../src/domain/ghosts.js';
import { createFriends } from '../src/domain/friends.js';
import { createFriendGraph } from '../src/domain/friend-graph.js';
import { createLocalSocialStore } from '../src/local/settings-picks.js';
import { createLocalBlobStore } from '../src/local/blob-store.js';
import { createLocalPrivateFiles } from '../src/local/private-files.js';

const helper = '/home/derrick/.dsh/projects/aerobeat/aerobeat-vendor-aws/ops/fixture-id-token.mjs';
// Existing ops/fixture-id-token.mjs and vendor README identify this normal API.
const live = 'https://api.aerobeat-workouts.com';
const base = 'http://127.0.0.1:19455';
const origins = new Set(['http://localhost:5285', 'http://127.0.0.1:5285']);
const expected = { free: 'FixtureFree#0259', paid: 'FixtureDev2#3277' };
const run = promisify(execFile);
const fixtures = [];
const root = await mkdtemp(join(tmpdir(), 'aerobeat-ghost-fixture-qa-'));
const social = createLocalSocialStore({ root });
const blobs = createLocalBlobStore({ root: join(root, 'blobs') });
const graph = createFriendGraph({ social });
const friends = createFriends({ social });
const files = createLocalPrivateFiles({ blobs, origin: () => base });
const ghosts = createGhosts({ social, blobs, files, graph });
const whitelist = new Set();
async function liveGet(path, token) {
  const r = await fetch(live + path, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
  if (r.status !== 200) throw new Error('authoritative fixture request failed');
  return r.json();
}
try {
  for (const role of ['free', 'paid']) {
    // The approved helper's stdout is a private Node pipe, never inherited by a log.
    const result = await run(process.execPath, [helper, '--token', role], { maxBuffer: 65536, timeout: 60000 });
    const token = result.stdout.trim();
    const me = await liveGet('/v1/me', token);
    const profile = await liveGet('/v1/friends/me', token);
    if (!me.athleteId || me.tier !== role || profile.handle !== expected[role] || !['adult', 'teen'].includes(profile.ageBand) || profile.enabled !== true || profile.moderation?.restricted) throw new Error('fixture state not approved');
    const [handle, number] = profile.handle.split('#');
    const code = String(profile.code ?? '').replace(/[^A-Z0-9]/g, '');
    if (!code) throw new Error('fixture friend code missing');
    await social.putProfile(me.athleteId, { enabled: profile.enabled, handle, number, code, ageBand: profile.ageBand, searchable: profile.searchable, share: profile.share });
    await social.claim(`code#${code}`, me.athleteId);
    await social.claim(`handle#${handle.toLowerCase()}#${number}`, me.athleteId);
    whitelist.add(me.athleteId);
    fixtures.push({ token, me, profile });
  }
  const api = createApi({ pipeline: {}, ghosts, graph, friends, resolveIdentity: async token => {
    if (!token) return null;
    try {
      // Every bearer is checked by the existing normal live GET /me, never decoded as authority.
      const me = await liveGet('/v1/me', token);
      if (!whitelist.has(me.athleteId) || !['free', 'paid'].includes(me.tier)) return null;
      return { subject: me.athleteId, tier: me.tier, roles: me.roles ?? [], prefs: me.prefs ?? {}, verified: true };
    } catch { return null; }
  } });
  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && !origins.has(origin)) { res.writeHead(403); res.end(); return; }
    if (origin) res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'Origin');
    res.setHeader('access-control-allow-methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('access-control-allow-headers', 'Authorization,Content-Type');
    res.setHeader('access-control-expose-headers', 'Cache-Control');
    res.setHeader('cache-control', 'private, no-store');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    try {
      if (await files.handle(req, res)) return;
      const path = new URL(req.url, base).pathname;
      if (!(path === '/v1/me' || path.startsWith('/v1/ghosts') || path.startsWith('/v1/friends'))) { res.writeHead(404); res.end('{}'); return; }
      let raw = ''; for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw) > 1024 * 1024) throw new Error('request too large'); }
      const out = await api.handle({ method: req.method, path: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : undefined });
      res.writeHead(out.status, { 'content-type': 'application/json', ...out.headers });
      res.end(JSON.stringify(out.body));
    } catch { if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":"qa_request_failed"}'); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(19455, '127.0.0.1', resolve); });
  const [free, paid] = fixtures;
  const local = async (method, path, fixture, body) => {
    const r = await fetch(base + path, { method, headers: { authorization: `Bearer ${fixture.token}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (r.status !== 200 && r.status !== 201) throw new Error('local fixture setup failed');
    return r.json();
  };
  await local('POST', '/v1/friends/requests', free, { code: paid.profile.code });
  await local('POST', `/v1/friends/requests/${encodeURIComponent(free.me.athleteId)}/accept`, paid);
  const pair = await Promise.all(fixtures.map(f => local('GET', '/v1/friends', f)));
  if (pair.some(x => x.friends?.length !== 1)) throw new Error('local fixture friend acceptance failed');
  console.log(JSON.stringify({ ready: true, base, source: '87ddd2b', identities: ['FixtureFree#0259:free', 'FixtureDev2#3277:paid'], auth: 'each bearer checked by normal live GET /v1/me; only two fixture account IDs allowed', friends: 'normal LOCAL request plus accept; no live mutations', privateFiles: 'binary PUT/GET loopback', cors: [...origins], deployedFeature: false }));
  fixtures.length = 0; // Setup tokens no longer retained; incoming browser bearers remain request-local.
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
} catch {
  // Do not print child-process Error objects: execFile includes private stdout.
  console.error('Fixture QA startup failed; sensitive details suppressed.');
  process.exit(1);
}
