import assert from 'node:assert/strict';
import test from 'node:test';
import {checkReports,freezeGpuPair,reconcileGpuPair} from './writer-pair.mjs';

function gpu(mapId) {
  const pin = {mapId,id:`job-${mapId}`,status:'eligible',inputDigest:mapId.repeat(64),
    sourceVersionHash:mapId.repeat(40),intermediateKey:`bs-${mapId}`};
  const row = {spark:'c',manifest:mapId.repeat(64),pin};
  const records = Array.from({length:19},(_,i)=>({chartKey:`chart-${mapId}-${i}`,packageBlobKey:`package-${mapId}-${i}`}));
  Object.assign(records[0],pin,{rawChartsKey:`raw/${pin.intermediateKey}.zip`});
  const covers = ['256.png','128.ktx2','256.ktx2','512.ktx2'].map(s=>({key:`playlist-covers/${mapId}-${pin.sourceVersionHash}.${s}`}));
  const objects = [records[0].rawChartsKey,...records.map(r=>r.packageBlobKey),...covers.map(c=>c.key)].map(key=>({key}));
  return {row,family:{pin,records,covers,objects,baseBlobKey:records[0].packageBlobKey}};
}

function report(rows,count=rows.length) {
  const journals = rows.map(({pin,manifest,spark},i)=>{
    if (i>=count) return null;
    const common = {mapId:pin.mapId,spark};
    return [{...common,status:'started',pin,manifest,start:1,cutoff:100000},
      {...common,status:'switched'},{...common,status:'db-verified',charts:19}];
  });
  return {journals,verified:journals.slice(0,count).map(events=>({...events[2]})),
    exit:count===rows.length?'complete':'STOP',lockHeld:true};
}

test('freeze actual GPU rows independently of producer and mutable spool input',()=>{
  const first = gpu('1');
  const pair = freezeGpuPair([first,gpu('2')],[gpu('3')]);
  first.row.pin.mapId='9';
  assert.equal(pair.a[0].pin.mapId,'1');
  assert.throws(()=>{pair.d[0].pin.id='changed'});
  assert.throws(()=>pair.a.reverse());
  assert.deepEqual(reconcileGpuPair(pair,{a:report(pair.a),d:report(pair.d)}),{a:[],d:[]});
});

for (const [kind,change] of Object.entries({
  map:({pin},other)=>{pin.mapId=other.pin.mapId},
  source:({pin},other)=>{pin.sourceVersionHash=other.pin.sourceVersionHash},
  input:({pin},other)=>{pin.inputDigest=other.pin.inputDigest},
  job:({pin},other)=>{pin.id=other.pin.id},
  chart:({records},other)=>{records[18].chartKey=other.records[0].chartKey},
  raw:(f,g)=>{
    f.pin.intermediateKey=f.records[0].intermediateKey=g.pin.intermediateKey;
    f.records[0].rawChartsKey=f.objects[0].key=g.objects[0].key;
  },
  base:(f,g)=>{f.baseBlobKey=f.records[0].packageBlobKey=f.objects[1].key=g.objects[1].key},
  package:(f,g)=>{f.records[18].packageBlobKey=f.objects[19].key=g.objects[0].key},
  cover:(f,g)=>{f.covers[3].key=f.objects[23].key=g.objects[23].key}
})) test(`reject ${kind} collision with active or deferred owner`,()=>{
  const a=gpu('1'), d=gpu('2');
  change(d.family,a.family);
  const duplicate = /Duplicate /;
  assert.throws(()=>freezeGpuPair([a],[d]),duplicate);
  assert.throws(()=>freezeGpuPair([d],[gpu('3')],[a]),duplicate);
});

test('reject missing or substituted spool keys',()=>{
  const d=gpu('2');
  d.family.objects[23].key='unrelated';
  assert.throws(()=>freezeGpuPair([gpu('1')],[d]));
  d.family.objects.pop();
  assert.throws(()=>freezeGpuPair([gpu('1')],[d]));
});

const pair=freezeGpuPair([gpu('1'),gpu('2'),gpu('3')],[gpu('4')]);
test('mid-batch STOP returns only the confirmed journal-free suffix',()=>{
  const reports={a:report(pair.a,1),d:report(pair.d)};
  assert.deepEqual(reconcileGpuPair(pair,reports),{a:pair.a.slice(1),d:[]});
  reports.a.exit='complete';
  assert.throws(()=>reconcileGpuPair(pair,reports));
});

for (const [name,damage] of Object.entries({
  crash:r=>{r.exit='crash'},
  'lock loss':r=>{r.lockHeld=false},
  'empty journal':r=>{r.journals[2]=[]},
  'missing inventory':r=>{r.journals.pop()},
  'hole before later work':r=>{r.journals[0]=null},
  'started only':r=>{r.journals[1].length=1},
  'switched without readback':r=>{r.journals[1].pop()},
  uncertain:r=>{r.journals[1][2].status='uncertain'},
  unclaimed:r=>{r.journals[1][1].status='unclaimed'},
  'wrong manifest':r=>{r.journals[0][0].manifest='0'.repeat(64)},
  'journal order':r=>{r.journals[0]=r.journals[1]},
  'DB order':r=>{r.verified.reverse()},
  'partial DB':r=>{r.verified[1].charts=18},
  'foreign DB row':r=>{r.verified.push(...report(pair.d).verified)}
})) test(`no suffix on ${name}`,()=>{
  const reports={a:report(pair.a,2),d:report(pair.d)};
  damage(reports.a);
  assert.throws(()=>reconcileGpuPair(pair,reports));
});

test('C and D cannot reuse A reservations or exchange writer reports',()=>{
  const c=gpu('1'), d=gpu('2'), held=gpu('3');
  c.row.spark='a'; // Producer is not the writer.
  const cd=freezeGpuPair([c,gpu('4')],[d],[held],'c');
  assert.throws(()=>freezeGpuPair([c],[d],[held],'b'));
  assert.throws(()=>freezeGpuPair([c],[held],[held],'c'),/Duplicate map/);
  const reports={c:report(cd.c,1),d:report(cd.d)};
  assert.deepEqual(reconcileGpuPair(cd,reports),{c:cd.c.slice(1),d:[]});
  assert.throws(()=>reconcileGpuPair(cd,{...reports,a:reports.c}));
  assert.throws(()=>reconcileGpuPair(cd,{a:reports.c,d:reports.d}));
  reports.c.lockHeld=false;
  assert.throws(()=>reconcileGpuPair(cd,reports),/lock lost/);
  reports.c.lockHeld=true;
  reports.c.exit='crash';
  assert.throws(()=>reconcileGpuPair(cd,reports),/Unclean/);
  c.family.records[1].chartKey=held.family.records[0].chartKey;
  assert.throws(()=>freezeGpuPair([c],[d],[held],'c'),/Duplicate chart/);
  d.family.objects[19].key=d.family.records[18].packageBlobKey=held.family.objects[0].key;
  assert.throws(()=>freezeGpuPair([gpu('5')],[d],[held],'c'),/Duplicate object/);
});

test('CPU deferred rows remain reserved even without a DB report',()=>{
  function cpu(id) {
    const {family}=gpu(id);
    family.pin.chartKey=family.records.shift().chartKey;
    family.objects.splice(0,2);
    return {partition:[{row:{mapId:id,pin:family.pin},family}],results:[{mapId:id,status:'deferred'}],verified:[]};
  }
  const a=cpu('1'),d=cpu('2');
  checkReports(a,d);
  assert.throws(()=>freezeGpuPair([gpu('3')],[gpu('1')],d.partition.concat(a.partition)),/Duplicate map/);
});
