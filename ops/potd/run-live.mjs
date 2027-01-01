// Assigned athlete workouts (default: Boxing-off, Mixed-off, Mixed-90) on production Latest with one test account.
// Usage: node ops/potd/run-live.mjs DATE BUILD OUTPUT [setup | login | Flow-off,Boxing-off,Mixed-off,Mixed-90] [DIFFICULTY]
// `setup` checks the guest path only. `login` signs in and out without playing. launch-live.py supplies the account on stdin.
import assert from 'node:assert/strict';
import { readFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { hostname, loadavg } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { athleteWrite, onboardIwer, playJourney, signInPro, signOutPro } from './journey.mjs';
import { shards } from './shards.mjs';

const [date, build, output, action, difficulty = 'Easy'] = process.argv.slice(2);
assert(/^integration-[\w-]+\.js$/.test(build) && output, 'Expected date, build and output');
const wanted = (!action || action === 'setup' ? 'Boxing-off,Mixed-off,Mixed-90' : action).split(',');
const url = 'https://www.aerobeat-workouts.com/review/latest-game/integration.html';
const hosted = 'https://aerobeat-workouts.auth.us-east-1.amazoncognito.com';
const api = 'https://api.aerobeat-workouts.com';
const table = JSON.parse(readFileSync(new URL('./coverage.json', import.meta.url)));
const journeys = shards({ build, playlists: table.playlists.filter(p => p.date === date) }, 1)[0].filter(([c]) =>
  c.difficulty === difficulty && wanted.includes(`${c.mode}-${c.lane}`) &&
  ((c.lane === 'off' && !c.knees) || (c.mode === 'Mixed' && c.lane === '90' && c.knees)));
if (action !== 'login') assert.equal(journeys.length, wanted.length, 'Unknown or repeated workout');
mkdirSync(output);
if (action !== 'setup') {
  // Private handoff: a JSON pair on stdin. Never argv, disk or logs.
  try {
    let text = '';
    for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk;
    const pair = JSON.parse(text);
    if (pair.length !== 2 || !pair.every(v => typeof v === 'string' && v)) throw Error();
    [process.env.AEROBEAT_PRO_TEST_1_EMAIL, process.env.AEROBEAT_PRO_TEST_1_PASSWORD] = pair;
  } catch { console.error('Account input unavailable'); process.exit(1); }
  if (process.env.POTD_INPUT_CHECK === '1') { console.log('Account input received'); process.exit(0); }
}
const log = row => appendFileSync(join(output, 'requests.jsonl'), JSON.stringify({ time: new Date().toISOString(), ...row }) + '\n');
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('AEROBEAT_')));
const maxLoad = Number(process.env.POTD_MAX_LOAD ?? 20);
assert(maxLoad > 0, 'Bad load limit');
// `gpu` draws with the machine's own graphics chip. Software drawing alone can exceed a small machine's load limit.
const renderer = process.env.POTD_RENDERER === 'gpu' ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu']
  : ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ headless: true, env, ...(process.env.POTD_CHROMIUM ? { executablePath: process.env.POTD_CHROMIUM } : {}), ...(process.env.POTD_RENDERER === 'gpu' ? { channel: 'chromium' } : {}), args: [...renderer,
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--disable-background-networking'] });
let phase = 'guest', signedIn = false, current = null;
const stop = reason => { console.error('Stopping:', reason); process.exitCode = 1; if (current) current.stopped ??= reason; stopped ??= reason; };
let stopped;
// End the workout, then sign out, if other work needs the machine.
// Creating a file named STOP in the output folder asks for the same clean stop.
if (action !== 'setup') setInterval(() => {
  const [load] = loadavg();
  if (stopped) return;
  if (existsSync(join(output, 'STOP'))) stop('requested');
  else if (load >= maxLoad) stop(`load ${load.toFixed(1)}`);
}, 5000).unref();
try {
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
  await page.route('**/*', route => {
    const request = route.request(), dest = new URL(request.url()), method = request.method();
    if (method === 'GET') return route.continue();
    if (method === 'OPTIONS' && [api, hosted].includes(dest.origin)) return route.continue();
    // A long session needs token refresh. The login form is open only during login.
    if (dest.origin === hosted && method === 'POST' && ((phase === 'login' && dest.pathname === '/login') ||
      (phase !== 'guest' && dest.pathname === '/oauth2/token') || (phase === 'logout' && dest.pathname === '/oauth2/revoke'))) return route.continue();
    // Read-only cover and chart status. Blocking it shows plain cover art.
    if (method === 'POST' && request.url() === api + '/v1/charts/readiness') return route.continue();
    let body = null;
    if (dest.origin === api) try { body = request.postDataJSON(); } catch { /* Not a permitted write. */ }
    if (current && athleteWrite(method, request.url(), body, current.journey)) {
      current.pending.add(request);
      return route.continue();
    }
    log({ blocked: method, path: dest.origin === api ? dest.pathname : 'other origin',
      ...(dest.pathname === '/v1/activity' && body ? { kind: body.kind, fields: Object.keys(body) } : {}) });
    return route.abort();
  });
  // Key downloads by recipe and song for the whole session. Preview can fetch a
  // later workout's songs early, and the game then reuses its own stored copy.
  const delivered = new Set();
  const keyOf = (v, id) => [v.profile, v.mode, v.lane, v.knees, id].join('|');
  const packageOf = request => {
    const u = new URL(request.url());
    const id = u.origin === api && request.method() === 'GET' && u.pathname.match(/^\/v1\/maps\/beatsaver\/([a-f0-9]+)\/package$/i)?.[1].toLowerCase();
    if (!id) return null;
    // Flow with turns and knees off plays the base package and sends no selector.
    const selector = u.searchParams.get('musicalVariants');
    if (selector === null) return `base|${id}`;
    try { return keyOf(JSON.parse(selector), id); } catch { return null; }
  };
  page.on('response', async response => {
    const request = response.request(), u = new URL(request.url()), status = response.status(), id = packageOf(request);
    if ([429, 503].includes(status)) stop(`HTTP ${status}`);
    if (u.origin !== api) return;
    if (id) log({ package: id, status });
    if (u.pathname.startsWith('/v1/requests/')) stop('conversion job polled');
    if (request.method() !== 'POST') return;
    const row = { write: u.pathname, status };
    if (u.pathname === '/v1/picks') {
      row.map = request.postDataJSON()?.mapId;
      row.selected = Boolean(request.postDataJSON()?.recipe?.musicalVariants);
      if (status === 202) stop(`pick started a conversion for ${row.map}`);
      const body = await response.json().catch(() => null);
      row.state = body?.state; row.counted = body?.counted;
    } else row.kind = request.postDataJSON()?.kind;
    log(row);
    current?.writes.push(row);
  });
  const settle = (request, ok) => {
    const id = packageOf(request);
    if (ok && id) void request.response().then(r => { if (r?.status() === 200) delivered.add(id); }).catch(() => {});
    if (!ok && (id || current?.pending.has(request))) log({ failed: new URL(request.url()).pathname, ...(id ? { package: id } : {}), reason: request.failure()?.errorText });
    current?.pending.delete(request);
  };
  page.on('requestfinished', r => settle(r, true));
  page.on('requestfailed', r => settle(r, false));
  await page.addInitScript({ content: `${readFileSync('node_modules/iwer/build/iwer.min.js', 'utf8')}\n;(() => {const d=new IWER.XRDevice(IWER.metaQuest3); d.installRuntime({forceInstall:true}); window.__xrDevice=d;})();` });
  const open = async () => {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    assert(await page.locator('script[src]').evaluateAll((els, b) => els.some(e => new URL(e.src).pathname.endsWith('/' + b)), build), 'Unexpected Latest build');
    await page.waitForFunction(() => window.__integration?.round5?.route === 'setup');
  };
  const tile = id => page.waitForFunction(id => [...(window.__integration.round5?.kit?.items ?? [])].some(p => p.alive && !p.removing && p.playlist?.id === id), id, { timeout: 45000 });
  try {
    await open();
    if (action === 'setup') {
      await onboardIwer(page);
      await tile(journeys[0][0].playlistId);
      console.log('Guest setup and scheduled tile ready', JSON.stringify(await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info');
        return { renderer: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL) };
      })), `load ${loadavg()[0].toFixed(1)}`);
    } else {
      phase = 'login';
      // A submitted login can create a session even if the return is not verified.
      signedIn = true;
      await signInPro(page, url);
      phase = 'play';
      console.log('Test account sign-in verified');
      for (const journey of journeys) {
        if (stopped) break;
        const { mode, lane, knees } = journey[0], pending = new Set(), writes = [];
        const profile = { profile: 'selected-v1', mode: mode.toLowerCase(), lane, knees };
        const live = { journey, pending, writes, stopped: undefined, delivered: id => delivered.has(mode === 'Flow' && lane === 'off' && !knees ? `base|${id}` : keyOf(profile, id)) };
        const result = { date, build, mode, lane, knees, difficulty, live: true, hardware: hostname(), started: new Date().toISOString() };
        current = live;
        try {
          await open();
          await page.waitForFunction(() => window.__integration.auth?.signedIn && window.__integration.state.athleteTier === 'paid');
          await onboardIwer(page);
          await tile(journey[0].playlistId);
          result.songs = await playJourney({ page, url, journey, packages: new Map(), evidenceDir: join(output, `${mode}-${lane}`), live });
          // Let the finished playlist's history request reach the service before reloading.
          for (let n = 0; n < 60 && pending.size; n++) await page.waitForTimeout(250);
          result.unsettledWrites = pending.size;
          result.outcome = 'pass';
        } catch (error) {
          result.outcome = 'fail'; result.error = error.message.split('\n')[0]; process.exitCode = 1;
          // Say which step stalled and what the athlete would have seen. No account details.
          result.at = error.stack?.match(/(?:journey|run-live)\.mjs:\d+:\d+/g) ?? [];
          result.state = await Promise.race([page.evaluate(() => {
            const i = window.__integration, body = i?.game?.getBodyCalibrationSnapshot?.();
            return { route: i?.round5?.route, signedIn: !!i?.auth?.signedIn, tier: i?.state?.athleteTier, xr: !!i?.menu?.xr?.active,
              xrAvailable: !!i?.menu?.xr?.available, frame: i?.menu?.app?.frame, visible: document.visibilityState,
              body: body && { source: body.source, status: body.status, fresh: body.fresh, tracking: body.tracking } };
          }), new Promise(done => setTimeout(done, 5000, 'page did not answer'))]).catch(e => e.name);
          await page.screenshot({ path: join(output, `${mode}-${lane}-fail.png`), timeout: 10000 }).catch(() => {});
        }
        current = null;
        result.writes = writes; result.finished = new Date().toISOString();
        console.log(JSON.stringify(result));
        appendFileSync(join(output, 'live.jsonl'), JSON.stringify(result) + '\n');
      }
    }
  } finally {
    if (signedIn) {
      phase = 'logout';
      // A busy machine can time out the menu. Each try starts from a fresh page load.
      for (let tries = 1; ; tries++) {
        try { await signOutPro(page, url); console.log('App and hosted sign-out verified'); break; }
        catch (error) {
          const lines = error.stack?.match(/journey\.mjs:\d+:\d+/g) ?? [];
          if (tries === 4) { console.error('Sign-out unverified', lines); process.exitCode = 1; break; }
          console.error('Sign-out try failed, retrying', lines);
          await new Promise(done => setTimeout(done, 30000));
        }
      }
    }
  }
} catch (error) {
  // Playwright errors can carry sign-in URLs. Report only a safe reason and source lines.
  const safe = /^(Pro (login stopped|slot 1 unavailable)|Unexpected Latest build)/.test(error.message) ? error.message : error.name;
  console.error('Run stopped:', safe, error.stack?.match(/(?:journey|run-live)\.mjs:\d+:\d+/g) ?? []);
  process.exitCode = 1;
} finally { await browser.close(); }
