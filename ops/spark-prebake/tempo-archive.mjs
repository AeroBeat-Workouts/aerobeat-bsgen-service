import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

// Use the original D publication journal, never the replacement's claimed prior.
export async function archivedFamily(root,mapId) {
  assert(/^[0-9a-f]{1,16}$/.test(mapId));
  const journal=await readFile(join(root,'gpu-journal',`${mapId}.jsonl`),'utf8');
  const events=journal.trimEnd().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(events.map(e=>e.status),['started','switched','db-verified']);
  assert(events.every(e=>e.mapId===mapId) && events[2].charts===19);
  const bytes=await readFile(join(root,'archive',`${mapId}.ready`,'manifest'));
  const json=bytes.subarray(65);
  assert.equal(bytes[64],10);
  assert.equal(bytes.toString('ascii',0,64),events[0].manifest);
  assert.equal(createHash('sha256').update(json).digest('hex'),events[0].manifest);
  const family=JSON.parse(json);
  assert.equal(family.pin.mapId,mapId);
  assert.deepEqual(family.pin,events[0].pin);
  assert.deepEqual(family.previous,Array(19).fill(null));
  return family;
}
