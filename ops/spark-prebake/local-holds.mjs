// Offline only: already converted local chart bundles, no provider or publisher.
import assert from 'node:assert/strict';
import {constants, lstatSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {trimPastAudio} from '../../src/domain/chart-sanity.js';
import {stageBatchRows} from './stage-batch.mjs';

const create = {flag:'wx', mode:0o600, flush:true};
const held = ({mapId,id}) => ({status:'held',mapId,id,reason:'notes_past_audio'});
const staged = ({mapId,id}) => ({status:'staged',mapId,id});
function validate(rows) {
  const seen = new Set();
  for (const {mapId,id} of rows) {
    assert(typeof mapId === 'string' && /^[a-f0-9]{1,16}$/.test(mapId));
    assert(typeof id === 'string' && id.length && !seen.has(mapId));
    seen.add(mapId);
  }
}

export async function stageLocal(rows,root,closed) {
  validate(rows);
  const journal = join(root,'rows.jsonl');
  const marker = join(root,'first-ok');
  if (lstatSync(marker,{throwIfNoEntry:false})) {
    throw Object.assign(new Error('stale first-ok'),{code:'EEXIST'});
  }
  writeFileSync(journal,'',create); // refuse replay before touching any bundle
  let ready = false;
  await stageBatchRows(rows,closed,row=>{
    const output = join(root,`${row.mapId}.ready`);
    assert.equal(lstatSync(output,{throwIfNoEntry:false}),undefined);
    const result = trimPastAudio(structuredClone(row.bundle));
    if (result.timingOnly) return held(row);
    assert(result.ok && result.bundle.packages?.length, result.problems.join('; ') || 'empty bundle');
    writeFileSync(output,JSON.stringify(result.bundle),create);
    return staged(row);
  },record=>{
    writeFileSync(journal,JSON.stringify(record)+'\n',{flush:true,flag:constants.O_WRONLY | constants.O_APPEND});
    if (!ready && record.status === 'staged') {
      writeFileSync(marker,record.mapId,create);
      ready = true;
    }
  });
}

export function readLocal(rows,root) {
  validate(rows);
  const lines = readFileSync(join(root,'rows.jsonl'),'utf8').split('\n');
  assert.equal(lines.pop(),'','partial journal');
  const ids = [];
  for (const [i,line] of lines.entries()) {
    const record = JSON.parse(line), row = rows[i];
    assert(row,'unexpected row');
    const file = lstatSync(join(root,`${row.mapId}.ready`),{throwIfNoEntry:false});
    if (record.status === 'held') {
      assert.deepEqual(record,held(row));
      assert.equal(file,undefined);
      assert.equal(trimPastAudio(structuredClone(row.bundle)).timingOnly,true);
      continue;
    }
    assert.deepEqual(record,staged(row));
    assert(file?.isFile() && file.size > 0);
    ids.push(row.mapId);
  }
  return ids;
}
