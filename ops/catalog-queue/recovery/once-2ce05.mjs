// 2ce05 (batch gpu1798853772, 8:48 PM ET): journal started+uncertain ERR_ASSERTION (publish admission MemAvailable<100 GiB after the Spark recipe loaded on D). bb75 GO needed for live:
// one bounded expired-lease reset for exactly 2ce05 (attempts=1, lease past expiry, 0/19 catalog). Copy of once-16517.mjs with only the allow-list changed.
// RESET_DRY=1 performs only the reads.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {normalizeRecipe} from '../service/src/domain/identity.js';
const vendor=createRequire(new URL('../vendor/src/index.js',import.meta.url));
const {DynamoDBClient}=vendor('@aws-sdk/client-dynamodb');
const {DynamoDBDocumentClient,TransactGetCommand,UpdateCommand}=vendor('@aws-sdk/lib-dynamodb');
const {S3Client,HeadObjectCommand,GetObjectCommand}=vendor('@aws-sdk/client-s3');
const doc=DynamoDBDocumentClient.from(new DynamoDBClient({maxAttempts:1}));
const s3=new S3Client({maxAttempts:1});
const read=p=>fs.readFileSync(p,'utf8'),sha=s=>createHash('sha256').update(s).digest('hex');
const ALLOWED={'2ce05':'gpu1798853772'};
const dry=process.env.RESET_DRY==='1';
function guard(){for(const p of ['STOP','../STOP','../active',process.env.HOME+'/aerobeat-prebake/host-d/STOP'])assert(!fs.existsSync(p),p);}
const recipe=normalizeRecipe({musicalAnalysisVersion:'1.0.0',bsgenVersion:'1.5.3',weightsHash:'9616d0e03c4e370e68a45b9d247322a814e54dc9d121a448c67b0dc7198f235c'});
const get=(t,Key)=>({Get:{TableName:'aerobeat-'+t,Key}});
for(const m of Object.keys(ALLOWED)){
 guard();const run=ALLOWED[m];
 const row=JSON.parse(read(run+'.json')).rows.find(r=>r.pin.mapId===m);assert(row,m);const {pin}=row;
 const j=`gpu-journal/${m}.jsonl`,journal=read(j),dest=`recovered/${m}-${run.slice(3)}`;
 assert.deepEqual(journal.trim().split('\n').map(l=>JSON.parse(l).status),['started','uncertain']);
 assert(!fs.existsSync(dest)&&fs.existsSync(`gpu-inbox/${m}.ready`)&&!fs.existsSync(`archive/${m}.ready`));
 const raw=read(`gpu-inbox/${m}.ready/manifest`),body=raw.slice(raw.indexOf('\n')+1);
 assert.equal(raw.split('\n')[0],row.manifest);assert.equal(sha(body),row.manifest);
 const {objects,records}=JSON.parse(body);assert.deepEqual(JSON.parse(body).pin,pin);
 assert(objects.length===24&&new Set(objects.map(o=>o.key)).size===24&&records.length===19);
 const items=[get('queue',{id:pin.id}),...[...new Set([m,m.toUpperCase()])].map(x=>get('takedowns',{mapRef:'beatsaver#'+x,sk:'tombstone'})),...records.map(({chartKey})=>get('catalog',{chartKey}))];
 const snapshot=async()=>{guard();const {Responses:r}=await doc.send(new TransactGetCommand({TransactItems:items}));assert(r.length===items.length&&items.length===3+records.length-(m===m.toUpperCase()?1:0)&&r.slice(1).every(x=>!x.Item),'catalog/takedown present');return r[0].Item};
 const q=await snapshot();
 assert.equal(q.payload.purpose,'backfill');assert.deepEqual(q.payload.recipe,recipe);
 assert(q.id===pin.id&&q.mapId===m&&q.intermediateKey===pin.intermediateKey&&q.inputDigest===pin.inputDigest);
 assert(q.state==='leased'&&q.attempts===1&&typeof q.leaseId==='string'&&Number.isSafeInteger(q.leaseExpiresAt)&&Date.now()>q.leaseExpiresAt,'lease not expired/attempts!=1');
 let absent=0,matched=0;
 for(const {key:Key,sha256} of objects){
  guard();const target={Bucket:process.env.CHART_BUCKET,Key};
  try{await s3.send(new HeadObjectCommand(target))}
  catch(e){if(e.name!=='NotFound'||e.$metadata?.httpStatusCode!==404)throw e;absent++;continue}
  const o=await s3.send(new GetObjectCommand(target));assert.equal(sha(await o.Body.transformToByteArray()),sha256,'HASH MISMATCH '+Key);matched++;
 }
 assert.deepEqual(await snapshot(),q);
 console.log(JSON.stringify({mapId:m,state:q.state,attempts:q.attempts,leaseExpired:new Date(q.leaseExpiresAt).toISOString(),catalog:'0/19',s3matched:matched,s3absent:absent,dry}));
 if(dry)continue;
 assert.equal(process.env.RESET_ONCE,'2ce05');
 const names={},values={':queued':'queued',':zero':0,':nil':null},conds=[];
 for(const [k,v] of Object.entries(q)){assert(/^[a-zA-Z]+$/.test(k));names['#'+k]=k;values[':'+k]=v;conds.push('#'+k+' = :'+k)}
 fs.mkdirSync(dest);fs.copyFileSync(j,dest+`/${m}.jsonl`,fs.constants.COPYFILE_EXCL);
 const log=status=>fs.appendFileSync(dest+'/reset.jsonl',JSON.stringify({time:Date.now(),status,mapId:m,run,attempts:[1,0],leasedAt:q.leasedAt,holderSha256:sha(q.leaseId),journalSha256:sha(journal),s3matched:matched,s3absent:absent})+'\n',{flush:true});
 log('conditional-reset-requested');guard();
 const result=await doc.send(new UpdateCommand({TableName:'aerobeat-queue',Key:{id:pin.id},ConditionExpression:conds.join(' AND '),ExpressionAttributeNames:names,ExpressionAttributeValues:values,UpdateExpression:'SET #state=:queued, #leaseId=:nil, #leaseExpiresAt=:zero, #attempts=:zero REMOVE #leasedAt',ReturnValues:'ALL_NEW'}));
 const after={...q,state:'queued',leaseId:null,leaseExpiresAt:0,attempts:0};delete after.leasedAt;
 assert.deepEqual(result.Attributes,after);assert.deepEqual(await snapshot(),after);log('reset-verified');
 fs.renameSync(j,dest+'/original.jsonl');assert(!fs.existsSync(j));log('original-moved');
 console.log(`${m} queued, attempts zero, journal preserved and retired`);
}
