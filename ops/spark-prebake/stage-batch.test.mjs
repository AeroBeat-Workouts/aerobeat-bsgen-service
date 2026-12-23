import test from 'node:test';
import assert from 'node:assert/strict';
import {stageBatchRows} from './stage-batch.mjs';

const rows = ['f','2','c'].map(mapId=>({status:'active',mapId}));
for (const mode of ['complete','failure','drain']) {
  test(`serial active staging: ${mode}`,async()=>{
    const events = [];
    const run = stageBatchRows(rows,()=>mode==='drain' && events.length===2,async({mapId})=>{
      events.push(`start ${mapId}`);
      await Promise.resolve();
      if (mode==='failure' && mapId==='2') throw Error('staging failed');
      return {status:'staged',mapId};
    },({status,mapId})=>events.push(`${status} ${mapId}`));
    if (mode==='failure') await assert.rejects(run,/staging failed/);
    else await run;
    const expected = ['start f','staged f'];
    if (mode==='failure') expected.push('start 2','failed 2');
    if (mode==='complete') expected.push('start 2','staged 2','start c','staged c');
    assert.deepEqual(events,expected);
  });
}
