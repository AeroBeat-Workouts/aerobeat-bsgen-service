// Parent owns the isolated, service-worker-blocked context, real account,
// onboarding, calibration and device tracking. Enter at wide Home or Preview.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const levels = ['Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus'];
const lower = value => value?.toLowerCase();
const level = cell => levels.indexOf(cell.difficulty) + 1;

function validate(journey) {
  assert(Array.isArray(journey) && journey.length === 4, 'Expected four slots');
  const first = journey[0];
  assert(first.playlistId && first.date && level(first) && ['Flow','Boxing','Mixed'].includes(first.mode)
    && ['off','90','360'].includes(first.lane) && typeof first.knees === 'boolean', 'Invalid selection');
  for (const [index, cell] of journey.entries()) {
    assert(cell.slot === index + 1 && typeof cell.mapId === 'string' && cell.mapId.trim(), 'Invalid slot');
    for (const key of ['playlistId','date','mode','difficulty','lane','knees','build']) assert.equal(cell[key], first[key], key);
  }
}

// Same native projection and IWER controller ray as assembly e2e-integration.
// No onSelect calls, menu navigation hooks or changes to game state.
export async function select(page, key) {
  const target = await page.waitForFunction(key => {
    const x = window.__integration, m = x.menu;
    const parts = [...x.round5.kit.items].filter(p => p.alive && !p.removing).map(p => ({ ...p, key: p.key ?? p.name }));
    const ready = p => p && !p.hidden && !p.disabled && !p.locked && p.show >= .99 && p.want === 1 && p.target?.live;
    if (m.moving) return false;
    let p = parts.find(p => p.key === key);
    if (!ready(p) && key === 'account-sign-out' && p?.accountItemId === 'sign-out' &&
        p.scrollViewports?.some(v => p.y + p.h / 2 > v.y + v.h + .01)) {
      p = parts.find(q => q.key === 'account-list-down');
    }
    if (!ready(p) && p && key.startsWith('preview-mod-')) {
      const up = p.scrollViewports?.some(v => p.y - p.h / 2 < v.y - .01);
      const down = p.scrollViewports?.some(v => p.y + p.h / 2 > v.y + v.h + .01);
      if (up || down) p = parts.find(q => q.key === `preview-workout-${up ? 'up' : 'down'}`);
    }
    if (!ready(p)) return false;
    if (m.xr.active) return { id: p.id, key: p.key, xr: true };
    const canvas = m.app.graphicsDevice.canvas, b = canvas.getBoundingClientRect();
    const pt = m.context.camera.camera.worldToScreen(p.root.getPosition());
    const hit = m.hands.targetsOnScreen()[p.id];
    if (!hit || pt.x < hit.left || pt.x > hit.right || pt.y < hit.top || pt.y > hit.bottom) return false;
    return { key: p.key, x: b.left + pt.x, y: b.top + pt.y };
  }, key, { timeout: 15000 });
  const p = await target.jsonValue();
  await target.dispose();
  if (!p.xr) await page.mouse.click(p.x, p.y, { delay: 80 });
  else {
    const trigger = v => page.evaluate(v => { window.__xrDevice.controllers.right.updateButtonValue('trigger', v); }, v);
    await trigger(0);
    await page.evaluate(() => { window.__xrDevice.controllers.right.quaternion.set(0, 1, 0, 0); });
    await page.waitForTimeout(300);
    await page.evaluate(id => {
      const x = window.__integration, d = window.__xrDevice, c = d.controllers.right, h = d.position;
      const t = [...x.round5.kit.items].find(p => p.id === id).root.getPosition();
      const r = x.menu.context.camera.parent.getPosition();
      c.position.set(h.x + .18, h.y - .35, h.z - .25);
      const dx = t.x - r.x - c.position.x, dy = t.y - r.y - c.position.y, dz = t.z - r.z - c.position.z;
      const q = [dy, -dx, 0, Math.hypot(dx, dy, dz) - dz];
      c.quaternion.set(...q.map(v => v / Math.hypot(...q)));
    }, p.id);
    await page.waitForFunction(id => window.__integration.menu.hands.targets.some(t => t.name === id && t.hovered), p.id, { timeout: 6000 });
    await trigger(1);
    try { await page.waitForTimeout(950); } finally { await trigger(0); }
  }
  await page.waitForTimeout(300);
  return p.key;
}

// Newer builds list only the detected headset until Show all is pressed.
async function chooseMouse(page) {
  const shown = await page.waitForFunction(() => {
    const keys = [...window.__integration.round5.kit.items].filter(p => p.alive && !p.removing).map(p => p.key ?? p.name);
    return ['setup-mouse', 'setup-show-all'].find(k => keys.includes(k));
  }, null, { timeout: 15000 });
  if (await shown.jsonValue() === 'setup-show-all') await select(page, 'setup-show-all');
  await select(page, 'setup-mouse');
  // Newer builds go straight Home. Older ones show a Next button first.
  const after = await page.waitForFunction(() => {
    const x = window.__integration.round5;
    if (x.route === 'home') return 'home';
    return [...x.kit.items].some(p => p.alive && !p.removing && (p.key ?? p.name) === 'mouse-next') && 'mouse-next';
  }, null, { timeout: 15000 });
  if (await after.jsonValue() === 'mouse-next') await select(page, 'mouse-next');
  await page.waitForFunction(() => window.__integration.round5.route === 'home');
}

// Mouse browsing ends on reload. The real hosted login returns to input setup,
// where the athlete can choose and calibrate VR normally.
export async function signInPro(page, url) {
  const hosted = 'https://aerobeat-workouts.auth.us-east-1.amazoncognito.com';
  const email = process.env.AEROBEAT_PRO_TEST_1_EMAIL;
  const password = process.env.AEROBEAT_PRO_TEST_1_PASSWORD;
  if (!email || !password) throw Error('Pro slot 1 unavailable');
  let stage = 'mouse setup';
  try {
    await chooseMouse(page);
    stage = 'account';
    await select(page, 'v2-top-bar');
    await select(page, 'account-signin');
    stage = 'hosted login';
    await page.waitForURL(u => u.origin === hosted);
    if (new URL(page.url()).origin !== hosted) throw Error();
    await page.locator('input[name="username"], input[type="email"]').first().fill(email);
    if (!await page.locator('input[type="password"]').count()) {
      await page.getByRole('button', { name: /^(next|sign in)$/i }).first().click();
    }
    const field = page.locator('input[type="password"]').first();
    await field.waitFor();
    if (new URL(page.url()).origin !== hosted) throw Error();
    await field.fill(password);
    await page.getByRole('button', { name: /^(sign in|continue)$/i }).first().click();
    stage = 'paid return';
    await page.waitForURL(u => u.href === url, { timeout: 60000 });
    await page.waitForFunction(() => window.__integration?.auth?.signedIn &&
      window.__integration.state.athleteTier === 'paid', null, { timeout: 60000 });
  } catch {
    // Playwright exceptions can include form values and callback URLs.
    throw Error(`Pro login stopped during ${stage}`);
  }
}

export async function signOutPro(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__integration?.auth?.signedIn && window.__integration.round5?.route === 'setup');
  await chooseMouse(page);
  await select(page, 'v2-top-bar');
  // Newer builds group Account rows. Sign out is in the Account group.
  const layout = await page.waitForFunction(() => {
    const keys = [...window.__integration.round5.kit.items].filter(p => p.alive && !p.removing).map(p => p.key ?? p.name);
    return ['account-category-account', 'account-sign-out'].find(k => keys.includes(k));
  }, null, { timeout: 15000 });
  if (await layout.jsonValue() === 'account-category-account') await select(page, 'account-category-account');
  const hosted = 'https://aerobeat-workouts.auth.us-east-1.amazoncognito.com';
  await Promise.all([
    page.waitForResponse(r => r.url() === hosted + '/oauth2/revoke' && r.request().method() === 'POST' && r.ok()),
    page.waitForResponse(r => r.url().startsWith(hosted + '/logout?') && [302,303].includes(r.status())),
    page.waitForURL(new URL('/', url).href),
    (async () => {
      for (let i = 0; i < 7; i++) {
        const clicked = await select(page, 'account-sign-out');
        if (clicked === 'account-sign-out') return;
        assert.equal(clicked, 'account-list-down');
        console.log('Scrolled Account toward Sign out');
      }
      throw Error('Sign out remained clipped');
    })()
  ]);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(async () => {
    const x = window.__integration;
    if (!x?.authReady) return false;
    await x.authReady;
    return !x.auth.signedIn && !x.auth.athlete && !await x.auth.getToken();
  });
}

export async function onboardIwer(page) {
  await page.waitForFunction(() => window.__integration?.round5?.route === 'setup');
  await select(page, 'setup-vr');
  // A saved calibration can be restored so fast that the game is already Home in VR.
  await page.waitForFunction(() => {
    const { round5, menu } = window.__integration;
    return round5.route === 'setup-vr' && menu.xr.available || round5.route === 'home' && menu.xr.active;
  });
  if (!await page.evaluate(() => window.__integration.menu.xr.active)) await select(page, 'enter-vr');
  await page.waitForFunction(() => window.__integration.menu.xr.active && window.__integration.menu.app.xr.session);
  await page.evaluate(() => {
    const d = window.__xrDevice;
    d.position.set(0,1.6,0);
    d.quaternion.set(0,0,0,1);
    for (const [hand, x] of [['left',-.8],['right',.8]]) {
      const c = d.controllers[hand];
      c.position.set(x,1.4,-.05);
      c.quaternion.set(0,0,0,1);
      c.updateButtonValue('squeeze',1);
    }
  });
  try {
    // A reload can restore the saved calibration and open Home before the T-pose is held long enough.
    // The game opens Home only with a complete saved calibration, then ends the capture (`cancelled`).
    await page.waitForFunction(() => {
      const { game, round5 } = window.__integration, s = game.getBodyCalibrationSnapshot();
      return s.source === 'xr' && (s.status === 'measured' && s.fresh && s.tracking && !!s.calibrationId ||
        ['restored', 'cancelled'].includes(s.status) && round5.route === 'home');
    });
  } finally {
    await page.evaluate(() => { for (const hand of ['left','right']) window.__xrDevice.controllers[hand].updateButtonValue('squeeze',0); });
  }
  // Signed-in setup checks the account asynchronously before returning Home.
  // Do not wait for a Continue button that disappears during that transition.
  const next = await page.waitForFunction(() => {
    const { route, kit } = window.__integration.round5;
    if (route !== 'setup-vr') return route;
    return [...kit.items].some(p => (p.key ?? p.name) === 'enter-vr' && p.alive && !p.removing &&
      !p.hidden && !p.disabled && !p.locked && p.show >= .99 && p.want === 1 && p.target?.live) && 'continue';
  });
  if (await next.jsonValue() === 'continue') await select(page, 'enter-vr');
  await page.waitForFunction(() => window.__integration.round5.route === 'home');
  // Calibration grips can leave the left ray primary. Take right-hand focus
  // with a trigger tap pointed away from the menu before aiming at a control.
  await page.evaluate(() => window.__xrDevice.controllers.right.quaternion.set(0, 1, 0, 0));
  await page.waitForFunction(() => window.__integration.menu.app.xr.input.inputSources
    .some(s => s.handedness === 'right' && s.getDirection().z > .99));
  const presses = await page.evaluate(() => window.__integration.menu.xr.selects);
  await page.evaluate(() => window.__xrDevice.controllers.right.updateButtonValue('trigger', 1));
  try {
    await page.waitForFunction(n => window.__integration.menu.xr.selects > n, presses);
  } finally {
    await page.evaluate(() => window.__xrDevice.controllers.right.updateButtonValue('trigger', 0));
  }
}

async function configure(page, cell) {
  const visibleTile = () => page.evaluate(id => {
    const x = window.__integration;
    if (x.state.run) throw Error('Workout already active');
    if (x.round5.route === 'preview') return null;
    const part = [...x.round5.kit.items].find(p => p.alive && !p.hidden && !p.removing && p.playlist?.id === id);
    return part?.key ?? part?.name;
  }, cell.playlistId);
  let tile = await visibleTile();
  // Fresh Home starts on today. Older cards are clipped until Next reveals them.
  for (let step = 0; tile === undefined && step < 9; step++) {
    await select(page, 'v2-carousel-next');
    tile = await visibleTile();
  }
  if (tile !== null) {
    assert(tile, 'Requested playlist tile not visible');
    await select(page, tile);
  }
  await page.waitForFunction(id => window.__integration.round5.playlistId === id && window.__integration.round5.previewSnapshot, cell.playlistId);
  const read = () => page.evaluate(() => {
    const r = window.__integration.round5, { modes, modifiers } = r.previewSnapshot;
    const selected = modes.filter(m => m.selected);
    if (selected.length !== 1) throw Error('Expected one selected Preview mode');
    return { mode: selected[0].id, difficulty: r.difficulty, lane: modifiers.find(m => m.kind === 'lane-changes')?.lane,
      knees: modifiers.find(m => m.kind === 'knee-strikes')?.selected,
      speedChanged: modifiers.find(m => m.kind === 'playback-speed')?.selected };
  });
  const wanted = { mode: lower(cell.mode), difficulty: level(cell), lane: cell.lane, knees: cell.knees, speedChanged: false };
  for (const [field, key] of Object.entries({ mode: `preview-mode-${wanted.mode}`, difficulty: 'preview-difficulty',
    lane: 'preview-mod-lanes', knees: 'preview-mod-knees', speedChanged: 'preview-mod-speed' })) {
    for (let n = 0; (await read())[field] !== wanted[field]; n++) {
      assert(n < 18, `Cannot select ${field}`);
      console.info('Preview control:', key);
      await select(page, key);
      if (field === 'difficulty' && await page.evaluate(() => window.__integration.round5.previewSnapshot?.modal === 'difficulty')) {
        console.info('Preview difficulty list: selecting AeroBeat level', wanted.difficulty);
        await select(page, `aerobeat-${wanted.difficulty}`);
      }
    }
  }
  const preview = await read();
  assert.deepEqual(preview, wanted);
  return preview;
}

// Kept in a Playwright handle, not on window or any product object. Events
// capture transitions even when the next package is already warm.
function observe() {
  const x = window.__integration, g = x.game, events = [];
  const timeline = [], origin = performance.now();
  let previous;
  const sample = () => {
    const r = x.state.run, graph = g.graph, native = graph.gameplay.getSnapshot();
    const current = { slot:r?.position, phase:r?.preparation?.phase, status:r?.preparation?.status,
      state:native.session?.state, countdown:native.countdown?.value,
      decoded:!!graph.audio.getSource()?.decodedFacts, playing:graph.audio.getClockSnapshot().playing,
      xr:x.menu.xr.active };
    const key = JSON.stringify(current), now = Math.round(performance.now()-origin);
    if (key !== previous || (r?.preparation && now-timeline.at(-1).ms >= 5000)) {
      timeline.push({ms:now,frame:x.menu.app.frame,...current});
      previous = key;
    }
  };
  sample();
  const timer = setInterval(sample,100);
  const song = ({ detail: d }) => events.push({ index: d.index, map: d.map, end: d.result.end, next: d.next, ms: performance.now() });
  const end = ({ detail: d }) => events.push({ playlist: d.playlist, end: d.end, songs: d.songs.map(({ map, end }) => ({ map, end })) });
  addEventListener('aerobeat-integration-song-end', song);
  addEventListener('aerobeat-integration-run-end', end);
  const pending = [];
  let interval;
  return {
    buffer() {
      // Retain real observations while the software renderer delays driver calls.
      interval = setInterval(() => {
        const frame = this.read();
        pending.push({ ...frame, events: events.slice() });
      }, 250);
    },
    drain() { return pending.splice(0); },
    stop() {
      clearInterval(interval);
      removeEventListener('aerobeat-integration-song-end', song);
      removeEventListener('aerobeat-integration-run-end', end);
      clearInterval(timer);
      return timeline;
    },
    read() {
      const r = x.state.run, graph = g.graph, native = graph.gameplay.getSnapshot(), a = graph.audio;
      const clock = a.getClockSnapshot(), content = graph.content.getSnapshot(), source = a.getSource();
      const state = native.session?.state;
      const frame = { ms: performance.now(), events, state, route: x.round5.route, error: r?.preparation?.status === 'error',
        pauseReason: state?.startsWith('paused') ? native.session.pauseReason : undefined,
        results: !r && x.round5.route === 'results' && [...x.round5.kit.items].some(p =>
          ['results-panel', 'results-grade-panel'].includes(p.key ?? p.name) && p.alive && !p.removing && !p.hidden && p.show > 0) };
      if (!r || state !== 'playing' || !clock.playing) return frame;
      // Newer builds measure the song file's length without decoding it. They keep decodedFacts only when they decode.
      const decoded = source?.decodedFacts;
      frame.play = { index: r.position, purpose: r.purpose, playlist: r.playlist.id, map: r.map.mapId,
        queue: r.queue.map(m => m.provider === 'beatsaver' ? m.mapId : null), recipe: r.recipe.musicalVariants,
        fixed: r.settings.difficulty, knees: g.desiredGameSetup.kneeStrikesEnabled, authored: g.authoredTransitionSelection,
        mode: native.selectedVariant?.mode ?? g.activeGameplayConfiguration?.selectedVariant?.mode,
        difficulty: content.siblingCharts?.activeDifficulty ?? content.lineage?.difficulty,
        decodedSeconds: decoded ? decoded.length / decoded.sampleRate : source?.durationSeconds, lead: source?.playbackTransform?.leadSeconds ?? 0,
        packageId: content.packageId, provider: content.lineage?.provider, sourceMap: content.lineage?.sourceId,
        audio: source?.id, duration: clock.durationSeconds, seconds: clock.positionSeconds, rate: a.getPlaybackRate() };
      return frame;
    }
  };
}

// Exported for offline regression checks on the same observations used live.
export function verifyFrame(journey, tracks, frame) {
  const { events, play, ms } = frame;
  assert(!frame.error && !frame.state?.startsWith('paused'), 'Preparation failed or playback paused');
  const total = journey.length;
  assert(total === 4 || total === 1, 'Unexpected queue length');
  assert(events.length <= total + 1, 'Extra transition');
  for (const [i, event] of events.slice(0, total).entries()) {
    const track = tracks[i], last = track.samples.at(-1);
    assert(event.index === i && event.end === 'completed' && lower(event.map) === lower(journey[i].mapId)
      && (i === total - 1 ? event.next === null : lower(event.next) === lower(journey[i+1].mapId)), 'Unexpected song transition');
    assert(last && track.samples.length > 1 && track.duration - last.seconds <= 1.5
      && event.ms - track.samples[0].ms >= (track.duration - track.samples[0].seconds - .5) * 1000, 'Incomplete playback');
  }
  if (events.length === total + 1) {
    const result = events[total];
    assert(result.playlist === journey[0].playlistId && result.end === 'completed' && result.songs.length === total
      && result.songs.every((s,i) => lower(s.map) === lower(journey[i].mapId) && s.end === 'completed'), 'Invalid results');
  }
  if (frame.results) assert.equal(events.length, total + 1, 'Early results');
  if (!play) return;
  const i = events.length, cell = journey[i], track = tracks[i];
  assert(cell && play.index === i && play.purpose === 'play' && play.playlist === cell.playlistId, 'Wrong run or slot');
  assert.deepEqual(play.queue.map(lower), journey.map(c => lower(c.mapId)), 'Wrong queue');
  assert(play.provider === 'beatsaver' && lower(play.map) === lower(cell.mapId) && lower(play.sourceMap) === lower(cell.mapId), 'Wrong map');
  assert.deepEqual(play.recipe, { profile: 'selected-v1', mode: lower(cell.mode), lane: cell.lane, knees: cell.knees });
  assert(play.fixed === level(cell) && lower(play.difficulty)?.replace('+','plus') === lower(cell.difficulty) && play.knees === cell.knees, 'Wrong difficulty or knees');
  const mixed = cell.mode === 'Mixed';
  assert(mixed ? ['flow','boxing'].includes(play.mode) : play.mode === lower(cell.mode), 'Wrong native mode');
  const stanceOnly = cell.mode === 'Boxing' && cell.lane === 'off' && !cell.knees;
  assert.deepEqual(play.authored, stanceOnly || mixed || cell.lane !== 'off' ? { packageId: play.packageId, mode: stanceOnly ? 'boxing' : mixed ? 'mixed' : null,
    direction: ({ off: null, 90: 'lane-turns', 360: 'full-circle' })[cell.lane] } : null);
  assert(play.packageId && play.audio === `${play.packageId}:audio` && play.rate === 1 && Number.isFinite(play.duration)
    && play.decodedSeconds > 0 && play.lead >= 0 && play.duration + .05 >= play.decodedSeconds + play.lead
    && play.duration > 0 && Number.isFinite(play.seconds) && play.seconds >= 0 && play.seconds <= play.duration + .1, 'Invalid audio');
  const first = track.samples[0], last = track.samples.at(-1);
  if (!first) {
    assert(play.seconds <= 2, 'Missed song start');
    Object.assign(track, { start: play, duration: play.duration });
  } else {
    assert(play.packageId === track.start.packageId && play.duration === track.duration, 'Changed package or duration');
    assert(ms - last.ms <= 3000 && play.seconds >= last.seconds && Math.abs(play.seconds - first.seconds - (ms - first.ms)/1000) < 1, 'Audio discontinuity');
  }
  track.samples.push({ ms, seconds: play.seconds, mode: play.mode });
}

export async function playJourney(options) {
  validate(options.journey);
  return playQueue(options);
}

// Search creates its own playlist. Never return daily coverage rows for a trial.
export function trialMetadata(docs, id) {
  const records = docs.map(({ id, metadata: m }) => ({ id, song: m.songName?.trim(),
    artist: m.songAuthorName?.trim(), mapper: m.levelAuthorName?.trim() }));
  const wanted = records.find(r => r.id === id);
  assert(wanted?.song && wanted.artist && wanted.mapper, 'Missing trial map or visible metadata');
  assert.equal(records.filter(r => r.song === wanted.song && r.artist === wanted.artist &&
    r.mapper === wanted.mapper).length, 1, 'Ambiguous trial tile');
  return wanted;
}

export async function playTrial({ page, url, journey, packages, evidenceDir, query, slot = 1 }) {
  validate(journey);
  const cell = journey[slot - 1];
  assert(cell && /^[a-f0-9]+$/i.test(cell.mapId) && /^[a-z ]{1,50}$/.test(query ?? ''), 'Invalid trial selection');
  await select(page, 'v2-nav-search');
  await select(page, 'search-field');
  const text = () => page.evaluate(() => [...window.__integration.round5.kit.items]
    .find(p => p.name === 'keyboard-slab' && p.alive && !p.removing)?.text);
  const initial = await text();
  assert.equal(typeof initial, 'string');
  for (const _ of initial) await select(page, 'key-back');
  for (const c of query) await select(page, c === ' ' ? 'key-space' : `key-${c}`);
  assert.equal(await text(), query);
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const u = new URL(r.url());
      return u.origin === 'https://api.beatsaver.com' && u.pathname === '/search/text/0' &&
        u.searchParams.get('q') === query && r.request().method() === 'GET';
    }),
    select(page, 'key-enter')
  ]);
  assert.equal(response.status(), 200);
  const { docs } = await response.json();
  const wanted = trialMetadata(docs, cell.mapId);
  // The grid can prepend playlists. Match the exact record's visible fields,
  // not its server index, and require a unique tile before selecting it.
  const target = await page.waitForFunction(({ song, artist, mapper }) => {
    const matches = [...window.__integration.round5.kit.items].filter(p => {
      if (!/^search-result-\d+$/.test(p.key ?? p.name) || !p.alive || p.removing) return false;
      const item = p.readPlaylist?.();
      return item?.name === song && item.hover?.summary?.includes('BeatSaver') &&
        item.hover.songs?.[0]?.title === artist && item.hover.songs?.[1]?.title === `Chart by ${mapper}`;
    });
    if (matches.length === 1 && !matches[0].hidden) return matches[0].key ?? matches[0].name;
    return false;
  }, wanted);
  const key = await target.jsonValue();
  await target.dispose();
  const [lookup] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'GET' &&
      /^\/v1\/maps\/beatsaver\/[a-f0-9]+\/package$/i.test(new URL(r.url()).pathname)),
    select(page, key)
  ]);
  assert.equal(new URL(lookup.url()).pathname, `/v1/maps/beatsaver/${cell.mapId}/package`);
  assert.equal(lookup.status(), 200);
  await lookup.finished();
  assert(cached(packages.get(lower(cell.mapId))), 'Incomplete trial package GET');
  await page.waitForFunction(() => window.__integration.round5.route === 'preview');
  const playlistId = await page.evaluate(() => window.__integration.round5.playlistId);
  assert.match(playlistId, new RegExp(`^beatsaver:${cell.mapId}@[a-f0-9]+$`, 'i'));
  console.log(`Verified trial Preview and package GET for ${cell.mapId}`);
  const [result] = await playQueue({ page, url, packages, evidenceDir, journey: [{ ...cell, playlistId, slot: 1 }] });
  return { trial: true, mapId: cell.mapId, evidencePath: result.evidencePath, note: result.note };
}

export function cached(outcomes = []) {
  const count = value => outcomes.filter(item => item === value).length;
  const n = count('start');
  return n > 0 && outcomes.length === 3*n && count(200) === n && count('finished') === n;
}

// Live athlete checks: the only game writes a signed-in test account may make.
export function athleteWrite(method, href, body, journey) {
  const { origin, pathname } = new URL(href);
  if (method !== 'POST' || origin !== 'https://api.aerobeat-workouts.com' || !body) return false;
  const ids = journey.map(c => lower(c.mapId));
  if (pathname === '/v1/picks') return body.provider === 'beatsaver' && typeof body.mapId === 'string' && ids.includes(lower(body.mapId));
  if (pathname !== '/v1/activity') return false;
  if (body.kind === 'playlist_play') return body.playlist === journey[0].playlistId;
  // The playlist ID is optional on a song record. A different playlist is not allowed.
  return body.kind === 'song_play' && ids.some(id => lower(String(body.song)) === `beatsaver:${id}`)
    && [undefined, journey[0].playlistId].includes(body.playlist);
}

export function deferredActivity(body, cell, outcomes) {
  return Boolean(cell && body?.provider === 'beatsaver' && typeof body.mapId === 'string'
    && lower(body.mapId) === lower(cell.mapId) && !('recipe' in body) && !('musicalVariants' in body)
    && cached(outcomes));
}

async function playQueue({ page, url, journey, packages, evidenceDir, offlineFixture, live }) {
  const root = resolve(evidenceDir);
  await mkdir(root, { recursive: true });
  const dir = await mkdtemp(join(root, 'journey-'));
  const evidencePath = join(dir, 'journey.json');
  const tracks = journey.map(() => ({ samples: [] }));
  const evidence = { journey, tracks, viewport:page.viewportSize(), started: new Date().toISOString() };
  const guard = /\/v1\/picks\/?(?:\?|$)/;
  let observer, blocked = false;
  const denyPick = async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    let activity = false;
    try {
      const body = route.request().postDataJSON();
      const cell = journey.find(c => body?.provider === 'beatsaver' && typeof body.mapId === 'string' && lower(c.mapId) === lower(body.mapId));
      // Check settled delivery before awaiting anything. A concurrent GET is not a hit.
      if (observer && cell && deferredActivity(body, cell, packages.get(lower(cell.mapId)))) {
        const index = await observer.evaluate(o => o.read().events.length);
        if (journey[index] === cell && !tracks[index].samples.length && !tracks[index].note) {
          tracks[index].note = 'activity pick POST blocked';
          activity = true;
        }
      }
      if (!activity) evidence.blockedPick ??= { slot: cell?.slot ?? null, selected: Boolean(body?.recipe?.musicalVariants) };
    } catch { /* Unrecognized requests must still be blocked. */ }
    if (!activity) blocked = true;
    return route.abort('blockedbyclient');
  };
  // Only the isolated local runner answers picks with fixture data. Never
  // delegate a live origin's conversion guard to a lower-priority route.
  if (offlineFixture) {
    assert.equal(url, 'http://localhost/review/latest-game/integration.html');
    assert.equal(page.url(), url);
  } else if (!live) await page.route(guard, denyPick);
  try {
    if (page.url() === 'about:blank') await page.goto(url);
    assert.equal(page.url(), new URL(url).href, 'Wrong entry URL');
    await page.waitForFunction(() => window.__integration?.round5?.kit && ['home','preview','archive'].includes(window.__integration.round5.route), null, { timeout: 90000 });
    evidence.preview = await configure(page, journey[0]);
    offlineFixture?.beginWorkout();
    observer = await page.evaluateHandle(observe);
    const buffering = Boolean(offlineFixture || live);
    if (buffering) await observer.evaluate(o => o.buffer());
    await select(page, 'preview-workout-cta');
    const buffered = [];
    let deadline = performance.now() + 180000, count = 0;
    while (true) {
      assert(!blocked, 'Game requested /v1/picks; conversion forbidden');
      assert(performance.now() < deadline, 'Timed out awaiting natural playback or results');
      assert(!live?.stopped, live?.stopped);
      if (buffering && !buffered.length) {
        buffered.push(...await observer.evaluate(o => o.drain()));
        if (!buffered.length) { await page.waitForTimeout(250); continue; }
      }
      const frame = evidence.last = buffering ? buffered.shift() : await observer.evaluate(o => o.read());
      // Webcam body tracking is re-read between songs and can show a brief pause before the countdown.
      // Count it. The deadline still fails a pause that lasts, and a pause during a song always fails.
      if (live?.webcam && frame.route === 'between' && !frame.play && frame.pauseReason === 'tracking_lost_recalibration_required') {
        (evidence.betweenPauses ??= []).push({ ms: frame.ms, song: frame.events.length + 1 });
        continue;
      }
      verifyFrame(journey, tracks, frame);
      if (frame.events.length !== count) {
        count = frame.events.length;
        deadline = performance.now() + 180000;
      }
      if (frame.play && tracks[count].samples.length === 1) {
        deadline = performance.now() + frame.play.duration * 1000 + 60000;
        await page.screenshot({ path: join(dir, `slot-${count+1}.png`) });
      }
      if (frame.results) break;
      if (!buffered.length) await page.waitForTimeout(250);
    }
    // The Results panel can be live before the compositor presents it.
    // Optional assembly observer: rendered eye, not headset presentation.
    const media = process.env.POTD_XR_MEDIA;
    if (media) {
      evidence.eye = { samples: [] };
      try {
        const { installFeatureProofMedia } = await import(media);
        await page.evaluate(installFeatureProofMedia, { maxDurationMs: 20000, maxStills: 2 });
      } catch (error) { evidence.eye.error = error.message; }
    }
    const captureResults = async label => {
      await page.screenshot({ path: join(dir, `${label}.png`) });
      if (!media || evidence.eye.error) return;
      try {
        const { png, ...sample } = await page.evaluate(name => window.__featureProofMedia.still(name), label);
        await writeFile(join(dir, `${label}-eye.png`), Buffer.from(png.split(',')[1], 'base64'));
        evidence.eye.samples.push(sample);
      } catch (error) { evidence.eye.samples.push({ label, error: error.message }); }
    };
    await captureResults('results-entry');
    const entryFrame = await page.evaluate(() => window.__integration.menu.app.frame);
    await page.waitForFunction(start => window.__integration.menu.app.frame >= start + 12,
      entryFrame, { timeout: 15000 });
    // On a fast machine 12 frames is a fifth of a second, before the song rows appear.
    await page.waitForTimeout(3000);
    evidence.last = await observer.evaluate(o => o.read());
    verifyFrame(journey, tracks, evidence.last);
    assert(evidence.last.results, 'Results disappeared after entry');
    await captureResults('results');
    if (media && !evidence.eye.error) {
      evidence.eye.summary = await page.evaluate(async () => {
        const { frames, errors, source } = await window.__featureProofMedia.stop();
        return { frames, errors, source };
      }).catch(error => ({ errors: [error.message] }));
    }
    assert(!blocked, 'Game requested /v1/picks; conversion forbidden');
    assert(!live?.stopped, live?.stopped);
    for (const cell of journey) assert(live ? live.delivered(lower(cell.mapId)) : cached(packages.get(lower(cell.mapId))), `Missing cached package for slot ${cell.slot}`);
    evidence.finished = new Date().toISOString();
    return tracks.map(({ note }) => ({ result: 'pass', complete: true, evidencePath, note }));
  } catch (error) {
    evidence.error = error.message;
    throw new Error(`${error.message} (${evidencePath})`, { cause: error });
  } finally {
    evidence.timeline = await observer?.evaluate(o => o.stop()).catch(() => {});
    await observer?.dispose();
    await writeFile(evidencePath, JSON.stringify(evidence));
    // Keep suppressing conversion on a failed, still-running page until parent closes it.
    if (evidence.finished) await page.unroute(guard, denyPick);
  }
}
