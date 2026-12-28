// Guest check of repaired songs on production Latest: Search, Preview, play to Results, note times against audio.
// No sign-in and no writes. Usage: node ops/potd/run-repaired.mjs BUILD OUTPUT ID
// Expected values are Backend3's converter measurements (sv949), in seconds on the chart clock.
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname, loadavg } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { onboardIwer, playTrial } from './journey.mjs';

export const songs = {
  '97eb': { query: 'plugless forever', first: 2.004, last: 296.483, old: 214.307, end: 301.517324 },
  '184bb': { query: 'honest', first: 3.978, last: 169.431, old: 113.878, end: 174.464 },
  '491cb': { query: 'cry', first: 2.618, last: 184.182, old: 123.004, end: 188.180612 },
  '26a66': { query: 'tengen gyutaro', first: 2.076, last: 264.538, old: 161.299, end: 267.541293 },
  '96aa': { query: 'rave into space', first: 3.300, last: 240.145, old: 189.273, end: 247.550438 }
};
const [build, output, id] = process.argv.slice(2), song = songs[id];
assert(/^integration-[\w-]+\.js$/.test(build) && output && song, 'Expected BUILD OUTPUT ID');
const url = 'https://www.aerobeat-workouts.com/review/latest-game/integration.html';
const maxLoad = Number(process.env.POTD_MAX_LOAD ?? 5.6);
mkdirSync(output);
const log = row => appendFileSync(join(output, 'requests.jsonl'), JSON.stringify({ time: new Date().toISOString(), ...row }) + '\n');
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('AEROBEAT_')));
const browser = await chromium.launch({ headless: true, env, channel: 'chromium', args: ['--mute-audio', '--use-angle=gl-egl',
  '--ignore-gpu-blocklist', '--enable-gpu', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--disable-background-networking'] });
const result = { id, build, guest: true, mode: 'Flow', difficulty: 'Expert', hardware: hostname(), started: new Date().toISOString(), pageErrors: [] };
const packages = new Map();
let stopped;
const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
const stop = reason => { stopped ??= reason; void page.close().catch(() => {}); };
setInterval(() => {
  if (loadavg()[0] >= maxLoad) stop(`load ${loadavg()[0].toFixed(1)}`);
  if (existsSync(join(output, 'STOP'))) stop('requested');
}, 5000).unref();
const track = (request, outcome) => {
  const map = new URL(request.url()).pathname.match(/^\/v1\/maps\/beatsaver\/([a-f0-9]+)\/package$/i)?.[1].toLowerCase();
  if (!map || request.method() !== 'GET') return;
  if (!packages.has(map)) packages.set(map, []);
  packages.get(map).push(outcome); log({ package: map, outcome });
};
page.on('pageerror', e => result.pageErrors.push(e.message.split('\n')[0]));
page.on('request', r => track(r, 'start'));
page.on('response', r => { track(r.request(), r.status()); if ([429, 503].includes(r.status())) stop(`HTTP ${r.status()}`); });
page.on('requestfinished', r => track(r, 'finished'));
page.on('requestfailed', r => track(r, 'failed'));
await page.route('**/*', route => {
  const method = route.request().method();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return route.continue();
  // Read-only despite being a POST: Search gets song covers from it. Blocking it leaves a teal square on Results.
  if (method === 'POST' && route.request().url() === 'https://api.aerobeat-workouts.com/v1/charts/readiness') return route.continue();
  log({ blocked: method, path: new URL(route.request().url()).pathname });
  return route.abort();
});
await page.addInitScript({ content: `${readFileSync('node_modules/iwer/build/iwer.min.js', 'utf8')}\n;(() => {
  const d = new IWER.XRDevice(IWER.metaQuest3); d.installRuntime({ forceInstall: true }); window.__xrDevice = d;
  // Read-only copies of the decoded audio's loudness (10 ms steps), the resolved notes and the game's judgements.
  const seen = window.__repaired = { audio: [], notes: null, judged: [] };
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = function (...args) {
    const done = decode.apply(this, args);
    done?.then?.(b => {
      const data = b.getChannelData(0), step = Math.round(b.sampleRate / 100), levels = [];
      for (let i = 0; i + step <= data.length; i += step) { let sum = 0; for (let n = i; n < i + step; n++) sum += data[n] * data[n]; levels.push(+Math.sqrt(sum / step).toFixed(5)); }
      if (b.duration > 30) seen.audio.push({ seconds: b.duration, levels });
    }, () => {});
    return done;
  };
  setInterval(() => {
    const x = window.__integration, g = x?.game?.graph;
    if (!x?.state?.run || !g) return;
    const c = g.content.getSnapshot(), judged = g.gameplay.getJudgements();
    if (c.resolvedEvents?.length && (!seen.notes || seen.notes.packageId !== c.packageId || seen.notes.all.length !== c.resolvedEvents.length))
      seen.notes = { packageId: c.packageId, map: c.lineage?.sourceId, all: c.resolvedEvents.map(e => [e.type ?? e.authoredBeat?.type ?? '', e.centerTimestampMs]) };
    if (judged.length > seen.judged.length) seen.judged = judged.map(j => [j.beatCenterTimestampMs, j.committedTimelinePositionMs ?? null, j.result]);
  }, 200);
})();` });
try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  assert(await page.locator('script[src]').evaluateAll((els, b) => els.some(e => new URL(e.src).pathname.endsWith('/' + b)), build), 'Unexpected Latest build');
  await onboardIwer(page);
  result.signedIn = await page.evaluate(() => !!window.__integration.auth?.signedIn);
  assert.equal(result.signedIn, false, 'Expected a Guest');
  // playTrial validates a four-slot row but plays only the chosen song.
  const cell = { playlistId: 'trial', date: 'trial', mode: 'Flow', difficulty: 'Expert', lane: 'off', knees: false, build };
  const journey = [1, 2, 3, 4].map(slot => ({ ...cell, slot, mapId: id }));
  Object.assign(result, await playTrial({ page, url, journey, packages, evidenceDir: output, query: song.query }));
  result.finished = true;
} catch (error) {
  result.error = stopped ?? error.message.split('\n')[0]; process.exitCode = 1;
  result.at = error.stack?.match(/(?:journey|run-repaired)\.mjs:\d+:\d+/g) ?? [];
  if (!page.isClosed()) {
    result.route = await page.evaluate(() => window.__integration?.round5?.route).catch(() => null);
    await page.screenshot({ path: join(output, 'stopped.png'), timeout: 10000 }).catch(() => {});
  }
}
if (!page.isClosed()) {
  const seen = await page.evaluate(() => window.__repaired).catch(() => null);
  if (seen) writeFileSync(join(output, 'timing.json'), JSON.stringify(seen));
  // "note" only: walls and bombs do not count as notes.
  const notes = seen?.notes?.all.filter(([type]) => type === 'note').map(([, ms]) => ms / 1000).sort((a, b) => a - b) ?? [];
  if (notes.length) result.timing = { notes: notes.length, first: notes[0], last: notes.at(-1), expected: song,
    judged: seen.judged.length, lastJudged: Math.max(...seen.judged.map(j => j[0])) / 1000,
    matches: Math.abs(notes[0] - song.first) <= .02 && Math.abs(notes.at(-1) - song.last) <= .02 };
}
writeFileSync(join(output, 'result.json'), JSON.stringify(result, null, 1));
console.log(JSON.stringify(result));
await browser.close();
