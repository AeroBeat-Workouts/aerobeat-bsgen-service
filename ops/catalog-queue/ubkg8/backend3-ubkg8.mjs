// Backend3: concatenate this ES module INSTEAD of compare.mjs + strict.mjs.
// Keep bare.mjs raw level lookup and result key. Replace version.split with:
//   const fields=originalDifficultyMetadata(b,d);
// Spread ...fields instead of difficulty, beatMapFormatMajor, beatMapFormat,
// beatMapVersion and noteJumpMovementSpeed in the manifest. Assert d.difficulty
// equals fields.difficulty. Pass fields.difficulty to compare and strict.
// Preserve original byte buffers. Keep corrections distinct from hold.
import verify from 'node:assert/strict';

const canonical = label => label === 'Expert+' ? 'ExpertPlus' : label;
function expectedSpeed(b, level, corrections) {
  verify.equal(canonical(b._difficulty), level);
  if (b._difficulty !== level) corrections.difficulty = [b._difficulty, level];
  const missing = !Object.hasOwn(b, '_noteJumpMovementSpeed');
  const njs = b._noteJumpMovementSpeed;
  if (!missing && njs !== 0) {
    verify(Number.isFinite(njs) && njs > 0, 'invalid raw NJS');
    return njs;
  }
  const speed = level === 'ExpertPlus' ? 16 : level === 'Expert' ? 12 : 10;
  corrections.njs = [missing ? 'missing' : 0, speed];
  return speed;
}

// Info v2, chart v2/v3 only. Do not invent a version string when absent.
function chartFormat(raw) {
  const versions = ['version','_version'].filter(k => Object.hasOwn(raw,k)).map(k => raw[k]);
  if (versions.length) {
    verify(versions.every(v => typeof v === 'string' && /^[23]\.\d+\.\d+$/.test(v) && v[0] === versions[0][0]), 'invalid or conflicting version');
    return {version:versions[0], major:Number(versions[0][0])};
  }
  verify(!Object.hasOwn(raw,'colorNotesData') && !Object.hasOwn(raw,'obstaclesData'), 'unsupported indexed chart');
  const major = Object.hasOwn(raw,'_notes') || Object.hasOwn(raw,'_obstacles') ? 2 : 3;
  verify(major === 2 || Object.hasOwn(raw,'colorNotes') || Object.hasOwn(raw,'obstacles'), 'unknown chart shape');
  return {version:null, major};
}

function connectors(raw, corrections) {
  function keep(key) {
    return (raw[key] ?? []).filter(o => {
      const start = o._headTime ?? o.b, end = o._tailTime ?? o.tb;
      if (!Number.isFinite(start) || !Number.isFinite(end) || end > start) return true;
      const counts = corrections[key] ??= {zero:0,reverse:0};
      counts[end === start ? 'zero' : 'reverse']++;
      return false;
    });
  }
  return {arc:[...keep('_sliders'),...keep('sliders')], legacy:keep('_burstSliders'), burst:keep('burstSliders')};
}
// ubkg8: the game's tempo map (v3 bpmEvents, v2 _events type 100 with _floatValue/_value); _BPMChanges are editor-only.
function gameTempo(raw,infoBpm){
  const ev=[...(raw.bpmEvents??[]).map(e=>[e.b,e.m]),...(raw._events??[]).filter(e=>(e._type??e.type)===100).map(e=>[e._time??e.b,Number.isFinite(e._floatValue)?e._floatValue:e._value])];
  ev.sort((a,b)=>a[0]-b[0]); const seg=[[0,infoBpm]];
  ev.forEach((e,k)=>{ if(ev[k+1]?.[0]===e[0])return; const cur=seg.at(-1)[1]; if(Math.abs(e[1]-cur)<=cur*1e-6)return; if(e[0]===0)seg[0]=[0,e[1]]; else seg.push([e[0],e[1]]); });
  return seg;
}
function tempoCarried(raw,pkg){
  const seg=pkg.song?.timing?.tempoSegments??[]; const infoBpm=pkg.source?.spawnTiming?.bpm;
  return JSON.stringify(gameTempo(raw,infoBpm))===JSON.stringify(seg.map(s=>[s.startBeat,s.bpm]));
}
const pos = (x,y) => (2-y)*4+x;
const hand = c => ['left','right'][c] ?? 'invalid';
const sig = rows => JSON.stringify(rows.map(r => JSON.stringify(r)).sort());
const base = o => [o._headTime??o.b,o._tailTime??o.tb,hand(o._colorType??o.c),pos(o._headLineIndex??o.x,o._headLineLayer??o.y),pos(o._tailLineIndex??o.tx,o._tailLineLayer??o.ty)];
const emitted = o => [o.start,o.end,o.hand,o.startPlacement??o.placement,o.endPlacement??o.tailPlacement];

function compareRows(raw,pkg,level,links,corrections) {
  const flow = pkg.charts.filter(c => c.mode === 'flow');
  verify.equal(flow.length,1); verify.equal(flow[0].difficulty,level);
  const actual=flow[0].beats, checks={}, hold=[];
  function check(type,src,extract) {
    const out=actual.filter(o=>o.type===type).map(extract);
    checks[type]=[src.length,out.length];
    if(sig(src)!==sig(out)) hold.push(type);
  }
  const v2=raw._notes??[];
  check('note',[...v2.filter(o=>o._type!==3).map(o=>[o._time,pos(o._lineIndex,o._lineLayer),hand(o._type),o._cutDirection,0]),...(raw.colorNotes??[]).map(o=>[o.b,pos(o.x,o.y),hand(o.c),o.d,o.a??0])],o=>[o.start,o.placement,o.hand,o.direction??8,o.angleOffset??0]);
  check('bomb',[...v2.filter(o=>o._type===3).map(o=>[o._time,pos(o._lineIndex,o._lineLayer)]),...(raw.bombNotes??[]).map(o=>[o.b,pos(o.x,o.y)])],o=>[o.start,o.placement]);
  check('obstacle',[...(raw._obstacles??[]).map(o=>[o._time,o._time+o._duration,o._lineIndex,o._type===1?2:0,o._width,o._type===1?3:5]),...(raw.obstacles??[]).map(o=>[o.b,o.b+o.d,o.x,o.y,o.w,o.h])],o=>[o.start,o.end,o.sourceGeometry.x,o.sourceGeometry.y,o.sourceGeometry.width,o.sourceGeometry.height]);
  check('arc',links.arc.map(base),emitted);
  check('burst',[...links.legacy,...links.burst].map(base),emitted);
  if(!tempoCarried(raw,pkg))hold.push('tempoReview');
  return {checks,hold,corrections};
}
export function compare(raw,pkg,level) {
  const corrections={};
  return compareRows(raw,pkg,level,connectors(raw,corrections),corrections);
}
export function strict(raw,pkg,level,i,b,m,d) {
  const corrections={}, links=connectors(raw,corrections);
  const result=compareRows(raw,pkg,level,links,corrections), {hold}=result;
  const speed=expectedSpeed(b,level,corrections);
  const format=chartFormat(raw);
  if(format.version===null) corrections.inferredMajor=format.major;
  if(d.beatMapFormat!==`v${format.major}` || d.beatMapVersion!==format.version) hold.push('format');
  const source=pkg.source, timing=source.spawnTiming;
  if(source.sourceInfoHash!==m.infoHash || source.sourceDifficultyHash!==d.contentHash || source.sourceDifficultyPath!==d.path || d.path!==b._beatmapFilename.replaceAll('\\','/').normalize('NFC').toLowerCase() || source.difficulty!==level) hold.push('binding');
  if(timing?.bpm!==i._beatsPerMinute || timing?.noteJumpMovementSpeed!==speed || timing?.noteJumpStartBeatOffset!==b._noteJumpStartBeatOffset || (i._songTimeOffset??0)!==0) hold.push('timing');
  if(i._colorSchemes?.length || (b._beatmapColorSchemeIdx??-1)>=0 || pkg.notePalette!==null || [i,b].some(o=>Object.keys(o._customData??{}).some(k=>/color(?:Left|Right)|saber[AB]Color/i.test(k)))) hold.push('paletteReview');
  if([raw,raw._customData,raw.customData].some(o=>Object.entries(o??{}).some(([k,v])=>/rotationEvents|njsEvents|timeScale/i.test(k) && (Array.isArray(v)?v.length:v!=null)))) hold.push('timingReview');
  const objects=['_notes','colorNotes','bombNotes','_obstacles','obstacles','_sliders','sliders','_burstSliders','burstSliders'].flatMap(k=>raw[k]??[]);
  const customKeys=new Set(objects.flatMap(o=>[...Object.keys(o._customData??{}),...Object.keys(o.customData??{})]).map(k=>k.replace(/^_/,'')));
  if([...customKeys].some(k=>!['color','disableSpawnEffect','disableNoteGravity','disableNoteLook','spawnEffect'].includes(k)))hold.push('customAttributes');
  if(customKeys.has('disableNoteGravity')||customKeys.has('disableNoteLook'))hold.push('customMotion');
  if([raw._customData,raw.customData].some(c=>(c?._customEvents??c?.customEvents??[]).some(e=>!['AnimateComponent','AssignFogTrack'].includes(e._type??e.t))))hold.push('customEvents');
  if((raw._events??[]).some(e=>[14,15].includes(e._type)))hold.push('legacyTiming');
  const beats=pkg.charts.find(c=>c.mode==='flow').beats;
  if(beats.some(o=>!['note','bomb','obstacle','arc','burst'].includes(o.type) || (o.type==='note' && o.requiresDirection!==((o.direction??8)!==8)))) hold.push('attributes');
  const arcs=links.arc.map(o=>{
    const dir=o._headCutDirection??o.d??8;
    return [...base(o),dir,o._tailCutDirection??o.tc??dir,o._headControlPointLengthMultiplier??o.mu??1,o._tailControlPointLengthMultiplier??o.tmu??1,o._sliderMidAnchorMode??o.m??0];
  });
  const actualArcs=beats.filter(o=>o.type==='arc').map(o=>[o.start,o.end,o.hand,o.startPlacement,o.endPlacement,o.startDirection,o.endDirection,o.headCurveMultiplier,o.tailCurveMultiplier,o.midAnchorMode]);
  if(sig(arcs)!==sig(actualArcs))hold.push('arcAttributes');
  const bursts=links.burst.map(o=>[o.b,o.tb,hand(o.c),pos(o.x,o.y),pos(o.tx,o.ty),o.d,o.sc,Object.hasOwn(o,'s'),o.s]);
  const actualBursts=beats.filter(o=>o.type==='burst').map(o=>[o.start,o.end,o.hand,o.placement,o.tailPlacement,o.direction,o.checkpointCount,Object.hasOwn(o,'spacingBias'),o.spacingBias]);
  if(links.legacy.length || sig(bursts)!==sig(actualBursts))hold.push('burstAttributes');
  return result;
}
