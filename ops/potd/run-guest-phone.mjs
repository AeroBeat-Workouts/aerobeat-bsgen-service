// Guest smoke on production Latest in a phone-sized browser: one workout to Results. No sign-in, no writes.
// Touch mode browses menus but cannot start a workout, so this uses Webcam.
// POTD_CAMERA is a folder with two real webcam frames: tpose.png calibrates, ready.png (hands in) plays. A held T-pose pauses the game.
// Usage: node ops/potd/run-guest-phone.mjs DATE BUILD OUTPUT [WIDTHxHEIGHT] [MODE] [DIFFICULTY] [REHEARSE_SECONDS]
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname, loadavg } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { playJourney, select } from './journey.mjs';
import { shards } from './shards.mjs';

const [date, build, output, size = '850x390', mode = 'Flow', difficulty = 'Easy', rehearse] = process.argv.slice(2);
assert(/^integration-[\w-]+\.js$/.test(build) && output && /^\d+x\d+$/.test(size), 'Expected date, build, output and size');
const [width, height] = size.split('x').map(Number);
const url = 'https://www.aerobeat-workouts.com/review/latest-game/integration.html';
const table = JSON.parse(readFileSync(new URL('./coverage.json', import.meta.url)));
const journey = shards({ build, playlists: table.playlists.filter(p => p.date === date) }, 1)[0]
  .find(([c]) => c.mode === mode && c.difficulty === difficulty && c.lane === 'off' && !c.knees);
assert(journey, 'Unknown workout');
const [tpose, ready] = ['tpose', 'ready'].map(n => 'data:image/png;base64,' + readFileSync(join(process.env.POTD_CAMERA ?? '', `${n}.png`), 'base64'));
mkdirSync(output);
const log = row => appendFileSync(join(output, 'requests.jsonl'), JSON.stringify({ time: new Date().toISOString(), ...row }) + '\n');
const gpu = process.env.POTD_RENDERER === 'gpu', maxLoad = Number(process.env.POTD_MAX_LOAD ?? 5.6);
const browser = await chromium.launch({ headless: true, ...(process.env.POTD_CHROMIUM ? { executablePath: process.env.POTD_CHROMIUM } : {}), ...(gpu ? { channel: 'chromium' } : {}),
  args: ['--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', ...(gpu ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] : ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])] });
const delivered = new Set(), live = { webcam: true, stopped: undefined, delivered: id => delivered.has(id) };
setInterval(() => {
  if (loadavg()[0] >= maxLoad) live.stopped ??= `load ${loadavg()[0].toFixed(1)}`;
  if (existsSync(join(output, 'STOP'))) live.stopped ??= 'requested';
}, 5000).unref();
const result = { date, build, size, mode, difficulty, guest: true, hardware: hostname(), started: new Date().toISOString(), pageErrors: [] };
const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
// A phone athlete taps. The shared helper finds the control; send a touch instead of a mouse click.
page.mouse.click = (x, y) => page.touchscreen.tap(x, y);
page.on('pageerror', e => result.pageErrors.push(e.message.split('\n')[0]));
page.on('response', r => {
  if ([429, 503].includes(r.status())) live.stopped ??= `HTTP ${r.status()}`;
  const id = new URL(r.url()).pathname.match(/^\/v1\/maps\/beatsaver\/([a-f0-9]+)\/package$/i)?.[1].toLowerCase();
  if (!id || r.request().method() !== 'GET') return;
  log({ package: id, status: r.status() });
  if (r.status() === 200) r.finished().then(e => { if (!e) delivered.add(id); }).catch(() => {});
});
await page.route('**/*', route => {
  const method = route.request().method();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return route.continue();
  // Read-only despite being a POST: Search gets song covers from it. Blocking it leaves a teal square on Results.
  if (method === 'POST' && route.request().url() === 'https://api.aerobeat-workouts.com/v1/charts/readiness') return route.continue();
  log({ blocked: method, path: new URL(route.request().url()).pathname });
  return route.abort();
});
// Hold the camera still while menus are tapped, so tracked wrists do not press anything. It resumes once a workout starts.
await page.addInitScript(frames => {
  const md = navigator.mediaDevices, get = md.getUserMedia.bind(md);
  md.getUserMedia = async options => {
    if (!options?.video) return get(options);
    const images = await Promise.all(frames.map(async src => { const i = new Image(); i.src = src; await i.decode(); return i; }));
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 }), g = canvas.getContext('2d');
    window.testPose ??= 0;
    const draw = () => g.drawImage(images[window.testPose], 0, 0);
    draw(); setInterval(draw, 66);
    return window.testCamera = canvas.captureStream(15);
  };
}, [tpose, ready]);
const feed = on => page.evaluate(on => window.testCamera.getVideoTracks().forEach(t => { t.enabled = on; }), on);
const keys = () => page.evaluate(() => [...window.__integration.round5.kit.items].filter(i => i.alive && !i.removing && !i.hidden).map(i => i.key ?? i.name));
const shot = name => page.screenshot({ path: join(output, `${name}.png`) });
try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  assert(await page.locator('script[src]').evaluateAll((els, b) => els.some(e => new URL(e.src).pathname.endsWith('/' + b)), build), 'Unexpected Latest build');
  await page.waitForFunction(() => window.__integration?.round5?.route === 'setup');
  await page.waitForTimeout(1800); await shot('setup');
  await select(page, 'setup-webcam');
  await page.waitForFunction(() => window.__integration.round5.route === 'setup-webcam');
  await page.waitForFunction(() => window.__integration.game.getBodyTrackingSnapshot().state === 'ready', null, { timeout: 90000 });
  await shot('webcam');
  const next = await page.waitForFunction(() => window.__integration.round5.route === 'home' ? 'home' :
    [...window.__integration.round5.kit.items].some(i => (i.key ?? i.name) === 'camera-continue' && i.alive && !i.removing && !i.hidden && !i.disabled && i.target?.live) && 'continue', null, { timeout: 60000 });
  if (await next.jsonValue() === 'continue') await select(page, 'camera-continue');
  await page.waitForFunction(() => window.__integration.round5.route === 'home');
  await feed(false);
  await page.waitForTimeout(4500); await shot('home');
  assert(!await page.evaluate(() => window.__integration.auth.signedIn), 'Not a Guest');
  const home = await keys();
  result.layout = home.includes('v2-hamburger') ? 'phone' : home.includes('v2-top-bar') ? 'desktop' : 'unknown';
  console.log('Guest Home', result.layout);
  await page.evaluate(() => { const t = setInterval(() => { if (window.__integration.state.run) { window.testPose = 1; window.testCamera.getVideoTracks().forEach(t => { t.enabled = true; }); clearInterval(t); } }, 250); });
  if (rehearse) setTimeout(() => { live.stopped ??= 'rehearsal over'; }, Number(rehearse) * 1000).unref();
  result.songs = await playJourney({ page, url, journey, packages: new Map(), evidenceDir: output, live });
  result.outcome = 'pass';
} catch (error) {
  result.outcome = 'fail'; result.error = error.message.split('\n')[0]; process.exitCode = 1;
  result.at = error.stack?.match(/(?:journey|run-guest-phone)\.mjs:\d+:\d+/g) ?? [];
  result.route = await page.evaluate(() => window.__integration?.round5?.route).catch(() => null);
  result.keys = await keys().catch(() => []);
  await shot('fail').catch(() => {});
} finally {
  result.finished = new Date().toISOString();
  writeFileSync(join(output, 'result.json'), JSON.stringify(result, null, 1));
  console.log(JSON.stringify(result));
  await browser.close();
}
