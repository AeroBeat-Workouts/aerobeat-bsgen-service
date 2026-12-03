// Real installed HTTP proof. Owned Cognito fixtures only; credentials remain in memory.
// Run on Pico: AWS_PROFILE=aerobeat AWS_REGION=us-east-1 AEROBEAT_OWNED_ADMIN_BOOTSTRAP=1 node scripts/e2e-reports-moderation-public.mjs
// No dispatch, global settings changes, scans for cleanup, uploads or deployments.
// Optional AEROBEAT_REPORTS_UI=1 connects ONLY the explicitly assigned existing browser; skips HTTP suite.
// Optional AEROBEAT_REPORTER_ABUSE_ONLY=1 proves ONE owned abuse close/strike/warning with unchanged target; no browser or full suite.
// Optional AEROBEAT_HANDLE_FILTER_ONLY=1 uses ONE new free fixture: actual profanity rejection then allowlisted first assignment; no browser/admin/reports.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
const vendor = process.env.AEROBEAT_AWS_VENDOR || new URL('../../aerobeat-vendor-aws/', import.meta.url).pathname;
const require = createRequire(`${vendor}/package.json`);
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand, QueryCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
process.env.AWS_PROFILE ||= 'aerobeat'; process.env.AWS_REGION = 'us-east-1';
const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-1' }));
const B = 'https://api.aerobeat-workouts.com', pool = 'us-east-1_5vfqfRKzQ';
const pin = { service: 'f088ab941e7b7bab53c8ac63f6d62bae71f035bd', vendor: 'be2fc958117616db31f269008e4e7ff90648c74d', template: 58, authority: 'API owner cleared installed target; supplied pin' };
const run = `reports-${Date.now()}-${randomBytes(4).toString('hex')}`;
const out = process.env.AEROBEAT_REPORTS_OUT || `.tmp/evidence/${run}`;
await mkdir(out, { recursive: true });
const accounts = [], reports = new Set(), rows = new Map(), handles = new Set(), log = [];
const uiMode=process.env.AEROBEAT_REPORTS_UI==='1', abuseMode=process.env.AEROBEAT_REPORTER_ABUSE_ONLY==='1', filterMode=process.env.AEROBEAT_HANDLE_FILTER_ONLY==='1';
let checks = 0, requests = 0, failure = null, cleanup = null, before, uiEvidence=null, abuseEvidence=null, filterEvidence=null;
const record = s => { log.push(s); console.log(s); };
const check = (name, ok) => { assert.ok(ok, name); checks++; record(`PASS ${name}`); };
const aws = (...args) => { try { return JSON.parse(execFileSync('aws', [...args, '--output', 'json'], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'], env: { ...process.env, AWS_PAGER: '' } }) || '{}'); } catch (e) { const code = String(e.stderr || '').match(/\((\w+)\)/)?.[1] || 'operation_failed'; throw Object.assign(new Error(`AWS ${args[0]} ${args[1]}: ${code} (credential-bearing details withheld)`), { code }); } };
const key = (table, k) => { rows.set(JSON.stringify([table,k]), [table,k]); return k; };
const get = async (table, k) => (await doc.send(new GetCommand({ TableName: table, Key: k, ConsistentRead: true }))).Item;
async function query(table, pkName, pk) { let start, all=[]; do { const r=await doc.send(new QueryCommand({ TableName:table, ConsistentRead:true, KeyConditionExpression:'#p = :p', ExpressionAttributeNames:{'#p':pkName}, ExpressionAttributeValues:{':p':pk}, ExclusiveStartKey:start })); all.push(...(r.Items||[])); start=r.LastEvaluatedKey; } while(start); return all; }
const socialKey = (pk, sk='key') => key('aerobeat-social',{pk,sk});
async function flags() { const v=(await get('aerobeat-meta',{pk:'settings'}))?.values || {}; return { email:v['notify.email.enabled'] ?? false, sms:v['notify.sms.enabled'] ?? false }; }
function captureProfile(p,a) { if(p?.code) { const c=p.code.replace('-',''); socialKey(`code#${c}`); } if(p?.handle) { const full=p.number ? `${p.handle}#${p.number}` : p.handle; const k=`handle#${full.toLowerCase()}`; handles.add(k); socialKey(k); } }
async function call(method,path,a,body,expected=200) {
  const start=Date.now(); requests++;
  const r=await fetch(B+path,{method,headers:{'content-type':'application/json',...(a?{authorization:`Bearer ${a.token}`}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(30000)});
  const text=await r.text(); let b; try { b=JSON.parse(text); } catch { b={unparsed:text.slice(0,300)}; }
  // Record actual response bodies only for owned routes; admin list can contain foreign reports.
  const evidence = path==='/v1/admin/reports' && r.status===200 ? { reports:b.reports?.filter(x=>reports.has(x.id)||accounts.some(a=>a.id && (x.reporter===a.id||x.target===a.id))) } : b;
  record(JSON.stringify({method,path,status:r.status,ms:Date.now()-start,body:evidence}));
  if(b.id && method==='POST' && path==='/v1/reports') reports.add(b.id);
  if(a && (path==='/v1/friends/me'||path==='/v1/me/age')) captureProfile(b.profile||b,a);
  assert.equal(r.status,expected,`${method} ${path}: ${JSON.stringify(evidence)}`); checks++; return b;
}
async function make(kind,clientId) {
  const email=`e2e-${run}-${kind}@aerobeat-workouts.com`, a={email,kind};
  const made=aws('cognito-idp','admin-create-user','--user-pool-id',pool,'--username',email,'--message-action','SUPPRESS','--user-attributes',JSON.stringify([{Name:'email',Value:email},{Name:'email_verified',Value:'true'}]));
  accounts.push(a); a.sub=made.User.Attributes.find(x=>x.Name==='sub').Value;
  const password=`Qa-${randomBytes(18).toString('hex')}9a!`;
  aws('cognito-idp','admin-set-user-password','--user-pool-id',pool,'--username',email,'--password',password,'--permanent');
  a.token=aws('cognito-idp','initiate-auth','--client-id',clientId,'--auth-flow','USER_PASSWORD_AUTH','--auth-parameters',`USERNAME=${email},PASSWORD=${password}`).AuthenticationResult.IdToken;
  a.id=(await call('GET','/v1/me',a)).athleteId;
  check(`${kind} canonical athlete identity`,typeof a.id==='string' && a.id.length>10);
  for(const athleteId of [a.id,`ident#cognito:${a.sub}`,`email#${email}`]) key('aerobeat-athletes',{athleteId});
  return a;
}
async function ownedTier(a,tier) {
  const row=await get('aerobeat-athletes',{athleteId:a.id});
  assert.equal(row.email,a.email); assert.ok(row.identities.includes(`cognito:${a.sub}`));
  await doc.send(new UpdateCommand({TableName:'aerobeat-athletes',Key:{athleteId:a.id},UpdateExpression:'SET tier = :t',ConditionExpression:'email = :e',ExpressionAttributeValues:{':t':tier,':e':a.email}}));
}
async function seed(a,handle,day) {
  const k={pk:`ath#${a.id}`,sk:'profile'}, row=await get('aerobeat-social',k); assert.ok(row?.p);
  captureProfile(row.p,a);
  const number=String(Number.parseInt(randomBytes(2).toString('hex'),16)%10000).padStart(4,'0'), changedAt=`2026-10-${String(day).padStart(2,'0')}T12:00:00.000Z`;
  const claim={pk:`handle#${handle}#${number}`,sk:'key'};
  await doc.send(new PutCommand({TableName:'aerobeat-social',Item:{...claim,athleteId:a.id},ConditionExpression:'attribute_not_exists(pk)'}));
  socialKey(claim.pk);
  await doc.send(new PutCommand({TableName:'aerobeat-social',Item:{...row,p:{...row.p,handle,number,handleChangedAt:changedAt}}}));
  // Register all deterministic safe-reset candidates; delete only if actual owner is ours.
  const seed=createHash('sha256').update(JSON.stringify([a.id,`${handle}#${number}`,changedAt])).digest().readUInt32BE(0);
  for(let i=0;i<20;i++) handles.add(`handle#athlete#${String((seed+i)%10000).padStart(4,'0')}`);
  return {handle:`${handle}#${number}`,changedAt};
}
let admin,target,reporter,spare;
async function legacy(actor=reporter,reason='offensive_handle',victim=target) {
  const r=await call('POST','/v1/reports',actor,{athlete:victim.id,reason},201);
  check('legacy minimal receipt',r.reported===true && Object.keys(r).length===1);
  const list=await call('GET','/v1/admin/reports',admin);
  const owned=list.reports.filter(r=>r.reporter===actor.id && r.target===victim.id);
  for(const x of owned) reports.add(x.id);
  const found=owned.find(r=>r.status==='open' && !used.has(r.id)); assert.ok(found); used.add(found.id); return found;
}
const used=new Set();
const close=(r,body)=>call('POST',`/v1/admin/reports/${encodeURIComponent(r.id)}`,admin,body);
async function cleanupOwned() {
  const errors=[];
  // Recover owned report IDs even if a response was lost; only owned reporter/target matches.
  if(admin?.token) { try { const list=await call('GET','/v1/admin/reports',admin); for(const r of list.reports||[]) if(accounts.some(a=>a.id && (r.reporter===a.id||r.target===a.id))) reports.add(r.id); } catch(e) { errors.push(`report recovery: ${e.message}`); } }
  for(const id of reports) { socialKey(`report#${id}`,'report'); socialKey(`moderation-report#${id}`); }
  for(const a of accounts) {
    try {
      if(!a.id && a.sub) a.id=(await get('aerobeat-athletes',{athleteId:`ident#cognito:${a.sub}`}))?.target;
      if(a.id) {
        for(const athleteId of [a.id,`ident#cognito:${a.sub}`,`email#${a.email}`]) key('aerobeat-athletes',{athleteId});
        for(const pk of [`ath#${a.id}`,`moderation#${a.id}`,`ref#${a.id}`]) for(const row of await query('aerobeat-social','pk',pk)) {
          socialKey(pk,row.sk); if(row.p) captureProfile(row.p,a);
          if(pk===`moderation#${a.id}` && row.sk.startsWith('strike#')) socialKey(`moderation-strike#${a.id}#${row.sk.slice(7)}`);
          if(row.sk.startsWith('invite#')) socialKey(row.sk,'invite');
        }
        // Exact known per-athlete counters; minute range is this run's actual request interval.
        for(const day of new Set([new Date(started).toISOString().slice(0,10),new Date().toISOString().slice(0,10)])) for(const p of ['report','req']) socialKey(`${p}#${a.id}#${day}`,'count');
        for(let min=Math.floor(started/60000); min<=Math.floor(Date.now()/60000); min++) socialKey(`look#${a.id}#${min}`,'count');
        for(const row of await query('aerobeat-activity','athleteId',a.id)) key('aerobeat-activity',{athleteId:a.id,sk:row.sk});
        key('aerobeat-meta',{pk:`rating#${a.id}`});
      }
    } catch(e) { errors.push(`owned row inventory ${a.kind}: ${e.message}`); }
  }
  for(const pk of handles) { try { const row=await get('aerobeat-social',{pk,sk:'key'}); if(row && accounts.some(a=>a.id===row.athleteId)) socialKey(pk); } catch(e) { errors.push(`handle inventory: ${e.message}`); } }
  let deleted=0;
  for(const [table,k] of rows.values()) { try {
    if(table==='aerobeat-social' && k.sk==='key' && /^(handle|code)#/.test(k.pk)) {
      const current=await get(table,k);
      if(current && !accounts.some(a=>a.id===current.athleteId)) throw new Error('foreign owner: refusing deletion');
    }
    await doc.send(new DeleteCommand({TableName:table,Key:k})); if(await get(table,k)) throw new Error('row remains'); deleted++;
  } catch(e) { errors.push(`cleanup ${table} ${JSON.stringify(k)}: ${e.message}`); } }
  for(const a of accounts.filter(a=>a.id)) for(const [table,name,value] of [['aerobeat-social','pk',`ath#${a.id}`],['aerobeat-social','pk',`moderation#${a.id}`],['aerobeat-social','pk',`ref#${a.id}`],['aerobeat-activity','athleteId',a.id]]) {
    try { assert.equal((await query(table,name,value)).length,0,`owned partition remains ${table}/${value}`); } catch(e) { errors.push(e.message); }
  }
  for(const a of accounts) { try { aws('cognito-idp','admin-delete-user','--user-pool-id',pool,'--username',a.email); try { aws('cognito-idp','admin-get-user','--user-pool-id',pool,'--username',a.email); throw new Error('owned Cognito user remains'); } catch(e) { if(e.code!=='UserNotFoundException') throw e; } } catch(e) { errors.push(`Cognito ${a.kind}: ${e.message}`); } }
  const after=await flags(); check('global email/SMS stayed OFF and unchanged',JSON.stringify(after)===JSON.stringify(before) && !after.email && !after.sms);
  cleanup={deletedAndReadAbsent:deleted,cognitoDeletedAndReadAbsent:accounts.length,errors,flagsBefore:before,flagsAfter:after,ownedIds:accounts.map(a=>({kind:a.kind,id:a.id,sub:a.sub,email:a.email})),reportIds:[...reports],explicitRows:[...rows.values()]};
  assert.equal(errors.length,0,JSON.stringify(errors));
}
const started=Date.now();
try {
  assert.ok([uiMode,abuseMode,filterMode].filter(Boolean).length<=1,'Select only one bounded proof mode');
  assert.equal(process.env.AEROBEAT_OWNED_ADMIN_BOOTSTRAP,'1','Explicit owned canonical-tier admin bootstrap approval required (Cognito has no admin group)');
  before=await flags(); check('global delivery flags OFF before setup',!before.email && !before.sms);
  const clientId=JSON.parse(aws('secretsmanager','get-secret-value','--secret-id','aerobeat-dev-accounts').SecretString).clientId;
  if(!filterMode) {
    admin=await make('admin',clientId); await ownedTier(admin,'admin');
    check('genuine owned admin authorized from canonical tier',(await call('GET','/v1/me',admin)).tier==='admin');
  }
  target=await make('target',clientId);
  if(!filterMode) reporter=await make('reporter',clientId);
  if(!uiMode && !abuseMode && !filterMode) spare=await make('spare',clientId);
  for(const a of [target,reporter,spare].filter(Boolean)) {
    if(!filterMode) await ownedTier(a,'paid');
    const age=await call('PUT','/v1/me/age',a,{month:2,day:29,year:1988});
    if(filterMode) { check('new owned filter fixture has no first handle or cooldown',age.profile.handle===null && !age.profile.handleChangeableAt); continue; }
    await call('PUT','/v1/friends/me',a,{handle:`Qa${a.kind}${run.slice(-6)}`});
    await call('PUT','/v1/notify/me',a,{email:Object.fromEntries(['friend_request','request_accepted','reactions_digest','weekly_digest','referral_earned'].map(x=>[x,false]))});
  }
  if(filterMode) {
    const rejected=await call('PUT','/v1/friends/me',target,{handle:'fuck'},400);
    check('canonical profanity rejected by actual filter, not syntax/cooldown',rejected.code==='invalid_request' && rejected.message==="that handle isn't allowed; please choose another" && !/cooldown|30 days|change.*later/i.test(rejected.message));
    const afterRejection=await call('GET','/v1/friends/me',target);
    check('filter rejection does not assign handle or start cooldown',afterRejection.handle===null && !afterRejection.handleChangeableAt);
    const accepted=await call('PUT','/v1/friends/me',target,{handle:'Scunthorpe'});
    check('actual allowlisted whole-name first assignment accepted',/^Scunthorpe#\d{4}$/.test(accepted.handle));
    filterEvidence={athlete:target.id,rejectedCandidate:'fuck',rejection:rejected,noHandleAfterRejection:true,acceptedCandidate:'Scunthorpe',acceptedHandle:accepted.handle};
  } else if(abuseMode) {
    const targetBefore=await call('GET','/v1/friends/me',target), reporterBefore=await call('GET','/v1/friends/me',reporter);
    const targetInboxBefore=await call('GET','/v1/inbox',target);
    check('both owned athletes start with clean standing',[targetBefore,reporterBefore].every(p=>p.moderation.strikes===0 && p.moderation.warnings===0 && !p.moderation.restricted));
    const report=await legacy(reporter,'harassment');
    const decision=await close(report,{decision:'reporter_abuse',reason:'Owned explicit installed proof: moderator confirmed reporter abuse'});
    check('actual admin reporter_abuse decision is final',decision.status==='actioned' && decision.finalDecision.decision==='reporter_abuse' && decision.finalDecision.actor===admin.id);
    check('actual reporter_abuse strike belongs to reporter only',decision.moderation.strike.athlete===reporter.id && decision.moderation.strike.athlete!==target.id);
    const reporterAfter=await call('GET','/v1/friends/me',reporter), targetAfter=await call('GET','/v1/friends/me',target);
    check('reporter own standing is one strike and one warning, not restricted',reporterAfter.moderation.strikes===1 && reporterAfter.moderation.warnings===1 && !reporterAfter.moderation.restricted);
    check('reporter handle is not reset',reporterAfter.handle===reporterBefore.handle);
    assert.deepEqual(targetAfter,targetBefore); check('target entire own Friends profile unchanged',true);
    const reporterInbox=await call('GET','/v1/inbox',reporter), targetInboxAfter=await call('GET','/v1/inbox',target);
    check('reporter own actual inbox contains first conduct warning',reporterInbox.items.length===1 && reporterInbox.items[0].title==='Friends conduct warning' && /warning 1 of 2/.test(reporterInbox.items[0].body));
    assert.deepEqual(targetInboxAfter,targetInboxBefore); check('target own inbox unchanged',true);
    abuseEvidence={reportId:report.id,decision:'reporter_abuse',reporter:reporter.id,target:target.id,reporterStanding:reporterAfter.moderation,reporterWarning:reporterInbox.items[0],targetProfileUnchanged:true,targetInboxUnchanged:true};
  } else if(uiMode) {
    const { runModerationUi }=await import('./e2e-friends-moderation-public.mjs');
    uiEvidence=await runModerationUi({target,reporter,admin,call,seed,legacy,close,check,record,out,pin,registerReport:id=>reports.add(id)});
  } else {
  // Set only for a continuation whose earlier real public-flow evidence is retained.
  if(process.env.AEROBEAT_REPORTS_MODERATION_ONLY!=='1') {
  await call('POST','/v1/reports',null,{athlete:target.id,reason:'harassment'},401);
  await call('GET','/v1/admin/reports',null,undefined,401);
  await call('GET','/v1/admin/reports',reporter,undefined,403);
  // Exactly ONE anonymous content submission, never a quota/burst check.
  const receipt=await call('POST','/v1/reports',null,{category:'broken',details:`Owned synthetic ${run}; no external action requested`,context:{playlistSource:'beatsaver',playlistId:run,songKeys:['beatsaver:qa-owned']},contact:{name:'Owned QA',email:'qa@example.invalid'}},201);
  check('anonymous receipt minimal',receipt.reported===true && Object.keys(receipt).length===2);
  const content=(await call('GET','/v1/admin/reports',admin)).reports.find(x=>x.id===receipt.id);
  check('actual optional context/contact stored',content.reporter===null && content.context.playlistId===run && content.contact.email==='qa@example.invalid');
  await call('POST',`/v1/admin/reports/${encodeURIComponent(receipt.id)}`,reporter,{status:'actioned'},403);
  await close(content,{status:'actioned'}); check('content close immutable',(await close(content,{status:'open'})).status==='actioned');
  const falseReport=await legacy(reporter,'harassment'); await close(falseReport,{status:'actioned'});
  check('generic false report gives no strike',(await call('GET','/v1/friends/me',target)).moderation.strikes===0);
  }
  const t=await call('GET','/v1/friends/me',target), s=await call('GET','/v1/friends/me',spare);
  await call('POST','/v1/friends/requests',reporter,{code:t.code});
  await call('POST',`/v1/friends/requests/${reporter.id}/accept`,target,{});
  await call('POST','/v1/friends/requests',target,{code:s.code});
  const invite=await call('POST','/v1/friends/invites',target,{},201); socialKey(`invite#${invite.token}`,'invite');
  const playlist=await call('POST','/v1/music/playlists',target,{title:run,songs:[]},201);
  await call('PUT',`/v1/music/playlists/${playlist.id}/shares`,target,{friends:[reporter.id]});
  const snapshot=await seed(target,'fuck',1), one=await legacy(), dup=await legacy();
  check('original full handle and generation captured',one.handleSnapshot.handle===snapshot.handle && one.handleSnapshot.changedAt===snapshot.changedAt);
  check('intake alone never strikes',(await call('GET','/v1/friends/me',target)).moderation.strikes===0);
  const d=await close(one,{decision:'uphold_handle',reason:`Owned ${run}`});
  check('final actor is genuine admin athlete',d.finalDecision.actor===admin.id);
  const first=await call('GET','/v1/friends/me',target); check('first upheld handle safely reset once',first.moderation.strikes===1 && !first.moderation.restricted && first.handle.startsWith('athlete#'));
  let inbox=await call('GET','/v1/inbox',target); const warning=inbox.items.find(x=>x.kind==='friends_moderation');
  check('actual first inbox warning',warning?.body.includes('warning 1'));
  await call('POST',`/v1/inbox/${warning.id}/read`,target,{});
  await Promise.all([close(one,{decision:'uphold_handle'}),close(dup,{decision:'uphold_handle'}),close(dup,{status:'dismissed'})]);
  const again=await call('GET','/v1/friends/me',target); check('concurrent duplicate/idempotent reset and strike',again.moderation.strikes===1 && again.handle===first.handle);
  inbox=await call('GET','/v1/inbox',target); check('one warning retains read state',inbox.items.filter(x=>x.kind==='friends_moderation').length===1 && inbox.items.find(x=>x.id===warning.id).read);
  for(const [handle,n] of [['shit',2],['bitch',3]]) {
    await seed(target,handle,n); const r=await legacy();
    // A completed safe rename before review must survive original-conduct adjudication.
    let safe; if(n===2) safe=await call('PUT','/v1/friends/me',target,{handle:`Safe${run.slice(-6)}`});
    await close(r,{decision:'uphold_handle'});
    const me=await call('GET','/v1/friends/me',target); check(`standing ${n} and Friends-only threshold`,me.moderation.strikes===n && me.moderation.restricted===(n===3) && (!safe||me.handle===safe.handle));
    const box=await call('GET','/v1/inbox',target); check(`actual ${n===2?'second warning':'restriction notice'}`,box.items.some(x=>n===2?x.body.includes('warning 2'):x.title==='Friends are restricted'));
  }
  await call('POST','/v1/friends/requests',target,{code:s.code},403);
  await call('POST',`/v1/friends/requests/${reporter.id}/accept`,target,{},403);
  await call('POST','/v1/friends/invites',target,{},403);
  const hidden=await call('POST','/v1/friends/requests',spare,{code:t.code}); check('restricted lookup remains opaque',hidden.sent===true && !hidden.friends);
  check('restricted friend card excluded',!(await call('GET','/v1/friends/view',reporter)).cards.some(x=>x.athleteId===target.id));
  await call('PUT',`/v1/friends/feed/${reporter.id}/owned-no-event/reaction`,target,{emoji:'heart'},403);
  const privateList=await call('POST','/v1/music/playlists',target,{title:`Private ${run}`,songs:[]},201);
  await call('PUT',`/v1/music/playlists/${privateList.id}/shares`,target,{friends:[reporter.id]},403);
  await call('GET',`/v1/music/shared/${target.id}/${playlist.id}`,reporter);
  await call('PUT',`/v1/music/playlists/${playlist.id}/shares`,target,{friends:[]});
  await call('GET','/v1/music',target);
  await call('POST','/v1/music/uploads',target,{sha256:'invalid'},400);
  await call('POST','/v1/activity',target,{kind:'playlist_play',playlist:run,durationSec:60,completed:true,score:{points:101}},201);
  await call('GET','/v1/me/trends',target); await call('GET','/v1/rating',target);
  await legacy(target,'harassment',reporter);
  await call('POST',`/v1/friends/requests/${reporter.id}/decline`,target,{});
  await call('POST',`/v1/friends/${spare.id}/block`,target,{});
  await call('DELETE',`/v1/friends/${spare.id}/block`,target);
  await call('PUT','/v1/friends/me',target,{handle:`Final${run.slice(-6)}`,enabled:false});
  await call('PUT','/v1/friends/me',target,{enabled:true});
  check('safe rename and toggle preserve restriction',(await call('GET','/v1/friends/me',target)).moderation.restricted);
  const own=await call('GET','/v1/me',target); check('fitness account and birthday remain available',own.birthday.day===29 && own.birthday.month===2 && own.tier==='paid');
  }
} catch(e) { failure={message:e.message}; record(`FAIL ${e.message}`); }
finally {
  try { await cleanupOwned(); } catch(e) { cleanup ||= {errors:[e.message]}; failure ||= {message:`cleanup: ${e.message}`}; record(`FAIL cleanup ${e.message}`); }
  const result={run,pin,scope:filterMode?'installed first-handle filter rejection and allowlisted whole-name acceptance':abuseMode?'one installed reporter_abuse decision; reporter standing/warning and unchanged target':uiMode?'installed moderation UI candidate captures':process.env.AEROBEAT_REPORTS_MODERATION_ONLY==='1'?'moderation continuation; public-flow proof is in prior run':'public reports and moderation',base:B,level:'installed',screenshot:uiMode?'See ui-manifest.json: new candidate states, no approved baseline':'N/A: HTTP nonvisual only; parent owns browser evidence',checks,requests,uiEvidence,abuseEvidence,filterEvidence,pass:!failure,failure,cleanup,limitations:['No anonymous quota/burst check','No successful upload/audio claim',uiMode?'No birthday/privacy-new-client claim; unchanged legacy moderation client only':'No UI/screenshot claim','Pin supplied by API owner, not independently read from deployment metadata']};
  await writeFile(`${out}/http.log`,log.join('\n')+'\n'); await writeFile(`${out}/result.json`,JSON.stringify(result,null,2)+'\n');
  record(`RESULT ${JSON.stringify({pass:result.pass,checks,requests,out,cleanupErrors:cleanup?.errors})}`);
  if(failure) process.exitCode=1;
}
