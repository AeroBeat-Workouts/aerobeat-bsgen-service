import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {verifyObject} from './cpu-split.mjs';

const body = Buffer.from('staged');
const digest = createHash('sha256').update(body).digest('hex');
const target = {mapId:'ac1', key:'cover', digest, object:{body, args:[{ifAbsent:true}]}};

test('retry only after confirmed absence; reconcile lost final response by digest', async () => {
  let stored = null, puts = 0;
  const events = [], calls = [];
  await verifyObject({
    get() { calls.push('get'); return stored; },
    put(key, bytes, options) {
      calls.push('put');
      assert.equal(key, target.key);
      assert.equal(options.ifAbsent, true);
      if (++puts === 3) stored = bytes;
      throw Object.assign(new Error('lost'), {code:'ECONNRESET'});
    },
  }, target, event => events.push(event));
  assert.deepEqual(calls, Array(3).fill(['get','put','get']).flat());
  assert.deepEqual(events.map(e => [e.operation,e.attempt]),
    [['put',1],['missing',1],['put',2],['missing',2],['put',3]]);
  assert(events.every(e => e.key === target.key && e.mapId === target.mapId));
});

test('readback interruption retries the read, not an already successful write', async () => {
  let reads = 0, puts = 0;
  const events = [];
  await verifyObject({
    get() {
      if (++reads === 1) return null;
      if (reads === 2) throw Error('interrupted');
      return body;
    },
    put() { puts++; },
  }, target, event => events.push(event));
  assert.equal(puts, 1);
  assert.deepEqual(events.map(e => e.operation), ['readback']);
});

test('unknown, conflicting and persistently missing objects stay unresolved', async () => {
  for (const fault of ['unknown','conflict','absent']) {
    const events = [];
    let puts = 0;
    await assert.rejects(verifyObject({
      get() {
        if (fault === 'unknown') throw Error('offline');
        return fault === 'absent' ? null : Buffer.from('wrong');
      },
      put() { puts++; throw Error('offline'); },
    }, target, event => events.push(event)), {code:'OBJECT_UNRESOLVED'});
    assert.equal(puts, fault === 'absent' ? 3 : 0);
    assert.equal(events.length, {unknown:3,conflict:1,absent:6}[fault]);
  }
});
