import assert from 'node:assert/strict';
import {closeSync, openSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {uploadReady} from './cpu-split.mjs';

// The descriptor remains open here after flock exits. All phases on D share it.
export async function exclusiveUpload(ip, lock, work) {
  assert.equal(ip, '100.106.162.35', 'Only Spark D owns uploads');
  const fd = openSync(lock, 'a', 0o600);
  try {
    execFileSync('/usr/bin/flock', ['-n','3'], {stdio:['ignore','ignore','ignore',fd]});
    return await work();
  } finally { closeSync(fd); }
}

export async function uploadShard({rows,tier,stores,publishFamily,stopped,begin,log}) {
  const ids = new Set();
  assert(rows.length && rows.length <= 256 && ['daily','popular','rest'].includes(tier));
  for (const {spark,mapId,pin,tier:assigned} of rows) {
    assert(['a','c','d'].includes(spark) && assigned === tier && mapId === pin.mapId);
    assert(pin.provider === 'beatsaver' && pin.checkOnly === false);
    assert(/^[a-f0-9]{1,16}$/.test(mapId) && !ids.has(mapId));
    ids.add(mapId);
  }
  for (const {spark,mapId,pin} of rows) {
    if (stopped()) return;
    begin(pin);
    try {
      log(await uploadReady(`inbox/${mapId}.ready`,stores,publishFamily,pin,log));
    } catch (error) {
      if (error.code === 'OBJECT_UNRESOLVED') {
        log({mapId,status:'deferred',reason:'object-unresolved'});
        continue;
      }
      log({mapId,status:'stop',reason:'upload-reconciliation',errorClass:error.name,errorCode:error.code});
      throw new Error('CPU upload requires reconciliation', {cause:error});
    }
  }
}
