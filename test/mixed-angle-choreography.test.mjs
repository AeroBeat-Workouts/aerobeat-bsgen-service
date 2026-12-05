import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createAeroContentRuntime,validateRuntimePackage} from '@aerobeat/web-content';
import {canonicalJson,inspectAuthoredPackageExport} from '@aerobeat/web-content-authoring';
import {compileLaneTurnGroups,mixedAnglePrototypeConfig,prototypeConfig,buildLaneChangePrototype,nativeCutSpan,timelineTools,ordinary} from '../src/prototype/lane-change-choreography.js';

test('explicit v4 grouping reuses musical anchors, preserves burst and makes actual signed circuits, not microsteps',()=>{
 const cuts=Array.from({length:24},(_,i)=>({id:`section-derived-${i}`,beat:i*20+20,timeMs:(i+1)*8000,requiredBit:i>=7&&i<=9?1<<(i-7):0}));
 const result=compileLaneTurnGroups({cuts,burst:{steps:cuts.slice(7,10)}},mixedAnglePrototypeConfig);
 assert.notEqual(result.cuts.length%12,0);assert.equal(result.cuts.filter(c=>c.circuit===1).reduce((s,c)=>s+c.signedAngle,0),360);assert.equal(result.cuts.filter(c=>c.circuit===2).reduce((s,c)=>s+c.signedAngle,0),-360);assert.equal(result.cuts.at(-1).unwrappedHeading,0);
 for(const a of[-90,-60,-30,30,60,90])assert.ok(result.cuts.some(c=>c.signedAngle===a));
 assert.deepEqual(result.cuts.filter(c=>c.requiredBit).map(c=>[c.beat,c.signedAngle]),cuts.filter(c=>c.requiredBit).map(c=>[c.beat,30]));
 assert.equal(prototypeConfig.bigSignDurationMs,undefined);assert.deepEqual(prototypeConfig.graceMs,{30:0});
});
test('native gate remains180 early/1000 late; prep cadence is2beats and grace is explicit local config',()=>{
 const {map}=timelineTools({anchorMs:0,tempoSegments:[{startBeat:0,bpm:172}],stopSegments:[],timeSignatureSegments:[{startBeat:0,numerator:4,denominator:4}]});const span=nativeCutSpan({start:100,type:'note'},'flow',map);
 assert.equal(span.startMs,map(100)-180);assert.equal(span.endMs,map(100)+1000);assert.equal(mixedAnglePrototypeConfig.pairCadenceBeats,2);assert.deepEqual(mixedAnglePrototypeConfig.graceMs,{30:0,60:1500,90:2500});
});
const output=process.env.LANE_TURNS_V4_OUTPUT;
test('ACTUAL paired-v4 packet: angles/geometry/model-clearance/knees/audio, NOT camera acceptance', {skip:!output},async()=>{
 const s=JSON.parse(await readFile(join(output,'summary.json'),'utf8')),r=JSON.parse(await readFile(join(output,'prototype-report.json'),'utf8')),b=new Uint8Array(await readFile(s.output.path));
 assert.equal(createHash('sha256').update(b).digest('hex'),s.output.sha256);await inspectAuthoredPackageExport(b);
 const n=new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(8,true),m=JSON.parse(new TextDecoder().decode(b.slice(12,12+n))),a=m.musicalVariants,p=a.plans[0];assert.equal(a.schemaVersion,4);assert.equal(a.plannerVersion,'4.0.0');assert.deepEqual(Object.keys(a.policy).sort(),['beatStep','maximumShiftMs','minimumSpacingMs','recoveryMs']);assert.deepEqual(Object.keys(p).sort(),['initialState','transitions','variant']);assert.equal(p.variant,'lane-turns');assert.deepEqual(p.initialState,p.transitions.at(-1).state);
 for(const angle of[-90,-60,-30,30,60,90])assert.ok(s.signedAngles.includes(angle));assert.ok(r.schedule.cuts.some(c=>c.unwrappedHeading===360));assert.equal(r.schedule.cuts.at(-1).unwrappedHeading,0);assert.ok(s.timing.firstCircuitEndMs<=259000*.58);assert.ok(s.timing.lastCircuitEndMs<=259000*.85);
 assert.ok(s.gestureChecks.length);for(const g of s.gestureChecks){assert.ok(Math.abs(g.signedAngle)>=60);assert.ok(g.firstIncomingModelEligibleMs>=g.graceUntilMs);if(g.breath)assert.equal(g.breath.endMs-g.breath.startMs,600);else assert.equal(g.prepNotes,8);}
 const original=JSON.parse(await readFile(join(s.sourceCache.path,'converted.json'),'utf8'));assert.equal(canonicalJson(a.kneePlans),canonicalJson(original.musicalVariants.kneePlans));assert.equal(s.sourceCache.audioSha256,'beb038528522b98dd48b8d8db456c5258093ac7047dec69590ed2010cf8835af');
 if(process.env.LANE_TURNS_V4_GAMEPLAY_SOURCE){const {createAeroGameplaySessionCoordinator}=await import(pathToFileURL(join(process.env.LANE_TURNS_V4_GAMEPLAY_SOURCE,'src/index.js'))),runtime=createAeroContentRuntime({persistenceResolver:{exportPackage:async()=>({bytes:b})}}),results=[];
  try{const validated=await validateRuntimePackage(m.package,{declaredPackageHash:m.packageHash});await runtime.loadPersistenceHandle({schema:'aerobeat/persistence_handle',version:1,storage:'memory',namespace:'prototype.local.laneturns',key:'6b55-v4',packageId:m.package.packageId,packageHash:validated.packageHash});
   assert.deepEqual(JSON.parse(JSON.stringify(runtime.getMusicalVariants())),a);
   for(const variant of runtime.getSnapshot().variants){await runtime.selectVariant(variant.variantId);const snap=runtime.getSnapshot(),game=createAeroGameplaySessionCoordinator({sessionId:'v4-actual-'+variant.mode,countdownStepMs:1});game.configureContent({packageId:snap.packageId,selectedVariant:snap.selectedVariant,resolvedEvents:snap.resolvedEvents});game.configureAuthoredHeadingPlan(runtime.getMusicalVariants().plans[0]);results.push({variantId:variant.variantId,chartId:variant.chartId,rulesetId:variant.rulesetId,status:'pass'});}console.log('ACTUAL_V4_NATIVE_BINDINGS',JSON.stringify(results));assert.equal(results.length,4);
  }finally{runtime.destroy();}
 }
});
test('ACTUAL defaultOFF v3 package and annotations retain exact R2 identities in memory', {skip:!output},async()=>{
 const s=JSON.parse(await readFile(join(output,'summary.json'),'utf8')),original=JSON.parse(await readFile(join(s.sourceCache.path,'converted.json'),'utf8'));delete original.musicalVariants;
 const legacy=JSON.parse(await readFile(join(dirname(s.sourceCache.path),'choreography-prototype-6b55-30-r2/final/converted.json'),'utf8'));
 const actual=await buildLaneChangePrototype(original,{token:'local-choreo30'});assert.equal(canonicalJson(actual.bundle.packages),canonicalJson(legacy.packages));assert.equal(canonicalJson(actual.bundle.musicalVariants),canonicalJson(legacy.musicalVariants));
});
test('1ggl0 ACTUAL03c counterexample and frozen target-index hard gate; replacement remains NOT native camera PASS', {skip:!output},async()=>{
 const s=JSON.parse(await readFile(join(output,'summary.json'),'utf8')),fixed=JSON.parse(await readFile(join(output,'converted.json'),'utf8')),fixedReport=JSON.parse(await readFile(join(output,'prototype-report.json'),'utf8'));
 const oldDir=join(dirname(s.sourceCache.path),'lane-turns-v4-6b55-attempt1'),old=JSON.parse(await readFile(join(oldDir,'converted.json'),'utf8')),oldReport=JSON.parse(await readFile(join(oldDir,'prototype-report.json'),'utf8'));
 assert.equal(canonicalJson(fixed.musicalVariants.plans),canonicalJson(old.musicalVariants.plans),'EXACT14times/angles/cues');assert.equal(canonicalJson(fixed.musicalVariants.kneePlans),canonicalJson(old.musicalVariants.kneePlans));assert.equal(canonicalJson(fixedReport.gestures),canonicalJson(oldReport.gestures),'all preparation and breath records exact');
 const {map}=timelineTools(fixed.packages[0].package.song.timing),reaction=old.packages[0].package.source.spawnTiming.reactionTimeMs;
 let extra=0;for(const row of fixedReport.replacements){const priorRow=oldReport.replacements.find(r=>r.chartId===row.chartId);assert.equal(canonicalJson(row.added),canonicalJson(priorRow.added),'no added/retimed preparation or unrelated notes');const before=old.packages[0].package.charts.find(c=>c.chartId===priorRow.prototypeChartId),after=fixed.packages[0].package.charts.find(c=>c.chartId===row.prototypeChartId),pool=new Map();for(const b of after.beats){const k=canonicalJson(b);pool.set(k,(pool.get(k)??0)+1);}for(const b of before.beats){const k=canonicalJson(b);if((pool.get(k)??0)>0){pool.set(k,pool.get(k)-1);continue;}extra++;assert.ok(ordinary(b));const normal=Math.max(0,map(b.start)-reaction),earliest=Math.max(0,normal-1000);assert.ok(s.unwrappedRoute.some(t=>Math.abs(t.signedAngle)>=60&&map(b.start)>=t.cutTimeMs&&normal>t.cutTimeMs+s.config.graceMs[Math.abs(t.signedAngle)]&&earliest<t.cutTimeMs+s.config.graceMs[Math.abs(t.signedAngle)]),'ONLY incoming ordinary prelude conflicts removed');}assert.ok([...pool.values()].every(n=>n===0),'no replacement/retime outside incoming removals');}assert.ok(extra>0);
 const frozen=process.env.LANE_TURNS_V4_FROZEN_ASSEMBLY_SOURCE;assert.ok(frozen,'frozen actual assembly source required for this regression');const {createSessionTargetIndex}=await import(pathToFileURL(join(frozen,'src/session-render-projection.js')));
 const open=async(dir,bundle)=>{const bytes=new Uint8Array(await readFile(join(dir,'lane-turns-v4-mixed-angle-6b55-hard.aeropkg'))),p=bundle.packages[0].package,validated=await validateRuntimePackage(p),runtime=createAeroContentRuntime({persistenceResolver:{exportPackage:async()=>({bytes})}});await runtime.loadPersistenceHandle({schema:'aerobeat/persistence_handle',version:1,storage:'memory',namespace:'prototype.local.visibility',key:'actual',packageId:p.packageId,packageHash:validated.packageHash});return runtime;};
 const previous=await open(oldDir,old),current=await open(output,fixed),index=events=>createSessionTargetIndex(events,{mapBeatToTimelineMs:map,songDurationMs:259000,bounceLeadBeats:2,normalSpawnLeadMs:reaction,skyMode:'prelude',skyPreludeDurationMs:1000});
 try{const flow=previous.getSnapshot().variants.find(v=>v.mode==='flow');await previous.selectVariant(flow.variantId);const priorIndex=index(previous.getSnapshot().resolvedEvents),entry=priorIndex.orderedEntries.find(e=>e.event.eventId===flow.chartId+':event:118'),cut=123924.41860465116,graceEnd=cut+1500,observed=125250.33333333334;assert.ok(entry);assert.equal(entry.centerTimestampMs,126191.86046511628);assert.ok(entry.normalSpawnMs>graceEnd,'old nominal check PASSED despite native failure');assert.ok(entry.skyPreludeStartMs<observed&&observed<graceEnd,'actual recorded admission occurs during omitted prelude');
  const results=[];for(const variant of current.getSnapshot().variants){await current.selectVariant(variant.variantId);const actualIndex=index(current.getSnapshot().resolvedEvents);for(const t of s.unwrappedRoute.filter(t=>Math.abs(t.signedAngle)>=60)){const end=t.cutTimeMs+s.config.graceMs[Math.abs(t.signedAngle)],incoming=actualIndex.orderedEntries.filter(e=>ordinary(e.event.authoredBeat)&&e.centerTimestampMs>=t.cutTimeMs);assert.ok(incoming.length);const first=Math.min(...incoming.map(e=>e.skyPreludeStartMs??e.normalSpawnMs));assert.ok(first>=end,'existing frozen assembly cannot allocate incoming icon before grace end');results.push({rulesetId:variant.rulesetId,cutTimeMs:t.cutTimeMs,graceEndMs:end,firstModelEligibleMs:first});}}console.log('FROZEN_SOURCE_AVAILABILITY_NOT_NATIVE_VISIBILITY',JSON.stringify({extraIncomingRemoved:extra,oldNormalSpawnMs:entry.normalSpawnMs,oldSkyPreludeStartMs:entry.skyPreludeStartMs,observedEarlyCameraMs:observed,results}));
 }finally{previous.destroy();current.destroy();}
});
