import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createAeroContentRuntime,validateRuntimePackage} from '@aerobeat/web-content';
import {canonicalJson,inspectAuthoredPackageExport} from '@aerobeat/web-content-authoring';
import {compileLaneTurnGroups,mixedAnglePrototypeConfig,prototypeConfig,buildLaneChangePrototype,nativeCutSpan,timelineTools} from '../src/prototype/lane-change-choreography.js';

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
test('ACTUAL paired-v4 packet exercises all angles, native geometry, visible grace and original knees/audio', {skip:!output},async()=>{
 const s=JSON.parse(await readFile(join(output,'summary.json'),'utf8')),r=JSON.parse(await readFile(join(output,'prototype-report.json'),'utf8')),b=new Uint8Array(await readFile(s.output.path));
 assert.equal(createHash('sha256').update(b).digest('hex'),s.output.sha256);await inspectAuthoredPackageExport(b);
 const n=new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(8,true),m=JSON.parse(new TextDecoder().decode(b.slice(12,12+n))),a=m.musicalVariants,p=a.plans[0];assert.equal(a.schemaVersion,4);assert.equal(a.plannerVersion,'4.0.0');assert.deepEqual(Object.keys(a.policy).sort(),['beatStep','maximumShiftMs','minimumSpacingMs','recoveryMs']);assert.deepEqual(Object.keys(p).sort(),['initialState','transitions','variant']);assert.equal(p.variant,'lane-turns');assert.deepEqual(p.initialState,p.transitions.at(-1).state);
 for(const angle of[-90,-60,-30,30,60,90])assert.ok(s.signedAngles.includes(angle));assert.ok(r.schedule.cuts.some(c=>c.unwrappedHeading===360));assert.equal(r.schedule.cuts.at(-1).unwrappedHeading,0);assert.ok(s.timing.firstCircuitEndMs<=259000*.58);assert.ok(s.timing.lastCircuitEndMs<=259000*.85);
 assert.ok(s.gestureChecks.length);for(const g of s.gestureChecks){assert.ok(Math.abs(g.signedAngle)>=60);assert.ok(g.firstIncomingVisibleMs>=g.graceUntilMs);if(g.breath)assert.equal(g.breath.endMs-g.breath.startMs,600);else assert.equal(g.prepNotes,8);}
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
