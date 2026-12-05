import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {inspectAuthoredPackageExport,canonicalJson} from '@aerobeat/web-content-authoring';
import {prototypeConfig,musicLedTurns,timelineTools,noteSpan,bodyDirection,buildLaneChangePrototype,intersects} from '../src/prototype/lane-change-choreography.js';
const timing={anchorMs:0,tempoSegments:[{startBeat:0,bpm:120}],stopSegments:[],timeSignatureSegments:[{startBeat:0,numerator:4,denominator:4}]};
const evidence={sections:Array.from({length:26},(_,i)=>({id:`section-${i}`,start:{chartSeconds:i*10},end:{chartSeconds:(i+1)*10}})),drops:[{id:'drop',chartSeconds:101.5,strength:1}]};
test('ordinary30 uses zero special gesture/breath/grace; no unapproved big-turn layout is implemented',()=>{
 assert.equal(prototypeConfig.graceMs[30],0);assert.equal(prototypeConfig.flowGestureRows,undefined);assert.equal(prototypeConfig.boxingBreathMs,undefined);
});
test('music-led full circuits fit phase goals, protected knee and pre-drop hold without hand-timed cut list',()=>{
 const knee={startMs:64800,endMs:68800};const p=musicLedTurns(evidence,timing,259000,[knee],prototypeConfig);
 assert.equal(p.cuts.length,24);assert.ok(p.firstCircuitEndMs>=259000*.4&&p.firstCircuitEndMs<=259000*.58);assert.ok(p.lastCircuitEndMs<=259000*.85);assert.equal(p.burst.steps.length,3);assert.equal(p.burst.holdEndMs-p.burst.dropTimeMs,8000);
 for(const c of p.cuts){assert.ok(!intersects(knee,{startMs:c.timeMs-600,endMs:c.timeMs}));assert.ok(c.timeMs<p.burst.steps[0].timeMs||c.timeMs>=p.burst.holdEndMs||p.burst.steps.some(b=>b.beat===c.beat));}
});
test('impossible protected-body window reports constraint, never deletes obstacle or returns fake success',()=>{
 assert.throws(()=>musicLedTurns(evidence,timing,259000,[{startMs:0,endMs:259000}],prototypeConfig),/constraint/);
});
test('canonical first-visible approach and last body direction are explicit, not hit-time-only grace',()=>{
 const {map}=timelineTools(timing);assert.deepEqual(noteSpan({start:10},map,700,1000),{startMs:4300,endMs:6000});
 assert.equal(bodyDirection({type:'hook_left'}),1);assert.equal(bodyDirection({type:'hook_right'}),-1);for(const direction of [2,4,6])assert.equal(bodyDirection({type:'note',direction}),-1);for(const direction of [3,5,7])assert.equal(bodyDirection({type:'note',direction}),1);
});
test('closed ninety label is not misrepresented as a90-degree prototype or microstep workaround',async()=>{
 await assert.rejects(()=>buildLaneChangePrototype({}, {variant:'ninety'}),/not genuine90-degree/);
});
const actual=process.env.CHOREOGRAPHY_OUTPUT;
test('ACTUAL local30 packet: closed export,24adjacent steps,3ordinary notes/lane,visible approach and drop hold', {skip:!actual},async()=>{
 const s=JSON.parse(await readFile(join(actual,'summary.json'),'utf8')),r=JSON.parse(await readFile(join(actual,'prototype-report.json'),'utf8'));
 const bytes=new Uint8Array(await readFile(s.output.path));assert.equal(createHash('sha256').update(bytes).digest('hex'),s.output.sha256);await inspectAuthoredPackageExport(bytes);
 const n=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(8,true),m=JSON.parse(new TextDecoder().decode(bytes.slice(12,12+n))),p=m.musicalVariants.plans[0];
 assert.equal(p.transitions.length,24);let heading=0;for(const t of p.transitions){assert.equal((t.state.headingDegrees-heading+360)%360,30);heading=t.state.headingDegrees;}assert.equal(heading,0);assert.ok(p.transitions.at(-1).cutTimeMs<=m.musicalVariants.durationMs*.85);
 assert.equal(r.specialGestureBlocks,0);assert.equal(r.forcedBreathMs,0);assert.equal(r.graceMs,0);
 const {map}=timelineTools(m.package.song.timing),reaction=m.package.source.spawnTiming.reactionTimeMs;
 for(const ch of m.package.charts)for(let i=0;i<r.schedule.burst.steps.length;i++){
  const start=r.schedule.burst.steps[i].timeMs,end=i+1<r.schedule.burst.steps.length?r.schedule.burst.steps[i+1].timeMs-s.config.signDurationMs-1:r.schedule.burst.dropTimeMs;
  const notes=ch.beats.filter(b=>map(b.start)>=start&&map(b.start)<=end);
  assert.equal(notes.length,3,`${ch.chartId} lane${i} ordinary note count`);
  for(const b of notes){const span=noteSpan(b,map,reaction,s.config.lateJudgementMs);assert.ok(span.startMs>=start);assert.ok(span.endMs<end);}
 }
 assert.ok(p.transitions.every(t=>t.cutTimeMs<r.schedule.burst.dropTimeMs||t.cutTimeMs>=r.schedule.burst.holdEndMs));
 assert.equal(canonicalJson(m.musicalVariants.kneePlans),r.kneeIdentity);
});
