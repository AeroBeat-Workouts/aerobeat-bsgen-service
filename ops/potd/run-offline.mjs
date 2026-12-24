// Run from the isolated kit directory. No server, login, live fetch or coverage import.
import assert from 'node:assert/strict';
import { readFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { onboardIwer, playJourney } from './journey.mjs';
import { shards } from './shards.mjs';

const [date,build,output,action,difficulty='Easy'] = process.argv.slice(2);
assert(['Easy','Normal','Hard','Expert','ExpertPlus'].includes(difficulty),'Unknown difficulty');
const json = path => JSON.parse(readFileSync(path));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const url = 'http://localhost/review/latest-game/integration.html';
const schedule = json('calendar.json').find(p=>p.date===date);
const playlist = json(new URL('./coverage.json',import.meta.url)).playlists.find(p=>p.date===date);
assert.equal(schedule.playlistId,playlist.playlistId);
assert.deepEqual(schedule.songs.map(s=>s.mapId),playlist.mapIds);
const daily = {...schedule,id:schedule.playlistId,songs:schedule.songs.map(s=>({...s,seconds:Number(s.seconds),bpm:Number(s.bpm)}))};
const friends = {handle:'offline_fixture#0001',ageBand:'adult'};
const fixtures = new Map(Object.entries({
  '/v1/me':{athleteId:'offline',tier:'paid',roles:[],devMode:false,capture:false,prefs:{},ageRequired:false,friends},
  '/v1/friends/me':friends, '/v1/music':{songs:[],rightsAcceptedAt:'2026-12-02T15:00:00.000Z'},
  '/v1/playlists/daily':daily, [`/v1/playlists/${daily.id}`]:daily,
  '/v1/playlists':{playlists:[]}, '/v1/playlists/mine':{playlists:[]}, '/v1/inbox':{unread:0,items:[]}, '/v1/rating':{ratings:{}}
}));
const headers = {'access-control-allow-origin':'http://localhost','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,PUT,DELETE,OPTIONS'};
const journeys = shards({playlists:[playlist],build},1)[0].filter(([c])=>c.difficulty===difficulty &&
  ((c.lane==='off' && !c.knees) || (c.mode==='Mixed' && c.lane==='90' && c.knees)));
assert.equal(journeys.length,4);
assert(!action || action==='setup' || action.split(',').every(a=>journeys.some(([c])=>a===`${c.mode}-${c.lane}`)),'Unknown workout');
mkdirSync(output);
const browser = await chromium.launch({headless:true,args:['--disable-gpu','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  for (const journey of journeys) {
    const {mode,lane,knees} = journey[0];
    if (action && action !== 'setup' && !action.split(',').includes(`${mode}-${lane}`)) continue;
    const result = {date,build,mode,lane,knees,difficulty,offline:true,stubs:[]};
    const context = await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:800}});
    try {
      const bundles = new Map(), archives = new Map(), packages = new Map();
      const profile = {profile:'selected-v1',mode:mode.toLowerCase(),lane,knees};
      // The game sends no selector for Flow with turns and knees off: it plays the base package.
      const base = mode==='Flow' && lane==='off' && !knees;
      const selects = value => { try { return base ? value==null : (assert.deepEqual(value,profile),true); } catch { return false; } };
      if (action!=='setup') for (const {mapId} of journey) {
        const stem = `inputs/${mapId}/${profile.mode}-${lane}-${knees}`;
        const row = json(`${stem}.json`), bytes = readFileSync(`${stem}.gz`);
        assert.equal(row.mapId,mapId);
        assert(selects(row.selectedMusicalProfile));
        assert.equal(sha(bytes),row.packageSha256);
        const body = gunzipSync(bytes), {source} = JSON.parse(body).audioManifest;
        assert.equal(source.mapId.toLowerCase(),mapId);
        const zip = `inputs/${mapId}/source.zip`;
        assert.equal(sha(readFileSync(zip)),source.archiveSha256);
        archives.set(source.sourceDownloadUrl,zip);
        bundles.set(mapId,{body,row});
      }
      await context.route('**/*',async route=>{
        const request = route.request(), dest = new URL(request.url()), path = dest.pathname;
        const method = request.method();
        if (method==='OPTIONS') return route.fulfill({status:204,headers});
        if (method==='GET' && dest.origin==='http://localhost' && path.startsWith('/review/latest-game/')) {
          const file = resolve('game',path.slice('/review/latest-game/'.length));
          if (file.startsWith(resolve('game')+'/') && existsSync(file)) return route.fulfill({path:file});
        }
        if (method==='GET' && archives.has(dest.href)) return route.fulfill({headers,path:archives.get(dest.href)});
        if (dest.hostname==='api.aerobeat-workouts.com') {
          if (method==='GET' && fixtures.has(path)) return route.fulfill({headers,json:fixtures.get(path)});
          if (method==='POST' && ['/v1/picks','/v1/activity'].includes(path)) {
            result.stubs.push(path);
            if (path==='/v1/picks') {
              const pick = request.postDataJSON();
              const cached = bundles.get(pick.mapId?.toLowerCase());
              if (!cached || pick.provider!=='beatsaver') return route.fulfill({headers,status:404});
              if (pick.recipe) {
                if (base || !selects(pick.recipe.musicalVariants)) return route.fulfill({headers,status:404});
                return route.fulfill({headers,json:{state:'done',...cached.row}});
              }
            }
            return route.fulfill({headers,json:{ok:true,id:'offline'}});
          }
          const id = path.match(/^\/v1\/maps\/beatsaver\/([a-f0-9]+)(?:\/package)?$/i)?.[1].toLowerCase();
          if (method==='GET' && bundles.has(id)) {
            if (!selects(JSON.parse(dest.searchParams.get('musicalVariants')))) return route.fulfill({headers,status:404});
            const {row,body} = bundles.get(id);
            if (!path.endsWith('/package')) return route.fulfill({headers,json:row});
            return route.fulfill({headers:{...headers,'x-aerobeat-sha256':row.packageSha256},contentType:'application/json',body});
          }
        }
        return route.fulfill({headers,status:404});
      });
      const page = await context.newPage();
      // Home may request a chart before any recipe is selected. Keep these
      // requests separate; every workout GET must still finish with HTTP 200.
      const beforePreview = new WeakSet();
      let playing = false;
      result.beforeWorkout = [];
      result.packages = {};
      function track(request,outcome) {
        const id = new URL(request.url()).pathname.match(/^\/v1\/maps\/beatsaver\/([a-f0-9]+)\/package$/i)?.[1].toLowerCase();
        if (!id || request.method()!=='GET') return;
        // Home already loads the base package, so plain Flow counts it from the start.
        const other = base ? new URL(request.url()).searchParams.has('musicalVariants') : !playing;
        if (other && outcome==='start') beforePreview.add(request);
        if (beforePreview.has(request)) return result.beforeWorkout.push({id,outcome});
        if (!packages.has(id)) packages.set(id,result.packages[id]=[]);
        packages.get(id).push(outcome);
        console.info('Package',id,outcome);
      }
      page.on('request',r=>track(r,'start'));
      page.on('response',r=>track(r.request(),r.status()));
      page.on('requestfinished',r=>track(r,'finished'));
      await page.addInitScript({content:`${readFileSync('node_modules/iwer/build/iwer.min.js','utf8')}\n;(() => {const d=new IWER.XRDevice(IWER.metaQuest3); d.installRuntime({forceInstall:true}); window.__xrDevice=d;})();`});
      await page.goto(url,{waitUntil:'domcontentloaded'});
      assert(await page.locator('script[src]').evaluateAll((els,b)=>els.some(e=>new URL(e.src).pathname.endsWith('/'+b)),build));
      await page.waitForFunction(()=>window.__integration?.round5?.route==='setup');
      await page.evaluate(async()=>{await window.__integration.authReady; await window.__integration.setApiToken('offline-fixture');});
      await page.waitForFunction(()=>window.__integration.state.athleteTier==='paid');
      await onboardIwer(page);
      await page.waitForFunction(id=>[...window.__integration.round5.kit.items].some(p=>p.alive && !p.removing && p.playlist?.id===id),daily.id);
      if (action==='setup') { console.log('Local paid fixture and scheduled tile ready'); break; }
      const offlineFixture = {beginWorkout() { playing = true; }};
      result.songs = await playJourney({page,url,journey,packages,evidenceDir:output,offlineFixture});
      result.outcome='pass';
    } catch (error) {
      result.outcome='fail'; result.error=error.message; process.exitCode=1;
    } finally { await context.close(); }
    console.log(JSON.stringify(result));
    appendFileSync(join(output,'offline.jsonl'),JSON.stringify(result)+'\n');
    if (action==='setup') break;
  }
} finally { await browser.close(); }
