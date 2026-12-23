import assert from 'node:assert/strict';

// Offline only. Supply verified spool families, including prior assignments
// still owned by either writer (deferred, in flight or otherwise held).
export function checkPartitions(a,d,held=[]) {
  const seen = new Set();
  function reserve(kind,key) {
    assert(typeof key==='string' && key.trim(),`Missing ${kind}`);
    const id = `${kind}:${key}`;
    assert(!seen.has(id),`Duplicate ${kind}: ${key}`);
    seen.add(id);
  }
  assert(a.length && d.length);
  for (const partition of [held,a,d]) {
    for (const {row,family} of partition) {
      const {pin,records,covers,objects,baseBlobKey} = family;
      assert.deepEqual(pin,row.pin ?? row);
      if (row.mapId!==undefined) assert.equal(pin.mapId,row.mapId);
      reserve('map',pin.mapId);
      reserve('source',pin.sourceVersionHash);
      const charts = records.map(r=>r.chartKey);
      const keys = new Set([baseBlobKey,...records.map(r=>r.packageBlobKey),...covers.map(c=>c.key)]);
      if (row.pin && row.mapId===undefined) {
        // GPU batch rows have no top-level mapId. The base is record 0,
        // not an extra chart on the pin as in CPU upload assignments.
        assert(['a','c','d'].includes(row.spark));
        assert.match(row.manifest,/^[a-f0-9]{64}$/);
        assert.equal(pin.status,'eligible');
        assert.match(pin.mapId,/^[a-f0-9]{1,16}$/);
        assert.match(pin.sourceVersionHash,/^[a-f0-9]{40}$/);
        assert.match(pin.inputDigest,/^[a-f0-9]{64}$/);
        assert(typeof pin.intermediateKey==='string' && pin.intermediateKey.trim());
        reserve('job',pin.id);
        reserve('input',pin.inputDigest);
        const base = records[0];
        for (const key of ['mapId','sourceVersionHash','inputDigest','intermediateKey']) assert.equal(base[key],pin[key]);
        assert.equal(baseBlobKey,base.packageBlobKey);
        assert.equal(base.rawChartsKey,`raw/${pin.intermediateKey}.zip`);
        keys.add(base.rawChartsKey);
        assert.equal(covers.length,4);
        assert.equal(keys.size,24);
        assert.equal(objects.length,24);
        assert.deepEqual(new Set(objects.map(o=>o.key)),keys);
      } else {
        if (row.pin) charts.push(pin.chartKey);
        for (const object of objects) keys.add(object.key);
      }
      assert.equal(charts.length,19);
      for (const key of charts) reserve('chart',key);
      for (const key of keys) reserve('object',key);
    }
  }
}

function freeze(value) {
  if (value && typeof value==='object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

// Keep only immutable batch rows, not the potentially large spool bodies.
export function freezeGpuPair(secondary,d,held=[],writer='a') {
  assert(writer==='a' || writer==='c');
  checkPartitions(secondary,d,held);
  function rows(partition) {
    return partition.map(({row})=>{
      assert(row.pin && row.mapId===undefined && row.manifest);
      return structuredClone(row);
    });
  }
  return freeze({[writer]:rows(secondary),d:rows(d)});
}

// Each writer supplies one slot per frozen row: null means confirmed absent
// under lock, [] means an existing empty journal (crash). Never infer absence
// from a truncated log. Only a clean STOP between families can release a tail.
export function reconcileGpuPair(pair,reports) {
  function reconcile(writer) {
    const rows = pair[writer];
    const {journals,verified,exit,lockHeld} = reports[writer];
    assert.equal(lockHeld,true,'Writer lock lost');
    assert(['complete','STOP'].includes(exit),'Unclean writer exit');
    assert.equal(journals.length,rows.length);
    const expected = [];
    for (const [i,{pin,manifest,spark}] of rows.entries()) {
      const events = journals[i];
      if (events===null) continue;
      assert.equal(i,expected.length,'Journal after unused row');
      assert.deepEqual(events.map(e=>e.status),['started','switched','db-verified']);
      for (const event of events) {
        assert.equal(event.mapId,pin.mapId);
        assert.equal(event.spark,spark);
      }
      assert.deepEqual(events[0].pin,pin);
      assert.equal(events[0].manifest,manifest);
      assert.equal(events[2].charts,19);
      expected.push(pin.mapId);
    }
    checkVerified(verified,expected);
    if (exit==='complete') assert.equal(expected.length,rows.length);
    return rows.slice(expected.length);
  }
  const secondary = Object.hasOwn(pair,'a') ? 'a' : 'c';
  const writers = [secondary,'d'];
  assert.deepEqual(Object.keys(pair).sort(),writers);
  assert.deepEqual(Object.keys(reports).sort(),writers);
  return {[secondary]:reconcile(secondary),d:reconcile('d')};
}

function checkVerified(verified,expected) {
  assert.deepEqual(verified.map(r=>r.mapId),expected);
  for (const r of verified) assert(r.status==='db-verified' && r.charts===19);
}

// CPU upload results and separate DB reports. Producer is not writer identity.
export function checkReports(a,d,held=[]) {
  checkPartitions(a.partition,d.partition,held);
  for (const {partition,results,verified} of [a,d]) {
    assert(!partition.some(({row})=>row.mapId===undefined),'Use GPU journals');
    const terminal = results.filter(r=>['switched','deferred','unclaimed','stop'].includes(r.status));
    assert.deepEqual(terminal.map(r=>r.mapId),partition.map(({row})=>row.mapId));
    assert(!terminal.some(r=>r.status==='stop'),'Unresolved publication');
    checkVerified(verified,terminal.filter(r=>r.status==='switched').map(r=>r.mapId));
  }
}
