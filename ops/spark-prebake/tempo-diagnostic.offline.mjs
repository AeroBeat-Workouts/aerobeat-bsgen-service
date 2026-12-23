import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {endClocks, tempoDiagnostic} from './tempo-diagnostic.mjs';

const chart = {bpmEvents:[{b:4,m:60}],colorNotes:[{b:8}]};
assert.deepEqual(endClocks(chart,120),[1,'4.000','6.000']);
for (const [name,item] of Object.entries({
  obstacles:{b:7,d:3},bombNotes:{b:10},sliders:{b:7,tb:10},burstSliders:{b:7,tb:10},
})) assert.deepEqual(endClocks({...chart,[name]:[item]},120),[1,'5.000','8.000']);
assert.deepEqual(endClocks({...chart,bpmEvents:[]},120),[0,'4.000','4.000']);
assert.throws(()=>endClocks(chart,0));
assert.throws(()=>endClocks({...chart,bpmEvents:[{b:1,m:0}]},120));
assert.throws(()=>tempoDiagnostic(new Uint8Array()));
for (const archive of process.argv.slice(2)) {
  const result = tempoDiagnostic(readFileSync(archive));
  assert.equal(result.match(/=\d+\/\d+\.\d{3}\/\d+\.\d{3}/g)?.length,5);
  console.log(result);
}
