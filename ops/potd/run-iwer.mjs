// Run one assigned IWER shard in a fresh context. Never submit a conversion.
// Keep only request timing, public resource class and outcome. No URLs or bodies.
function observeRequests(page, file, packages) {
  const started = new WeakMap();
  function record(request, outcome) {
    const url = new URL(request.url());
    if (!['http:', 'https:'].includes(url.protocol)) return;
    const kind = url.pathname.endsWith('.zip') ? 'archive' :
      url.pathname.match(/^\/v1\/(maps|picks|jobs|playlists|packages)(?:\/|$)/)?.[1] ?? request.resourceType();
    const mapId = url.pathname.match(/^\/v1\/maps\/beatsaver\/([a-f0-9]{1,8})\/package$/i)?.[1];
    if (mapId && request.method() === 'GET') {
      const key = mapId.toLowerCase();
      if (!packages.has(key)) packages.set(key, []);
      packages.get(key).push(outcome);
    }
    const now = Date.now();
    appendFileSync(file, JSON.stringify({time:new Date(now).toISOString(), kind, method:request.method(),
      host:url.hostname.endsWith('.beatsaver.com') ? 'beatsaver' : 'other',
      mapId,elapsedMs:now-(started.get(request) ?? now),outcome})+'\n');
  }
  page.on('request', r=>{ started.set(r,Date.now()); record(r,'start'); });
  page.on('response', r=>{
    record(r.request(),r.status());
    if (r.status() === 429 || r.status() === 503) {
      console.error(`Stopping on HTTP ${r.status()}`);
      process.exitCode = 1;
      void page.context().close().catch(() => {});
    }
  });
  page.on('requestfinished', r=>record(r,'finished'));
  page.on('requestfailed', r=>record(r,r.failure()?.errorText?.match(/^net::ERR_[A-Z_]+/)?.[0] ?? 'failed'));
}
import { chromium } from 'playwright';
import { hostname } from 'node:os';
import { readFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { playJourney, playTrial, signInPro, signOutPro, onboardIwer } from './journey.mjs';
import { shards } from './shards.mjs';
const [date, build, slot, count, directory, limit, size = '1280x800'] = process.argv.slice(2);
if (!['1280x800','1600x900'].includes(size)) throw Error('Expected 1280x800 or 1600x900');
const [width,height] = size.split('x').map(Number);
const hardware = hostname().split('.')[0].toLowerCase();
if (!/^dgx-spark-[abcd]$/.test(hardware)) throw Error('Expected assigned Spark');
const table = JSON.parse(readFileSync(new URL('./coverage.json',import.meta.url)));
table.build = build;
table.playlists = table.playlists.filter(p=>p.date===date);
const journeys = shards(table,Number(count))[Number(slot)];
if (!build || !journeys?.length) throw Error('Expected date, build and nonempty shard');
const evidenceDir = resolve(directory);
mkdirSync(evidenceDir,{recursive:true});
const rc = process.env.POTD_RC;
if (rc && !['0.1.4', '0.1.5', '0.1.7', '0.1.9', '0.1.10'].includes(rc)) throw Error('Unsupported POTD_RC');
const url = rc
  ? `https://www.aerobeat-workouts.com/review/release/${rc}/`
  : 'https://www.aerobeat-workouts.com/review/latest-game/integration.html';
const pro = process.env.POTD_PRO === '1';
const trial = process.env.POTD_TRIAL_QUERY;
const daily = process.env.POTD_AFTER_TRIAL_DIR;
if (daily && (!trial || resolve(daily) === evidenceDir)) throw Error('Expected trial and separate daily directory');
if (trial !== undefined && (!trial || !pro || limit !== '1')) throw Error('Trial requires Pro and limit 1');
if (pro && rc) throw Error('Pro runs require Latest');
const mixed = process.env.POTD_MIXED_DIR;
const mixedBy = Date.parse(process.env.POTD_MIXED_START_BY);
if (mixed !== undefined && (!daily || !mixed || !Number.isFinite(mixedBy) ||
    new Set([evidenceDir,resolve(daily),resolve(mixed)]).size !== 3 ||
    journeys.map(j => j[0].mode).join(',') !== 'Flow,Boxing,Mixed' ||
    journeys.some(([cell]) => cell.difficulty !== 'Easy' || cell.lane !== 'off' || cell.knees)))
  throw Error('Expected separate directories, Mixed start deadline and Easy off/off shard 0 of 30');
const browserEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('AEROBEAT_PRO_')));
const browser = await chromium.launch({env:browserEnv,args:['--disable-gpu','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try {
  for (const journey of journeys.slice(0,Number(limit ?? journeys.length))) {
    const page = await browser.newPage({serviceWorkers:'block',viewport:{width,height}});
    let signedIn = false, signingOut = false;
    try {
      const packages = new Map();
      observeRequests(page,join(evidenceDir,'requests.jsonl'),packages);
      if (process.env.POTD_AUDIO_TIMING === '1') {
        // Native players can be detached from the DOM. Observe, never control them.
        await page.addInitScript(() => {
          let serial = 0;
          const proto = AudioContext.prototype, create = proto.createMediaElementSource;
          proto.createMediaElementSource = function(media) {
            const node = create.call(this, media), id = ++serial;
            let waiting = true;
            for (const event of ['playing','seeking','waiting','pause','ended','error']) {
              media.addEventListener(event, () => {
                if (event === 'playing') waiting = false;
                if (event === 'waiting' || event === 'seeking') waiting = true;
                console.debug('potd-audio', Date.now(), id, event, media.ended, media.paused, waiting);
              });
            }
            return node;
          };
        });
        page.on('console', msg => {
          const match = /^potd-audio (\d{13}) (\d+) (playing|seeking|waiting|pause|ended|error) (true|false) (true|false) (true|false)$/.exec(msg.text());
          if (!match) return;
          const [,ms,id,event,ended,paused,waiting] = match;
          appendFileSync(join(evidenceDir,'audio.jsonl'),JSON.stringify({time:new Date(Number(ms)).toISOString(),
            id:Number(id),event,ended:ended==='true',paused:paused==='true',waiting:waiting==='true'})+'\n');
        });
      }
      // Observe delivery on the main thread without reading worker payloads.
      if (process.env.POTD_WORKER_TIMING === '1') await page.addInitScript(() => {
        let serial = 0;
        window.Worker = new Proxy(window.Worker, {
          construct(target, args, receiver) {
            const worker = Reflect.construct(target, args, receiver);
            const kind = String(args[0]).match(/\/(package-import|content-preparation)-worker-[\w-]+\.js$/)?.[1];
            if (kind) {
              const id = ++serial;
              let count = 0;
              const mark = () => console.debug(`potd-worker ${kind} ${id} ${count++} ${Date.now()}`);
              mark();
              worker.addEventListener('message', mark);
            }
            return worker;
          }
        });
      });
      if (process.env.POTD_WORKER_TIMING === '1') page.on('console', msg => {
        const match = /^potd-worker (package-import|content-preparation) (\d+) (\d+) (\d{13})$/.exec(msg.text());
        if (!match) return;
        const [,kind,id,count,ms] = match;
        appendFileSync(join(evidenceDir,'workers.jsonl'),JSON.stringify({time:new Date(Number(ms)).toISOString(),
          kind,id:Number(id),message:Number(count)})+'\n');
      });
      const diagnostic = (event, details) => {
        const label = value => typeof value === 'string' && /^[a-zA-Z …_-]{1,60}$/.test(value) ? value : null;
        appendFileSync(join(evidenceDir,'preparation.jsonl'),JSON.stringify({time:new Date().toISOString(),event,
          phase:label(details?.phase),name:label(details?.name),stage:label(details?.stage),cause:label(details?.cause?.name),
          timedOut:details?.message==='Song preparation timed out'})+'\n');
      };
      page.on('console', async msg => {
        const prefix = ['aerobeat workout preparation failed:', 'aerobeat skipping unavailable song:'].find(p=>msg.text().startsWith(p));
        if (prefix) diagnostic(prefix,await msg.args()[1]?.jsonValue().catch(()=>null));
      });
      let signingIn = pro;
      await page.route('**/*',route=>{
        const request = route.request(), dest = new URL(request.url());
        const login = signingIn && dest.origin === 'https://aerobeat-workouts.auth.us-east-1.amazoncognito.com'
          && ['POST','OPTIONS'].includes(request.method()) && ['/login','/oauth2/token'].includes(dest.pathname);
        const revoke = signingOut && dest.origin === 'https://aerobeat-workouts.auth.us-east-1.amazoncognito.com'
          && ['POST','OPTIONS'].includes(request.method()) && dest.pathname === '/oauth2/revoke';
        // Read-only: Search gets song covers from it.
        const readiness = request.method() === 'POST' && request.url() === 'https://api.aerobeat-workouts.com/v1/charts/readiness';
        return request.method() === 'GET' || login || revoke || readiness ? route.continue() : route.abort();
      });
      await page.addInitScript({content:`${readFileSync(process.env.AEROBEAT_IWER,'utf8')}\n;(() => {
        const d = new IWER.XRDevice(IWER.metaQuest3);
        d.installRuntime({forceInstall:true}); window.__xrDevice=d;
      })();`});
      await page.goto(url,{waitUntil:'domcontentloaded'});
      const checkBuild = async () => {
        if (!await page.locator('script[src]').evaluateAll((els,b)=>els.some(e=>new URL(e.src).pathname.split('/').pop()===b),build)) throw Error('Unexpected Latest build');
      };
      await checkBuild();
      if (pro) {
        await page.waitForFunction(() => window.__integration?.round5?.route === 'setup');
        await signInPro(page,url);
        signedIn = true;
        console.log('Pro sign-in verified');
        signingIn = false;
        await checkBuild();
      }
      await onboardIwer(page);
      if (trial) {
        const result = await playTrial({page,url,journey,packages,evidenceDir,query:trial,slot:Number(process.env.POTD_TRIAL_SLOT ?? 1)});
        appendFileSync(join(evidenceDir,'trial.jsonl'),JSON.stringify({...result,hardware,build,runType:'iwer',timestamp:new Date().toISOString()})+'\n');
        if (!daily) continue;
        console.log('Trial through Results verified; continuing with daily');
      }
      const workouts = mixed ? [[journeys[1],daily],[journeys[2],mixed]] : [[journey,daily || evidenceDir]];
      for (const [workout,output] of workouts) {
        if (mixed && output === mixed && Date.now() >= mixedBy) {
          console.log('Mixed not checked: start deadline reached');
          break;
        }
        if (daily) {
          mkdirSync(output);
          packages.clear();
          await page.goto(url,{waitUntil:'domcontentloaded'});
          await checkBuild();
          await page.waitForFunction(() => window.__integration?.auth?.signedIn &&
            window.__integration.state.athleteTier === 'paid' && window.__integration.round5?.route === 'setup');
          await onboardIwer(page);
        }
        await page.waitForFunction(id=>[...(window.__integration?.round5?.kit?.items ?? [])].some(p=>p.alive && !p.removing && p.playlist?.id===id),workout[0].playlistId,{timeout:45000});
        const rows = await playJourney({page,url,journey:workout,packages,evidenceDir:output});
        const timestamp = new Date().toISOString();
        for (const [i,outcome] of rows.entries()) appendFileSync(join(output,'results.jsonl'),JSON.stringify({...workout[i],hardware,runType:'iwer',timestamp,...outcome})+'\n');
        console.log(`${workout[0].mode} through Results verified`);
      }
    } catch (error) {
      if (pro) {
        // Never capture account screens, OAuth URLs or form values on failure.
        const reason = /^Pro login stopped during (mouse setup|account|hosted login|paid return)$/.test(error.message)
          ? error.message : 'Pro run stopped before verified Results';
        const frames = error.stack?.match(/(?:journey|run-iwer)\.mjs:\d+:\d+/g) ?? [];
        throw Error([reason, ...frames].join(' '));
      }
      console.error(await page.evaluate(()=>{const x=window.__integration;return {mode:x?.state?.mode,route:x?.round5?.route,difficulty:x?.round5?.difficulty,preview:JSON.stringify(x?.round5?.previewSnapshot),locked:[...(x?.round5?.kit?.items??[])].filter(p=>p.alive&&!p.hidden&&p.locked).map(p=>p.key??p.name),xr:x?.menu?.xr?.active,daily:x?.content?.playlistOfTheDay?.id,keys:[...(x?.round5?.kit?.items??[])].filter(p=>p.alive&&!p.hidden).map(p=>p.key??p.name).slice(0,30)}}));
      const prep = await page.evaluate(()=>{
        const p = window.__integration?.state?.run?.preparation;
        return {phase:p?.phase,name:p?.operation?.signal?.reason?.name};
      });
      appendFileSync(join(evidenceDir,'preparation.jsonl'),JSON.stringify({event:'stopped',
        phase:/^[a-zA-Z …_-]{1,60}$/.test(prep.phase) ? prep.phase : null,
        name:/^[a-zA-Z]+Error$/.test(prep.name) ? prep.name : null})+'\n');
      await page.screenshot({path:join(evidenceDir,'stopped.png')});
      throw error;
    } finally {
      if (signedIn) {
        signingOut = true;
        try {
          await signOutPro(page,url);
          console.log('App and hosted sign-out verified');
        } catch (error) {
          console.error('Sign-out unverified', error.stack?.match(/journey\.mjs:\d+:\d+/g) ?? []);
          process.exitCode = 1;
        }
      }
      await page.close();
    }
  }
} finally { await browser.close(); }
