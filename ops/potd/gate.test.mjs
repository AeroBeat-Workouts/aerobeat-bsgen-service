import test from 'node:test';
import assert from 'node:assert/strict';
import { gate, decodeSelection, selectionAnnotations } from './gate.mjs';

test('only plain Flow and Boxing may omit annotations; malformed values still fail', () => {
  for (const mode of ['Flow','Boxing','Mixed']) for (const lane of ['off','90','360']) for (const knees of [false,true]) {
    const cell = {mode,lane,knees};
    if (mode !== 'Mixed' && lane === 'off' && !knees) assert.equal(selectionAnnotations({},cell),undefined);
    else assert.throws(()=>selectionAnnotations({},cell));
    assert.throws(()=>selectionAnnotations({musicalVariants:null},cell));
  }
});

const playlist = { playlistId:'daily-2026-12-13', date:'2026-12-13', mapIds:['200bd','d652','119ed','7a64'] };
const row = { mapId:'119ed', selectedMusicalProfile:{profile:'selected-v1',mode:'mixed',lane:'360',knees:false} };

test('Silver Screen: ready base with no selected packages cannot clear publication', async () => {
  const results = await gate({playlists:[playlist]}, {
    selections: async mapId => [{mapId}, ...(mapId === '119ed' ? [row,row] : [])],
    readBytes: () => assert.fail('must not read a base or pick ambiguous duplicates')
  });
  assert.equal(results.length,4);
  assert.equal(results[3].mapId,'7a64');
  assert.equal(results[3].ok,false);
  assert.equal(results[3].failures.length,18);
  assert.ok(results[3].failures.every(f=>f.error === 'missing selection'));
  assert.equal(results[2].failures.filter(f=>f.error === 'ambiguous selection').length,1);
});

test('reject a different selection or corrupt bytes before decoding', async () => {
  const cell = {mapId:'119ed',mode:'Mixed',lane:'360',knees:false};
  await assert.rejects(decodeSelection(Buffer.alloc(0),row,{...cell,knees:true}),/wrong selection/);
  await assert.rejects(decodeSelection(Buffer.alloc(0),row,cell),/compressed package hash/);
});

test('missing input cannot be reported as green', async () => {
  await assert.rejects(gate({playlists:[]},{}),/empty schedule/);
  const results = await gate({playlists:[playlist]}, {selections:async()=>{throw Error('unavailable')}});
  assert.ok(results.every(r=>!r.ok && r.failures[0].error === 'unavailable'));
});
