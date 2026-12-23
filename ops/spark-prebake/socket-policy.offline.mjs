// Exercise SDK dispatch through Smithy, intercepting before DNS or socket creation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Agent} from 'node:https';
import {createRequire} from 'node:module';
import {sparkBlobs,sparkS3Config} from './put-transport.mjs';
import {verifyObject} from './cpu-split.mjs';
const vendor=createRequire(new URL('../vendor/src/index.js',import.meta.url));
const {S3Client,GetObjectCommand,PutObjectCommand,HeadObjectCommand}=vendor('@aws-sdk/client-s3');

test('S3 dispatch policy with reset before socket creation',async t=>{
  const seen=[];
  t.mock.method(Agent.prototype,'addRequest',function(req){
    seen.push([req.method,this.keepAlive,this.maxSockets,this.keepAliveMsecs]);
    throw Object.assign(Error('offline reset'),{code:'ECONNRESET'});
  });
  const client=new S3Client({...sparkS3Config(),region:'us-east-1',endpoint:'https://offline.invalid',
    credentials:{accessKeyId:'fixture',secretAccessKey:'fixture'}});
  t.after(()=>client.destroy());
  const input={Bucket:'fixture-bucket',Key:'sample'};
  for (const command of [new PutObjectCommand({...input,Body:Buffer.from('fixture')}),new HeadObjectCommand(input),new GetObjectCommand(input)]) {
    await assert.rejects(client.send(command,{freshRead:!(command instanceof PutObjectCommand)}),{code:'ECONNRESET'});
  }
  const blobs=sparkBlobs(input.Bucket,client,{cpuReadback:true});
  await assert.rejects(verifyObject(blobs,{key:input.Key,mapId:'a'},()=>{}),{code:'OBJECT_UNRESOLVED'});
  console.log('S3 socket choices',seen);
  assert.deepEqual(seen.map(([method,keep])=>[method,keep]),[
    ['PUT',false],['HEAD',false],['GET',false],['GET',true],['GET',false],['GET',false]]);
  assert.equal(seen[3][2],4);
});
