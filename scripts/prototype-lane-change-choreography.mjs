// Explicit LOCAL prototype runner; no analyzer, model, cache writer or API route.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {inspectAuthoredPackageExport,exportConvertedPackages,canonicalJson,validateAuthoredPackage} from '@aerobeat/web-content-authoring';
import {createAeroContentRuntime,validateRuntimePackage} from '@aerobeat/web-content';
import {buildLaneChangePrototype,prototypeConfig,noteSpan,timelineTools,ordinary,intersects,bodyDirection,nativeCutSpan,adjacentNativeTiming} from '../src/prototype/lane-change-choreography.js';
const root=resolve(process.argv[2]??'.tmp/lane-change-choreography-6b55'),cache=resolve(process.argv[3]??'/home/derrick/.dsh/projects/aerobeat/aerobeat-bsgen-service/.tmp/typed-knee-priority-6b55-Hard');
await mkdir(root,{recursive:false});
const hash=b=>createHash('sha256').update(b).digest('hex'),save=(n,v)=>writeFile(join(root,n),JSON.stringify(v,null,2));
const handoff=JSON.parse(await readFile(join(cache,'local-typed-handoff.json'),'utf8'));
const cacheBytes=await readFile(join(cache,'converted.json'));assert.equal(hash(cacheBytes),handoff.files['converted.json'].sha256);
const cached=JSON.parse(cacheBytes),original=structuredClone(cached.packages[0].package);delete cached.musicalVariants;
assert.equal(original.source.sourceId,'6b55');
const input=new Uint8Array(await readFile(handoff.input.inputPath));assert.equal(hash(input),handoff.input.inputBinarySha256);const inspected=await inspectAuthoredPackageExport(input);
const size=new DataView(input.buffer,input.byteOffset,input.byteLength).getUint32(8,true),meta=JSON.parse(new TextDecoder().decode(input.slice(12,12+size)));
assert.deepEqual(meta.package,original);const asset=inspected.assets.find(a=>a.path===original.song.audio.filePath);assert.ok(asset);const song=input.slice(12+size+asset.offset,12+size+asset.offset+asset.byteLength);assert.equal(hash(song),handoff.input.originalAudioSha256);
const config=process.argv[4]?JSON.parse(await readFile(resolve(process.argv[4]),'utf8')):prototypeConfig;
const result=await buildLaneChangePrototype(cached,{config,variant:'full-circle',token:'local-choreo30'});
const exported=await exportConvertedPackages({bundle:result.bundle,song});assert.equal(exported.length,1);const binary=exported[0].bytes;
const strict=await inspectAuthoredPackageExport(binary),n=new DataView(binary.buffer,binary.byteOffset,binary.byteLength).getUint32(8,true),final=JSON.parse(new TextDecoder().decode(binary.slice(12,12+n)));
const checked=await validateAuthoredPackage(final.package);assert.equal(checked.valid,true);assert.equal(checked.packageHash,final.packageHash);
const runtime=createAeroContentRuntime({persistenceResolver:{exportPackage:async()=>({bytes:binary})}});
try{const validated=await validateRuntimePackage(final.package,{declaredPackageHash:final.packageHash});await runtime.loadPersistenceHandle({schema:'aerobeat/persistence_handle',version:1,storage:'memory',namespace:'prototype.local.choreography',key:'6b55-30',packageId:final.package.packageId,packageHash:validated.packageHash});assert.equal(runtime.getSnapshot().state,'ready');assert.deepEqual(runtime.readAsset(original.song.audio.filePath),song);assert.deepEqual(JSON.parse(JSON.stringify(runtime.getMusicalVariants())),final.musicalVariants);await runtime.reload();assert.equal(runtime.getSnapshot().state,'ready');assert.deepEqual(runtime.readAsset(original.song.audio.filePath),song);}finally{runtime.destroy();}
const annotation=final.musicalVariants,{map}=timelineTools(original.song.timing,config.beatStep),reaction=original.source.spawnTiming.reactionTimeMs;
assert.equal(annotation.plans[0].transitions.length,24);assert.deepEqual(annotation.plans[0].transitions.at(-1).state,{clockPosition:12,headingDegrees:0});
assert.equal(canonicalJson(annotation.kneePlans),canonicalJson(JSON.parse(cacheBytes).musicalVariants.kneePlans),'all original knee profiles/phases/contacts exact');
let untouched=0,protectedCount=0;
for(const row of result.report.replacements){const before=original.charts.find(c=>c.chartId===row.chartId),after=final.package.charts.find(c=>c.chartId===row.prototypeChartId),wins=row.windows;
 const multiset=new Map();for(const b of after.beats){const key=canonicalJson(b);multiset.set(key,(multiset.get(key)??0)+1);}
 for(const [index,b] of before.beats.entries())if(!ordinary(b)||!wins.some(w=>(w.targetIndex===undefined||w.targetIndex===index)&&intersects(w,noteSpan(b,map,reaction,config.lateJudgementMs)))){const key=canonicalJson(b);assert.ok((multiset.get(key)??0)>0,'outside-window/protected note exact');multiset.set(key,multiset.get(key)-1);untouched++;if(!ordinary(b))protectedCount++;}
 for(const k of annotation.kneePlans)for(const r of k.reservations)for(const b of after.beats)assert.ok(!intersects(r,noteSpan(b,map,reaction,config.lateJudgementMs)),'full knee window clear');
 for(const t of annotation.plans[0].transitions){for(const b of after.beats.filter(ordinary)){const span=nativeCutSpan(b,after.mode,map);assert.ok(t.cutTimeMs<span.startMs||t.cutTimeMs>span.endMs,'native selected-event span must remain cut-safe');}const last=after.beats.filter(b=>bodyDirection(b)!==0&&map(b.end??b.start)<t.cutTimeMs).sort((a,b)=>(b.end??b.start)-(a.end??a.start))[0];assert.ok(!last||bodyDirection(last)>0,'no opposite last full-body motion');}
}
// Measure actual contacts, not nominal zero-grace metadata. Burst thinning is
// intentional and separate. Native judging clearance may require a measurable
// minimum gap; report it honestly instead of claiming original dense cadence.
const contactCadence=[];
const around=(chart,cut)=>{const times=[...new Set(chart.beats.filter(b=>b.type==='note').map(b=>map(b.start)))].sort((a,b)=>a-b);const before=times.filter(t=>t<=cut).at(-1)??null,after=times.find(t=>t>cut)??null;return {before,after,gapMs:before===null||after===null?null:after-before};};
for(const row of result.report.replacements){const before=original.charts.find(c=>c.chartId===row.chartId);if(before.mode!=='flow')continue;const after=final.package.charts.find(c=>c.chartId===row.prototypeChartId);
 for(const t of annotation.plans[0].transitions){if(t.cutTimeMs>=result.report.schedule.burst.steps[0].timeMs&&t.cutTimeMs<result.report.schedule.burst.holdEndMs)continue;const baseline=around(before,t.cutTimeMs),actual=around(after,t.cutTimeMs);const nativeConflicts=before.beats.filter(b=>ordinary(b)&&intersects(nativeCutSpan(b,before.mode,map),{startMs:t.cutTimeMs,endMs:t.cutTimeMs})).length;contactCadence.push({cutTimeMs:t.cutTimeMs,original:baseline,actual,nativeConflictingOriginalNotes:nativeConflicts});}}
const outputPath=join(root,'lane-change-choreography-30-6b55-hard.aeropkg');await writeFile(outputPath,binary);
await save('configuration.json',config);await save('prototype-report.json',result.report);await save('musical-variants.json',annotation);await save('converted.json',result.bundle);
const safe={status:'ACTUAL LOCAL R2 NATIVE-SAFE PROTOTYPE; DENSE CADENCE LIMITED BY EXISTING NATIVE GATE',contactCadence,nativeCutTiming:adjacentNativeTiming,nativeMinimumContactGapMs:adjacentNativeTiming.timingWindowMs+adjacentNativeTiming.minimumNoteLateMs,sourceCache:{path:cache,convertedSha256:hash(cacheBytes),pins:handoff.pins,audioSha256:hash(song)},config,output:{path:outputPath,sha256:hash(binary),bytes:binary.length,packageHash:final.packageHash,strictInspect:'PASS',closedLoadReload:'PASS'},counts:{originalEvents:original.charts.reduce((s,c)=>s+c.beats.length,0),prototypeEvents:final.package.charts.reduce((s,c)=>s+c.beats.length,0),removed:result.report.replacements.reduce((s,r)=>s+r.removed.length,0),added:result.report.replacements.reduce((s,r)=>s+r.added.length,0),untouchedExact:untouched,protectedExact:protectedCount,turns:24,circuits:2,specialGestureBlocks:0,forcedBreathMs:0,graceMs:0},timing:{firstCircuitEndMs:result.report.firstCircuitEndMs,lastCircuitEndMs:result.report.lastCircuitEndMs,finalForwardHoldMs:result.report.finalForwardHoldMs,burst:result.report.schedule.burst},checks:{outsideWindowsExact:true,audioExact:true,kneeProfilesExact:true,allFullKneeWindowsClear:true,noBlanketVisualWarningClearing:true,allNativeCutSpansClear:true,lastBodyMotionNotOpposite:true,end12:true},limitation90:'Frozen7bf ninety states are adjacent30-degree bounces; a real90-degree jump fails its closed validator. No false90/microsteps or special gestures/grace on30 were exported.',scope:'LOCAL prototype only; no new analysis/model/cache/schema/default/API/dependency/consumer/public changes; not physical/installed acceptance'};
await save('summary.json',safe);console.log(JSON.stringify(safe,null,2));
