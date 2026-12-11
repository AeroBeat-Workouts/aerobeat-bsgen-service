import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { unzipSync, zipSync } from 'fflate';
import { longestFlowChain, filterFlowDifficulty } from '../src/pipeline/flow-chain-filter.js';
import { convertGeneratedPackage } from '../src/pipeline/convert.js';
import { validateAuthoredPackage } from '@aerobeat/web-content-authoring';
const { suite, test } = process.argv[1]?.endsWith('/flow-chain-filter.test.js')
  ? { suite() {}, test: (await import('node:test')).test } : await import('../scripts/run-tests.js');
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const raw = (cell, direction, b = 1, c = 0) => ({ b, c, x: cell % 4, y: 2 - Math.floor(cell / 4), d: direction });
suite('same-hand exact-beat Flow chain filter');
for (const [name, notes, expected] of [
  ['0 up + 1 any', [[0,0],[1,8]], [0]],
  ['0 up + 4 up', [[0,0],[4,0]], [1,0]],
  ['0 up + 4 up-left', [[0,0],[4,4]], [1,0]],
  ['0 up, 4 up-left, 5 left, 6 any', [[0,0],[4,4],[5,2],[6,8]], [3,2,1,0]],
  ['0 up-left + 8 down-left', [[0,4],[8,6]], [0]],
]) test(`approved golden: ${name}`, async () => {
  assert.deepEqual(longestFlowChain(notes.map(([cell,direction]) => ({cell,direction}))), expected);
});

test('exact beat/hand isolation, input-order tie and incoming AND outgoing constraints', async () => {
  const notes = [raw(0,0), raw(1,8), raw(1,8,1,1), raw(1,8,1.000000001), raw(4,0,2), raw(0,0,2), raw(8,0,2)];
  const result = filterFlowDifficulty(encode({version:'3.3.0',colorNotes:notes}), 'v3');
  assert.equal(result.droppedNotes, 1);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(result.bytes)).colorNotes, notes.filter((_,i)=>i!==1));
  assert.deepEqual(longestFlowChain([{cell:0,direction:3},{cell:1,direction:3},{cell:5,direction:1}]).slice().sort((a,b)=>a-b), [0,1]);
});

test('full grid and repeated geometry use bounded count states, not factorial order enumeration', async () => {
  assert.deepEqual(longestFlowChain(Array.from({length:12},(_,cell)=>({cell,direction:8}))), Array.from({length:12},(_,i)=>i));
  const duplicateNotes = Array.from({length:40},(_,i)=>({cell:i%2,direction:8}));
  assert.equal(longestFlowChain(duplicateNotes).length,40, 'nonconsecutive cell revisits do not invent another rejection rule');
});

test('v2/v3/indexed-v4 reuse parser geometry and preserve non-note data and original bytes', async () => {
  for (const format of ['v2','v3','v4']) {
    const notes = [raw(0,0),raw(1,8)];
    const document = format === 'v2' ? {_version:'2.0.0',_notes:notes.map(n=>({_time:n.b,_type:n.c,_lineIndex:n.x,_lineLayer:n.y,_cutDirection:n.d})).concat([{_time:1,_type:3}]),_events:[{keep:true}]} : format === 'v4' ? {version:'4.0.0',colorNotes:notes.map((n,i)=>({b:n.b,i})),colorNotesData:notes.map(({b,...n})=>n),arcs:[],chains:[]} : {version:'3.3.0',colorNotes:notes,bombNotes:[{b:1,x:1,y:1}],obstacles:[]};
    const bytes = encode(document), before = Uint8Array.from(bytes);
    const result = filterFlowDifficulty(bytes, format);
    assert.deepEqual(bytes,before);
    assert.equal(result.droppedNotes,1,format);
    const actual = JSON.parse(new TextDecoder().decode(result.bytes));
    if (format === 'v2') { assert.equal(actual._notes.length,2); assert.deepEqual(actual._events,document._events); }
    else { assert.equal(actual.colorNotes.length,1); assert.deepEqual(actual.colorNotesData,document.colorNotesData); assert.deepEqual(actual.bombNotes,document.bombNotes); }
    assert.equal(filterFlowDifficulty(result.bytes,format).droppedNotes,0);
  }
});

test('actual generated archive -> filtered source -> strict native packages and hashes; coverless replay agrees', async () => {
  const fixture = new Uint8Array(await readFile(new URL('./fixtures/bsgen-two-diff.zip',import.meta.url)));
  const entries = unzipSync(fixture);
  const infoPath = Object.keys(entries).find(path=>path.toLowerCase()==='info.dat');
  const info = JSON.parse(new TextDecoder().decode(entries[infoPath]));
  const paths = info._difficultyBeatmapSets.flatMap(set=>set._difficultyBeatmaps.map(d=>d._beatmapFilename));
  for (const path of paths) entries[path] = encode({_version:'2.0.0',_notes:[{_time:1,_type:0,_lineIndex:0,_lineLayer:2,_cutDirection:0},{_time:1,_type:0,_lineIndex:1,_lineLayer:2,_cutDirection:8},{_time:2,_type:1,_lineIndex:2,_lineLayer:1,_cutDirection:8}],_obstacles:[],_events:[]});
  const source = {provider:'beatsaver',mapId:'abc123',sourceVersionHash:'a'.repeat(40)};
  const zip = zipSync(entries), before = Uint8Array.from(zip);
  const result = await convertGeneratedPackage(zip,source);
  assert.deepEqual(zip,before);
  assert.equal(result.packages.length,2);
  assert.deepEqual(result.flowChainFilter.map(row=>row.droppedNotes),[1,1]);
  for (const entry of result.packages) {
    const valid = await validateAuthoredPackage(entry.package);
    assert.equal(valid.valid,true); assert.equal(valid.packageHash,entry.packageHash);
    const flow = entry.package.charts.find(chart=>chart.mode==='flow');
    assert.equal(flow.beats.filter(beat=>beat.type==='note').length,2);
    assert.deepEqual(flow.beats.filter(beat=>beat.type==='note').map(beat=>beat.placement),[0,6]);
    assert.equal(result.flowChainFilter.find(row=>row.difficulty===entry.difficulty).charts.some(chart=>chart.chartId===flow.chartId && chart.droppedNotes===1),true);
  }
  delete entries[info._coverImageFilename];
  entries[info._songFilename] = new TextEncoder().encode('placeholder');
  const replay = await convertGeneratedPackage(zipSync(entries),{...source,chartsOnly:true});
  assert.deepEqual(replay.packages,result.packages);
  assert.deepEqual(replay.flowChainFilter,result.flowChainFilter);
  console.log('native pipeline: 2 difficulties; 1 dropped source note each; all package hashes valid; immutable archive and coverless CPU replay agree');
});
