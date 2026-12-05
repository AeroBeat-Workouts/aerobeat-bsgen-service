import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createAeroContentRuntime,validateRuntimePackage} from '@aerobeat/web-content';
import {createHash} from 'node:crypto';
import {inspectAuthoredPackageExport,canonicalJson} from '@aerobeat/web-content-authoring';
import {prototypeConfig,musicLedTurns,timelineTools,noteSpan,bodyDirection,buildLaneChangePrototype,intersects,nativeCutSpan} from '../src/prototype/lane-change-choreography.js';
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
 assert.deepEqual(nativeCutSpan({start:10,type:'note'},'flow',map),{startMs:4820,endMs:6000});
 assert.ok(noteSpan({start:10},map,700,1000).startMs<4500&&nativeCutSpan({start:10,type:'note'},'flow',map).startMs>4500,'visible upcoming note may cross a native-safe cut');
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
test('hqvar ACTUAL R2: dense contacts restored, no warning/repair collateral, unchanged native cut gate', {skip:!actual},async()=>{
 const s=JSON.parse(await readFile(join(actual,'summary.json'),'utf8')),r=JSON.parse(await readFile(join(actual,'prototype-report.json'),'utf8'));
 const original=JSON.parse(await readFile(join(s.sourceCache.path,'converted.json'),'utf8')).packages[0].package;
 const r1=JSON.parse(await readFile(join(dirname(s.sourceCache.path),'choreography-prototype-6b55-30-r1/converted.json'),'utf8')).packages[0].package;
 const converted=JSON.parse(await readFile(join(actual,'converted.json'),'utf8')),pkg=converted.packages[0].package,{map}=timelineTools(pkg.song.timing),cut=124273.25581395348;
 const contacts=(p,t)=>{const a=[...new Set(p.charts.find(c=>c.mode==='flow').beats.filter(b=>b.type==='note').map(b=>map(b.start)))].sort((a,b)=>a-b);const before=a.filter(x=>x<=t).at(-1),after=a.find(x=>x>t);return {before,after,gap:after-before};};
 assert.deepEqual(contacts(pkg,cut),contacts(original,cut),'original349ms contacts around diagnosed old cut restored');assert.ok(contacts(r1,cut).gap>2700,'R1 reproduces actual blanking');
 assert.ok(r.schedule.nativeCutAdjustments.some(a=>a.originalTimeMs===cut&&a.cutTimeMs<cut&&Math.abs(a.shiftMs)<=s.config.maximumCutShiftMs),'move conflicting cut to nearby existing native-safe gap');
 let targeted=0;
 for(const row of r.replacements){const chart=original.charts.find(c=>c.chartId===row.chartId);for(const w of row.windows){if(w.reason==='pre-drop-three-ordinary-notes-per-lane')continue;assert.ok(Number.isInteger(w.targetIndex)&&w.targetIndex>=0,'normal edits select exact note, not its neighbors');const beat=chart.beats[w.targetIndex];if(w.reason==='native-active-cut-conflict'){assert.ok(intersects(nativeCutSpan(beat,chart.mode,map),{startMs:w.turnMs,endMs:w.turnMs}),'native conflict required, not visual/warning overlap');targeted++;}else assert.equal(w.reason,'existing-opposite-motion-repair30');}}
 assert.ok(targeted>0);assert.ok(r.windows.every(w=>w.reason!=='ordinary30-turn-visible-approach'));
 // Public native coordinator, actual selected chart events. This proves the gate,
 // NOT71's assembled SDK normalStart/renderer/Quest path or comfort acceptance.
 if(process.env.CHOREOGRAPHY_GAMEPLAY_SOURCE){
  const {createAeroGameplaySessionCoordinator}=await import(pathToFileURL(join(process.env.CHOREOGRAPHY_GAMEPLAY_SOURCE,'src/index.js')));
  const bytes=new Uint8Array(await readFile(s.output.path)),runtime=createAeroContentRuntime({persistenceResolver:{exportPackage:async()=>({bytes})}});
  try{const validated=await validateRuntimePackage(pkg,{declaredPackageHash:s.output.packageHash});await runtime.loadPersistenceHandle({schema:'aerobeat/persistence_handle',version:1,storage:'memory',namespace:'hqvar.actual.r2',key:'native',packageId:pkg.packageId,packageHash:validated.packageHash});
   const results=[];for(const variant of runtime.getSnapshot().variants){await runtime.selectVariant(variant.variantId);const snap=runtime.getSnapshot(),game=createAeroGameplaySessionCoordinator({sessionId:'hqvar-'+variant.mode,countdownStepMs:1});try{game.configureContent({packageId:snap.packageId,selectedVariant:snap.selectedVariant,resolvedEvents:snap.resolvedEvents});game.configureAuthoredHeadingPlan(converted.musicalVariants.plans[0]);results.push({rulesetId:variant.rulesetId,status:'pass'});}catch(error){results.push({rulesetId:variant.rulesetId,status:'fail',error:String(error)});}}console.log('ACTUAL_NATIVE_BINDINGS',JSON.stringify(results));assert.ok(results.every(r=>r.status==='pass'),JSON.stringify(results));
  }finally{runtime.destroy();}
 }
});
