// Installed legacy moderation UI against the new backend, using only the assigned browser.
// AWS_PROFILE=aerobeat AWS_REGION=us-east-1 AEROBEAT_OWNED_ADMIN_BOOTSTRAP=1 AEROBEAT_REPORTS_UI=1 node scripts/e2e-reports-moderation-public.mjs
// Requires AEROBEAT_E2E_BROWSER_WS explicitly set to the currently assigned existing browser.
// Shares exact owned Cognito/Dynamo fixture cleanup with the HTTP runner; does not run that suite.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';


export async function runModerationUi({target,reporter,admin,call,seed,legacy,close,check,record,out,pin,registerReport}) {
  const require=createRequire(import.meta.url);
  const {chromium}=require('/home/derrick/.dsh/projects/aerobeat/aerobeat-web-assembly-friends-ui/node_modules/playwright');
  const ws=process.env.AEROBEAT_E2E_BROWSER_WS;
  assert.ok(ws,'Explicit assigned browser WS required; no launch or fallback');
  const url='https://www.aerobeat-workouts.com/review/integration/';
  const manifest={url,pin,scope:'unchanged installed legacy moderation client plus new backend ONLY; not birthday/privacy-new-client acceptance',viewport:{width:1280,height:720},goldenStatus:'FIRST CANDIDATES; no approved baseline, no diff metric or repin claimed',captures:[],clicks:[],browserApiRequests:0,apiResponses:[],pageErrors:[],build:null,assets:[],pass:false};
  let browser,context,page,uiError;
  const ev=(fn,arg)=>page.evaluate(fn,arg);
  const idle=async()=>{await page.waitForFunction(()=>window.__integration?.menu && !window.__integration.menu.moving,null,{timeout:25000}); await page.waitForTimeout(400);};
  async function screen(id) { await page.waitForFunction(id=>window.__integration?.menu?.screen?.id===id && !window.__integration.menu.moving,id,{timeout:25000}); }
  async function press(name) {
    await idle(); const r=await ev(n=>window.__integration.menu.hands.targetsOnScreen()[n],name); assert.ok(r,`visible real menu target ${name}`);
    await page.mouse.click((r.left+r.right)/2,(r.top+r.bottom)/2); await page.mouse.move(20,20);
    manifest.clicks.push({kind:'real mouse',target:name}); await page.waitForTimeout(250);
  }
  async function kit(name) {
    await page.waitForFunction(n=>{const x=window.__integration,h=x?.kitHost;return h?.open && [...(h.kit?.items ?? [])].some(t=>t.key===n && t.alive && t.show>=0.95) && !x.menu.moving;},name,{timeout:20000});
    await page.waitForTimeout(400);
    const r=await ev(n=>{const x=window.__integration,t=[...x.kitHost.kit.items].find(t=>t.key===n && t.alive),r=x.menu.hands.targetsOnScreen()[t.id]; return r && {x:(r.left+r.right)/2,y:(r.top+r.bottom)/2};},name);
    assert.ok(r,`registered runtime mouse rectangle ${name}`);
    assert.ok(r.x>=0 && r.x<=1280 && r.y>=0 && r.y<=720,`on-screen real kit target ${name}`);
    await page.mouse.click(r.x,r.y); await page.mouse.move(20,20); manifest.clicks.push({kind:'real mouse',target:name,x:r.x,y:r.y}); await page.waitForTimeout(450);
  }
  async function shot(state,expected) {
    await page.waitForTimeout(1000);
    const file=`${out}/${state}.png`; const bytes=await page.screenshot({path:file,fullPage:false});
    check(`${state} actual 1280x720 screenshot`,bytes.length>30000);
    manifest.captures.push({state,file,expected,sha256:createHash('sha256').update(bytes).digest('hex'),golden:'candidate only; no baseline'});
  }
  async function authenticate(a) {
    if(await ev(()=>Boolean(window.__integration?.menu))) {
      await ev(()=>{const x=window.__integration;if(x.kitHost?.open)x.kitHost.close();else x.menu.goTo({id:'home'});});
    } else {
      await page.goto(url,{waitUntil:'load',timeout:90000});
      await page.waitForFunction(()=>Boolean(window.__integration?.menu),null,{timeout:90000});
    }
    await ev(t=>window.__integration.setApiToken(t),a.token);
    await page.waitForFunction(id=>window.__integration.auth.api.athlete?.athleteId===id || window.__integration.auth.api.athlete?.subject===id,a.id,{timeout:30000}).catch(async()=>{
      // Auth hook is genuine; the canonical identity remains independently verified over actual HTTP.
      const me=await ev(async()=>window.__integration.auth.api.request('/v1/me').then(r=>r.body)); assert.equal(me.athleteId,a.id);
    });
    await screen('home'); await idle();
    check(`${a.kind} genuine browser authentication`,await ev(()=>window.__integration.auth.signedIn));
  }
  async function openFriends() {
    await press('more'); await screen('more'); await press('bubble-1'); await screen('settings');
    const i=await ev(()=>window.__integration.settingsPlace().items.findIndex(it=>it.action==='privacy')); assert.ok(i>=0);
    await press(`bubble-${i+1}`); await screen('privacy'); await press('bubble-3');
    await page.waitForFunction(()=>(window.__integration.kitHost ?? window.__integration.kit)?.open,null,{timeout:20000});
  }
  try {
    // Only this run's athletes accept rights; no upload or shared material is used.
    for(const a of [target,reporter]) await call('PUT','/v1/me/rights',a,{accepted:true});
    const own=await call('GET','/v1/friends/me',target);
    await call('POST','/v1/friends/requests',reporter,{code:own.code});
    await call('POST',`/v1/friends/requests/${reporter.id}/accept`,target,{});
    const original=await seed(target,'fuck',4);
    browser=await chromium.connect(ws,{timeout:20000});
    context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});
    page=await context.newPage();
    page.on('pageerror',e=>manifest.pageErrors.push(e.message));
    page.on('request',r=>{if(new URL(r.url()).origin==='https://api.aerobeat-workouts.com') manifest.browserApiRequests++;});
    page.on('response',async r=>{
      const u=new URL(r.url());
      if(u.origin==='https://api.aerobeat-workouts.com' && (u.pathname==='/v1/reports'||u.pathname==='/v1/friends/requests'||u.pathname==='/v1/friends/invites')) {
        const body=await r.json().catch(()=>null); const item={method:r.request().method(),path:u.pathname,status:r.status(),body}; manifest.apiResponses.push(item); record(`BROWSER ${JSON.stringify(item)}`);
      }
    });
    await authenticate(reporter);
    manifest.build=await ev(()=>({build:window.__integration.build,theme:window.__integration.registry.current().id,scripts:[...document.scripts].map(s=>s.src).filter(Boolean),title:document.title}));
    for(const asset of manifest.build.scripts) {
      const r=await fetch(asset,{signal:AbortSignal.timeout(20000)}); const bytes=Buffer.from(await r.arrayBuffer());
      manifest.assets.push({url:asset,status:r.status,etag:r.headers.get('etag'),lastModified:r.headers.get('last-modified'),bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
    }
    record(`ACTUAL_UI_BUILD ${JSON.stringify(manifest.build)}`);
    await openFriends(); await kit('friends-list');
    check('real friend list contains original full reported handle',await ev(h=>window.__integration.friends.state.list.friends.some(f=>f.handle===h),original.handle));
    await kit('friend-report-0');
    await shot('moderation-report-selector',`Actual Report ${original.handle.split('#')[0]} selector; legacy client omits discriminator, backend snapshot=${original.handle}; Offensive handle / Harassment / Cheating choices`);
    const reportResponse=page.waitForResponse(r=>r.url()==='https://api.aerobeat-workouts.com/v1/reports' && r.request().method()==='POST',{timeout:20000});
    await kit('report-offensive_handle');
    const reported=await reportResponse; check('real mouse report submitted installed HTTP201',reported.status()===201);
    check('real browser report receipt',JSON.stringify(await reported.json())==='{"reported":true}');
    const all=await call('GET','/v1/admin/reports',admin);
    const report=all.reports.find(r=>r.reporter===reporter.id && r.target===target.id && r.reason==='offensive_handle' && r.status==='open'); assert.ok(report); registerReport(report.id);
    check('mouse report captured actual original generation',report.handleSnapshot.handle===original.handle && report.handleSnapshot.changedAt===original.changedAt);
    await close(report,{decision:'uphold_handle',reason:'Owned installed UI proof'});
    const replacement=await call('GET','/v1/friends/me',target);
    check('actual upheld safe replacement',(replacement.handle||'').startsWith('athlete#') && replacement.moderation.strikes===1);
    await ev(()=>window.__integration.friends.refresh()); await kit('friends-code'); await kit('friends-list');
    check('refreshed real UI contains safe replacement',await ev(h=>window.__integration.friends.state.list.friends.some(f=>f.handle===h),replacement.handle));
    await shot('moderation-safe-replacement',`Actual refreshed friend list now shows ${replacement.handle.split('#')[0]}, not ${original.handle.split('#')[0]}; actual backend full handle=${replacement.handle}`);
    for(const [name,n] of [['shit',5],['bitch',6]]) { await seed(target,name,n); const r=await legacy(); await close(r,{decision:'uphold_handle',reason:'Owned UI restriction setup'}); }
    const restricted=await call('GET','/v1/friends/me',target);
    check('third distinct installed conduct restricts Friends',restricted.moderation.strikes===3 && restricted.moderation.restricted);
    const box=await call('GET','/v1/inbox',target); check('actual restriction inbox notice exists',box.items.some(x=>x.title==='Friends are restricted'));
    const code=(await call('GET','/v1/friends/me',reporter)).code.replace('-','');
    await authenticate(target); await openFriends(); await kit('friends-add');
    // Type through the production keypad with actual mouse clicks; no state injection.
    for(const ch of code) {
      for(let i=0;i<10;i++) {
        const has=await ev(ch=>[...window.__integration.kitHost.kit.items].some(t=>t.key===`kp-${ch}` && t.alive),ch);
        if(has) break; await kit('kp-page');
      }
      await kit(`kp-${ch}`);
    }
    check('real keypad entered owned friend code',await ev(c=>window.__integration.friends.state.code.replace('-','')===c,code));
    const blockedResponse=page.waitForResponse(r=>r.url()==='https://api.aerobeat-workouts.com/v1/friends/requests' && r.request().method()==='POST',{timeout:20000});
    await kit('kp-send'); const blocked=await blockedResponse, error=await blocked.json();
    check('actual real-click new request denied HTTP403',blocked.status()===403);
    await page.waitForFunction(()=>/restrict/i.test(window.__integration.friends.state.note),null,{timeout:10000});
    const note=await ev(()=>window.__integration.friends.state.note); record(`ACTUAL_RESTRICTION_NOTE ${note}`);
    manifest.restriction={status:blocked.status(),response:error,note};
    await shot('moderation-restricted-request',`Actual production request error text: ${note}`);
    check('all three required candidate browser states captured',manifest.captures.length===3);
    check('no page JavaScript error during actual moderation journey',manifest.pageErrors.length===0);
    manifest.pass=true;
  } catch(e) {
    uiError=e; manifest.failure=e.message;
    if(page) { await page.screenshot({path:`${out}/ui-concrete-gap.png`}).catch(()=>{}); manifest.lastState=await ev(()=>({screen:window.__integration?.menu?.screen,kitOpen:(window.__integration?.kitHost ?? window.__integration?.kit)?.open,targets:window.__integration?.kitHost?.names(),note:window.__integration?.friends?.state.note})).catch(()=>null); }
    throw e;
  } finally {
    if(context) await context.close();
    // For a connected Browser, close disconnects this client; never launch/terminate the parent server.
    if(browser) await browser.close();
    manifest.contextClosed=true; manifest.finishedAt=new Date().toISOString();
    await writeFile(`${out}/ui-manifest.json`,JSON.stringify(manifest,null,2)+'\n');
    record(`UI_RESULT ${JSON.stringify({pass:manifest.pass,browserApiRequests:manifest.browserApiRequests,captures:manifest.captures.map(x=>x.file),contextClosed:true,failure:uiError?.message})}`);
  }
  return manifest;
}

