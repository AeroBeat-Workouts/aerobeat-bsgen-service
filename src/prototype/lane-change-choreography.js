// Local prototype ONLY: no production route, recipe, cache or default changes.
import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { bakeMusicalKneePlan, bakeAuthoredVariantPlan } from '@aerobeat/web-content-authoring/musical-variant-planner';
import { validateMusicalVariantAnnotations, canonicalJson } from '@aerobeat/web-content-authoring';
import { collectMusicalVariantReservations } from '../pipeline/musical-variants.js';
import { applyPrototypeEdits } from './choreography-package.js';
import { canonicalHookTemplates, createFlowTurnPairs, createBoxingTurnHook } from './turn-gestures.js';

export const prototypeConfig = {
  signDurationMs: 600, turnRecoveryMs: 0, minimumStepMs: 3200, maximumCutShiftMs: 2000,
  beatStep: 0.25, firstCircuitFraction: 0.5, firstCircuitLatestFraction: 0.58,
  lastCircuitFraction: 0.85, sectionPositions: [0, 0.5],
  burstSteps: 3, burstStepBeats: 10, ordinaryNotesPerLane: 3,
  ordinaryCadenceBeats: 1, ordinaryVisiblePaddingMs: 25, dropHoldMs: 8000,
  // This first slice has NO big-turn choreography. samd3 owns its contract/layout.
  graceMs: { 30: 0 },
  lateJudgementMs: 1000,
  kneeDurations: { prepareMs: 2000, holdMs: 600, descentMs: 600, recoveryMs: 800 },
};
// Explicit LOCAL opt-in only; defaults above and the legacy path remain exact.
export const mixedAnglePrototypeConfig = {
  ...prototypeConfig, bigSignDurationMs: 4500, pairCadenceBeats: 2,
  boxingBreathMs: 600, nativeFinishPaddingMs: 100,
  // Frozen native presentation's actual unresolved-target hard gate includes
  // its1000ms sky prelude; normalSpawn C-reaction is NOT first appearance.
  incomingSkyPreludeLeadMs: 1000,
  graceMs: {30:0,60:1500,90:2500}, clockwiseGroups: [1,2,3], counterclockwiseGroups: [3,2,1],
};
const signedStep = (from,to) => ((to-from+540)%360)-180;
const turnLead = (cut,c) => Math.abs(cut.signedAngle??30)>=60?c.bigSignDurationMs:c.signDurationMs;
const turnGrace = (cut,c) => c.graceMs[Math.abs(cut.signedAngle??30)]??0;
export function compileLaneTurnGroups(schedule,c) {
  const cuts=[];let unwrapped=0;
  for(let circuit=0;circuit<2;circuit++){
    const units=schedule.cuts.slice(circuit*12,(circuit+1)*12),palette=circuit?c.counterclockwiseGroups:c.clockwiseGroups,sign=circuit?-1:1;
    let index=0,groupIndex=0;
    while(index<units.length){let size=Math.min(palette[groupIndex++%palette.length],units.length-index);
      if(units[index].requiredBit)size=1;else{const required=units.slice(index,index+size).findIndex(x=>x.requiredBit);if(required>=0)size=required;}
      if(![1,2,3].includes(size))throw new Error('Mixed-angle grouping requires genuine30/60/90 units');
      const unit=units[index+size-1],signedAngle=sign*size*30;unwrapped+=signedAngle;
      cuts.push({...unit,signedAngle,unwrappedHeading:unwrapped,circuit: circuit+1});index+=size;
    }
  }
  return {...schedule,cuts,anchorUnitCount:schedule.cuts.length,firstCircuitEndMs:cuts.filter(t=>t.circuit===1).at(-1).timeMs,lastCircuitEndMs:cuts.at(-1).timeMs};
}
export const ordinary = b => ['note', 'arc', 'burst'].includes(b.type) || /^(straight|hook|uppercut)_(left|right)$/.test(b.type);
export const intersects = (a,b) => a.startMs <= b.endMs && b.startMs <= a.endMs;
export function timelineTools(timing, step = 0.25) {
  const map = createAuthoredBeatToTimelineMs(timing);
  const at = i => { try { return map(i*step); } catch (e) { if (e instanceof RangeError) return Infinity; throw e; } };
  const grid = ms => { let lo=0,hi=1000000; while(lo<hi){const m=Math.floor((lo+hi)/2);if(at(m)<ms)lo=m+1;else hi=m;}return {beat:lo*step,timeMs:at(lo)}; };
  return { map, grid };
}
export function noteSpan(beat,map,reaction,late) { return {startMs:Math.max(0,map(beat.start)-reaction),endMs:map(beat.end??beat.start)+late}; }
// Existing native cut gate (not approach): session-coordinator.js2604–2621
// in71's .mixed-engine-gameplay. Both default collider windows are180ms;
// effectivePlayNoteAfterWindowMs retains a1000ms offscreen note deadline.
export const adjacentNativeTiming = { timingWindowMs: 180, minimumNoteLateMs: 1000 };
export function nativeCutSpan(beat,mode,map) {
  const center=map(beat.start),end=map(beat.end??beat.start);
  if(mode==='flow'&&['arc','burst'].includes(beat.type))return {startMs:center,endMs:end};
  return {startMs:center-adjacentNativeTiming.timingWindowMs,endMs:Math.max(end,center+Math.max(adjacentNativeTiming.timingWindowMs,adjacentNativeTiming.minimumNoteLateMs))};
}
export function bodyDirection(beat) {
  if(beat.type==='hook_left')return 1;if(beat.type==='hook_right')return -1;
  const d=beat.type==='arc'?beat.endDirection:beat.direction;
  return [3,5,7].includes(d)?1:[2,4,6].includes(d)?-1:0;
}

// Select an exact complete circuit from music-derived candidates. No authored
// timestamp list: endpoint phases, section fractions and beat offsets are config.
export function selectCircuit(candidates,start,target,maxEnd,minStep,requiredCount=0) {
  const pool=candidates.filter(c=>c.timeMs>=start+minStep&&c.timeMs<=maxEnd);
  const dp=Array.from({length:13},()=>new Map());
  for(let k=1;k<=12;k++)for(let i=0;i<pool.length;i++) {
    const c=pool[i],mask=c.requiredBit??0,ideal=start+(target-start)*k/12;
    const own=((c.timeMs-ideal)/1000)**2;
    if(k===1)dp[k].set(`${i}:${mask}`,{i,mask,cost:own,path:[c]});
    else for(const prev of dp[k-1].values())if(prev.i<i&&c.timeMs-pool[prev.i].timeMs>=minStep){
      const m=prev.mask|mask,key=`${i}:${m}`,cost=prev.cost+own;
      if(!dp[k].has(key)||dp[k].get(key).cost>cost)dp[k].set(key,{i,mask:m,cost,path:[...prev.path,c]});
    }
  }
  const wanted=(1<<requiredCount)-1;
  const options=[...dp[12].values()].filter(p=>(p.mask&wanted)===wanted);
  options.sort((a,b)=>(a.cost+100*((a.path.at(-1).timeMs-target)/1000)**2)-(b.cost+100*((b.path.at(-1).timeMs-target)/1000)**2));
  if(!options.length)throw new Error(`Prototype constraint: cannot select12 music-led steps from${pool.length} candidates before${maxEnd}ms with${minStep}ms cadence and${requiredCount} mandatory burst steps`);
  return options[0].path;
}

export function musicLedTurns(analysis,timing,durationMs,protectedSpans,config) {
  const {map,grid}=timelineTools(timing,config.beatStep);
  const blocked=t=>protectedSpans.some(r=>intersects(r,{startMs:t-config.signDurationMs,endMs:t+config.turnRecoveryMs}));
  const candidates=[];
  const add=(ms,basis,requiredBit=0)=>{
    let g=grid(ms);for(let i=0;i<4096&&g.timeMs<=ms+config.maximumCutShiftMs;i++,g={beat:g.beat+config.beatStep,timeMs:map(g.beat+config.beatStep)}){
      if(g.timeMs>=config.minimumStepMs&&g.timeMs<=durationMs*config.lastCircuitFraction&&!blocked(g.timeMs)){
        candidates.push({...g,id:`prototype-${basis}`,basis,requiredBit});return g;
      }
    }return null;
  };
  // Strongest cached drop in the first half with a clear complete burst span.
  const drops=[...analysis.drops].filter(d=>d.chartSeconds*1000<durationMs*config.firstCircuitFraction).sort((a,b)=>b.strength-a.strength||a.chartSeconds-b.chartSeconds);
  let burst;
  for(const d of drops){const db=grid(d.chartSeconds*1000).beat;if(db<=config.burstSteps*config.burstStepBeats)continue;
    const steps=Array.from({length:config.burstSteps},(_,i)=>({beat:db-(config.burstSteps-i)*config.burstStepBeats})).map((p,i)=>({...p,timeMs:map(p.beat),id:`prototype-${d.id}-pre-${i}`,basis:`${d.id}:pre-drop-beat-offset`,requiredBit:1<<i}));
    const span={startMs:steps[0].timeMs-config.signDurationMs,endMs:d.chartSeconds*1000};
    if(steps[0].timeMs<config.minimumStepMs||protectedSpans.some(r=>intersects(r,span)))continue;
    burst={dropId:d.id,dropTimeMs:d.chartSeconds*1000,steps,holdEndMs:d.chartSeconds*1000+config.dropHoldMs};break;
  }
  if(!burst)throw new Error('Prototype constraint: no cached drop has a protected-body/knee-clear pre-drop burst span');
  for(const section of analysis.sections){const start=section.start.chartSeconds*1000,end=section.end.chartSeconds*1000;for(const f of config.sectionPositions)add(start+(end-start)*f,`${section.id}-fraction-${f}`);}
  for(const d of analysis.drops)add(d.chartSeconds*1000,d.id);
  const filtered=candidates.filter(c=>c.timeMs<burst.steps[0].timeMs-config.signDurationMs||c.timeMs>=burst.holdEndMs);
  filtered.push(...burst.steps);
  const unique=[...new Map(filtered.sort((a,b)=>a.timeMs-b.timeMs||b.requiredBit-a.requiredBit).map(c=>[c.beat,c])).values()].sort((a,b)=>a.timeMs-b.timeMs);
  const first=selectCircuit(unique,0,durationMs*config.firstCircuitFraction,durationMs*config.firstCircuitLatestFraction,config.minimumStepMs,config.burstSteps);
  const second=selectCircuit(unique,first.at(-1).timeMs,durationMs*config.lastCircuitFraction,durationMs*config.lastCircuitFraction,config.minimumStepMs,0);
  return {cuts:[...first,...second],burst,candidateCount:unique.length,firstCircuitEndMs:first.at(-1).timeMs,lastCircuitEndMs:second.at(-1).timeMs};
}

// Prefer a nearby ALREADY-empty native interval to deleting phrase onsets.
// Bounded by the existing musical cut tolerance; mandatory burst steps stay exact.
function alignNativeCuts(schedule,charts,timing,durationMs,protectedSpans,c) {
  const {map,grid}=timelineTools(timing,c.beatStep),spans=charts.flatMap(ch=>ch.beats.filter(ordinary).map(b=>nativeCutSpan(b,ch.mode,map)));
  const cuts=[],adjustments=[];
  for(let i=0;i<schedule.cuts.length;i++){
    const cut=schedule.cuts[i],mixed=cut.signedAngle!==undefined,previous=cuts.at(-1),next=schedule.cuts[i+1];
    const before=mixed?Math.max(c.minimumStepMs,(previous?turnGrace(previous,c):0)+turnLead(cut,c)+1):c.minimumStepMs;
    const after=mixed?Math.max(c.minimumStepMs,turnGrace(cut,c)+(next?turnLead(next,c):0)+1):c.minimumStepMs;
    const lower=Math.max(c.minimumStepMs,cut.timeMs-c.maximumCutShiftMs,(previous?.timeMs??0)+before),upper=Math.min(durationMs*c.lastCircuitFraction,cut.timeMs+c.maximumCutShiftMs,(next?.timeMs??Infinity)-after);
    const candidates=[],protectedSafe=[];
    if(!cut.requiredBit)for(let g=grid(lower);g.timeMs<=upper;g={beat:g.beat+c.beatStep,timeMs:map(g.beat+c.beatStep)}){
      if(g.timeMs>=schedule.burst.steps[0].timeMs-c.signDurationMs&&g.timeMs<schedule.burst.holdEndMs)continue;
      if(protectedSpans.some(r=>intersects(r,{startMs:g.timeMs-(mixed?turnLead(cut,c):c.signDurationMs),endMs:g.timeMs+(mixed?turnGrace(cut,c):c.turnRecoveryMs)})))continue;
      protectedSafe.push(g);if(spans.some(r=>g.timeMs>=r.startMs&&g.timeMs<=r.endMs))continue;
      candidates.push(g);
    }
    candidates.sort((a,b)=>Math.abs(a.timeMs-cut.timeMs)-Math.abs(b.timeMs-cut.timeMs)||a.timeMs-b.timeMs);
    protectedSafe.sort((a,b)=>Math.abs(a.timeMs-cut.timeMs)-Math.abs(b.timeMs-cut.timeMs)||a.timeMs-b.timeMs);
    const chosen=candidates[0]??(mixed&&!cut.requiredBit?protectedSafe[0]:cut);
    if(!chosen)throw new Error(`Mixed-angle preparation/grace cannot fit protected timeline near${cut.timeMs}ms`);
    cuts.push({...cut,...chosen});
    if(chosen.timeMs!==cut.timeMs)adjustments.push({id:cut.id,originalTimeMs:cut.timeMs,cutTimeMs:chosen.timeMs,shiftMs:chosen.timeMs-cut.timeMs,reason:candidates.length?'nearby-existing-native-gap-no-contact-retime':'protected-big-preparation-fit-native-conflicts-replaced'});
  }
  return {...schedule,cuts,nativeCutAdjustments:adjustments,firstCircuitEndMs:(cuts.findLast(t=>t.circuit===1)??cuts[11]).timeMs,lastCircuitEndMs:cuts.at(-1).timeMs};
}

export async function buildLaneChangePrototype(bundle,{config,variant='full-circle',token='lane30'}={}) {
  const v4=variant==='lane-turns';
  if(!v4&&variant!=='full-circle')throw new Error('Existing closed frozen ninety format is30-degree bounces, not genuine90-degree jumps; samd3 contract decision required. No microstep90 or special choreography on30 is exported.');
  const c=structuredClone(config??(v4?mixedAnglePrototypeConfig:prototypeConfig)),original=bundle.packages[0].package;
  const selection={version:'2.0.0',variants:[v4?'full-circle':variant],policy:{cueLeadMs:c.signDurationMs,recoveryMs:c.turnRecoveryMs,maximumShiftMs:c.maximumCutShiftMs,minimumSpacingMs:c.minimumStepMs,beatStep:c.beatStep},lateJudgementMs:c.lateJudgementMs,activityIntervalsMs:[],knees:{profiles:[['left'],['left','right'],['right']],durations:c.kneeDurations}};
  const base=collectMusicalVariantReservations(bundle,selection),{map,grid}=timelineTools(base.timing,c.beatStep),reaction=original.source.spawnTiming.reactionTimeMs;
  const kneePlans=selection.knees.profiles.map(hands=>bakeMusicalKneePlan({analysis:bundle.audioManifest.musicalAnalysis,durationMs:base.durationMs,hands,durations:c.kneeDurations,handActivityIntervalsMs:base.handActivityIntervalsMs}));
  const bodies=original.charts.flatMap(chart=>chart.beats.filter(b=>!ordinary(b)).map(b=>({...noteSpan(b,map,reaction,c.lateJudgementMs),chartId:chart.chartId,type:b.type})));
  const protectedSpans=[...bodies,...kneePlans.flatMap(p=>p.reservations)];
  const anchors=musicLedTurns(bundle.audioManifest.musicalAnalysis,base.timing,base.durationMs,protectedSpans,c);
  const schedule=alignNativeCuts(v4?compileLaneTurnGroups(anchors,c):anchors,original.charts,base.timing,base.durationMs,protectedSpans,c);
  const plan=v4?{variant:'lane-turns',initialState:{clockPosition:12,headingDegrees:0},transitions:schedule.cuts.map(t=>{const heading=((t.unwrappedHeading%360)+360)%360;return {id:`lane-turns:authored:${t.id}`,sourceCandidateId:t.id,sourceCandidateKind:'authored',cueTimeMs:t.timeMs-turnLead(t,c),cutTimeMs:t.timeMs,authoredBeat:t.beat,state:{clockPosition:heading/30||12,headingDegrees:heading}};})}:bakeAuthoredVariantPlan({actions:schedule.cuts.map(t=>({id:t.id,authoredBeat:t.beat})),timing:base.timing,durationMs:base.durationMs,occupiedIntervalsMs:protectedSpans.map(({startMs,endMs})=>({startMs,endMs})),policy:selection.policy,variant});
  if(!v4&&plan.transitions.length!==24)throw new Error(`Prototype constraint: existing public baker retained${plan.transitions.length}/24 cuts; no partial success claimed`);
  const windows=[],additions=[],gestures=[];
  const hooks=v4?await canonicalHookTemplates(original):null;
  for(const chart of original.charts){
    if(v4)for(const cut of schedule.cuts.filter(t=>Math.abs(t.signedAngle)>=60)){
      const cue=cut.timeMs-turnLead(cut,c),graceEnd=cut.timeMs+turnGrace(cut,c),direction=cut.signedAngle>0?'right':'left';
      const reserved={startMs:cue,endMs:graceEnd};if(protectedSpans.some(r=>intersects(r,reserved)))throw new Error('Big-turn preparation/grace overlaps full protected knee/body interval');
      windows.push({chartId:chart.chartId,...reserved,reason:'big-turn-preparation-and-visible-grace'});
      // Additional incoming-only eligibility conflicts; do NOT extend the whole
      // warning window or touch preparation/previous contacts/innocent neighbors.
      for(const [targetIndex,beat] of chart.beats.entries())if(ordinary(beat)&&map(beat.start)>=cut.timeMs){
        const normal=noteSpan(beat,map,reaction,c.lateJudgementMs).startMs;
        const earliest=Math.max(0,normal-c.incomingSkyPreludeLeadMs);
        if(normal>graceEnd&&earliest<graceEnd)windows.push({chartId:chart.chartId,startMs:normal,endMs:normal,targetIndex,turnMs:cut.timeMs,reason:'incoming-sky-prelude-grace-clearance'});
      }
      const deadline=cut.timeMs-adjacentNativeTiming.minimumNoteLateMs-c.nativeFinishPaddingMs;
      let last=grid(deadline);if(last.timeMs>deadline)last={beat:last.beat-c.beatStep,timeMs:map(last.beat-c.beatStep)};
      let notes,breath=null;
      if(chart.mode==='flow')notes=createFlowTurnPairs({direction,beats:Array.from({length:4},(_,i)=>last.beat-(3-i)*c.pairCadenceBeats)});
      else{const beat=createBoxingTurnHook(hooks,{direction,beat:last.beat,eventId:`prototype-${token}-${cut.id}-${chart.chartId}`,sourceEventIds:[`prototype-preparation:${cut.id}`]});notes=[beat];const visible=noteSpan(beat,map,reaction,c.lateJudgementMs).startMs;breath={startMs:visible-c.boxingBreathMs,endMs:visible};if(breath.startMs<cue)throw new Error('Boxing breath cannot fit positive warning');}
      for(const beat of notes){const span=noteSpan(beat,map,reaction,c.lateJudgementMs),native=nativeCutSpan(beat,chart.mode,map);if(span.startMs<cue||native.endMs>=cut.timeMs||protectedSpans.some(r=>intersects(r,span)))throw new Error('Big-turn warning does not fit complete native preparation');additions.push({chartId:chart.chartId,beat,reason:'canonical-big-turn-preparation'});}
      gestures.push({chartId:chart.chartId,cutTimeMs:cut.timeMs,signedAngle:cut.signedAngle,direction,warningStartMs:cue,graceUntilMs:graceEnd,breath,notes});
    }
    // Upcoming visible notes may overlap30 warnings. Remove ONLY point/active
    // events whose existing SDK native judging span actually contains the CUT.
    for(const [targetIndex,beat] of chart.beats.entries())if(ordinary(beat))for(const t of plan.transitions){const span=nativeCutSpan(beat,chart.mode,map);if(span.startMs<=t.cutTimeMs&&span.endMs>=t.cutTimeMs)windows.push({chartId:chart.chartId,startMs:t.cutTimeMs,endMs:t.cutTimeMs,targetIndex,turnMs:t.cutTimeMs,reason:'native-active-cut-conflict'});}
    for(let lane=0;lane<schedule.burst.steps.length;lane++){
      const step=schedule.burst.steps[lane],endMs=lane+1<schedule.burst.steps.length?schedule.burst.steps[lane+1].timeMs-c.signDurationMs-1:schedule.burst.dropTimeMs;
      windows.push({chartId:chart.chartId,startMs:step.timeMs,endMs,reason:'pre-drop-three-ordinary-notes-per-lane'});
      const firstBeat=grid(step.timeMs+reaction+c.ordinaryVisiblePaddingMs).beat;
      for(let n=0;n<c.ordinaryNotesPerLane;n++){
        const hand=n%2?'right':'left',template=chart.beats.find(b=>chart.mode==='flow'?b.type==='note'&&b.hand===hand:b.type===`uppercut_${hand}`);
        if(!template)throw new Error(`Prototype constraint: no canonical ordinary ${hand} template in${chart.chartId}`);
        const beat=structuredClone(template);beat.start=firstBeat+n*c.ordinaryCadenceBeats;
        if(chart.mode==='flow'){beat.hand=hand;beat.placement=hand==='left'?5:6;beat.direction=1;beat.requiresDirection=true;beat.angleOffset=0;}
        else{beat.eventId=`prototype-${token}-${lane}-${n}-${chart.chartId}`;beat.sourceEventIds=[`prototype-rhythm:${schedule.burst.dropId}:${lane}:${n}`];}
        const span=noteSpan(beat,map,reaction,c.lateJudgementMs);
        if(span.startMs<step.timeMs||span.endMs>=endMs||protectedSpans.some(r=>intersects(r,span)))throw new Error(`Prototype constraint: three ordinary notes cannot fit lane${lane} before next warning/protected phase`);
        additions.push({chartId:chart.chartId,beat,reason:'prototype-ordinary-rhythm-not-a-special-gesture'});
      }
    }
  }
  // Repair the LAST opposite existing body motion. For30 this is replacement
  // of existing notes only, never an added special gesture, pause or hook block.
  const repairs=[];
  for(const chart of original.charts)for(const t of plan.transitions){
    const chartWindows=windows.filter(w=>w.chartId===chart.chartId);
    const surviving=chart.beats.filter((b,index)=>ordinary(b)&&map(b.end??b.start)<t.cutTimeMs&&!chartWindows.some(w=>(w.targetIndex===undefined||w.targetIndex===index)&&intersects(w,noteSpan(b,map,reaction,c.lateJudgementMs))));
    surviving.push(...additions.filter(a=>a.chartId===chart.chartId&&map(a.beat.end??a.beat.start)<t.cutTimeMs).map(a=>a.beat));
    const last=surviving.filter(b=>bodyDirection(b)!==0).sort((a,b)=>(b.end??b.start)-(a.end??a.start))[0];
    const direction=v4?Math.sign(schedule.cuts.find(cut=>cut.timeMs===t.cutTimeMs).signedAngle):1;
    if(!last||bodyDirection(last)*direction>0)continue;
    const span=noteSpan(last,map,reaction,c.lateJudgementMs);
    if(protectedSpans.some(r=>intersects(r,span)))throw new Error('Prototype constraint: opposite-motion repair overlaps required body/knee span');
    let fixed=structuredClone(last);const arrow=direction>0?3:2;
    if(chart.mode==='flow'){if(fixed.type==='arc'){fixed.startDirection=arrow;fixed.endDirection=arrow;}else{fixed.direction=arrow;fixed.requiresDirection=true;}}
    else if(v4&&chart.beats.includes(last))fixed=createBoxingTurnHook(hooks,{direction:direction>0?'right':'left',beat:last.start,eventId:`prototype-repair-${last.eventId}`,sourceEventIds:last.sourceEventIds});
    else throw new Error('Prototype constraint: canonical opposite Boxing hook template required for repair (not fabricated)');
    windows.push({chartId:chart.chartId,...span,targetIndex:chart.beats.indexOf(last),reason:'existing-opposite-motion-repair30'});additions.push({chartId:chart.chartId,beat:fixed,reason:'existing-opposite-motion-repair30'});repairs.push({chartId:chart.chartId,turnMs:t.cutTimeMs,original:last,replacement:fixed,window:span});
  }
  const edited=await applyPrototypeEdits(original,{token,windows,additions});
  if(edited.replacements.some(r=>r.constraints.length))throw new Error('Prototype constraint: replacement window touches a protected nonordinary body event');
  const {cueLeadMs,...variablePolicy}=selection.policy;
  const annotation={schema:'aerobeat.musical-variants',schemaVersion:v4?4:3,plannerVersion:v4?'4.0.0':'3.0.0',durationMs:base.durationMs,policy:v4?variablePolicy:selection.policy,lateJudgementMs:c.lateJudgementMs,activityIntervalsMs:bodies.map(({startMs,endMs})=>({startMs,endMs})),chartBindings:[{packageId:edited.package.packageId,packageHash:edited.packageHash,chartIds:edited.package.charts.map(ch=>ch.chartId).sort()}],plans:[plan],kneePlans,stanceActions:[]};
  validateMusicalVariantAnnotations(annotation);
  const output={...structuredClone(bundle),packages:[{...bundle.packages[0],package:edited.package,packageId:edited.package.packageId,packageHash:edited.packageHash}],musicalVariants:annotation};
  const expectedKnees=canonicalJson(kneePlans);
  return {bundle:output,report:{variant,config:c,schedule,kneePlans,protectedBodySpans:bodies,windows,repairs,replacements:edited.replacements,...(v4?{schemaVersion:4,gestures,bigTurnBoxingBreathMs:c.boxingBreathMs,bigTurnGraceMs:c.graceMs}:{}),specialGestureBlocks:gestures.length,forcedBreathMs:0,graceMs:0,firstCircuitEndMs:schedule.firstCircuitEndMs,lastCircuitEndMs:schedule.lastCircuitEndMs,finalForwardHoldMs:base.durationMs-schedule.lastCircuitEndMs,kneeIdentity:expectedKnees,originalPackageHash:bundle.packages[0].packageHash,prototypePackageHash:edited.packageHash}};
}
