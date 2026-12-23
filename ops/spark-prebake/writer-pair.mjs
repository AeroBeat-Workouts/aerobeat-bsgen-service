import assert from 'node:assert/strict';

// Input: frozen assignments and their verified spool manifests, not just the
// switched subset. A deferred family keeps its original writer's ownership.
export function checkPartitions(a,d) {
  const seen = new Set();
  function reserve(kind,key) {
    assert(typeof key==='string' && key.length,`Missing ${kind}`);
    const id = `${kind}:${key}`;
    assert(!seen.has(id),`Duplicate ${kind}: ${key}`);
    seen.add(id);
  }
  for (const partition of [a,d]) {
    assert(partition.length>0);
    for (const {row,family} of partition) {
      const {pin,records,covers,objects,baseBlobKey} = family;
      assert.deepEqual(pin,row.pin ?? row);
      assert.equal(pin.mapId,row.mapId);
      reserve('map',pin.mapId);
      reserve('source',pin.sourceVersionHash);
      const charts = records.map(r=>r.chartKey);
      if (row.pin) charts.push(pin.chartKey);
      assert.equal(charts.length,19);
      for (const key of charts) reserve('chart',key);
      const keys = new Set([baseBlobKey,...records.map(r=>r.packageBlobKey),
        ...covers.map(c=>c.key),...objects.map(o=>o.key)]);
      for (const key of keys) reserve('object',key);
    }
  }
}

// Run again with both complete result journals and DB reports before archive.
// Producer spark is not writer identity: D uploads CPU spools from A/C/D.
export function checkReports(a,d) {
  checkPartitions(a.partition,d.partition);
  for (const {partition,results,verified} of [a,d]) {
    const terminal = results.filter(r=>['switched','deferred','unclaimed','stop'].includes(r.status));
    assert.deepEqual(terminal.map(r=>r.mapId),partition.map(({row})=>row.mapId));
    assert(!terminal.some(r=>r.status==='stop'),'Unresolved publication');
    const expected = terminal.filter(r=>r.status==='switched').map(r=>r.mapId);
    assert.deepEqual(verified.map(r=>r.mapId),expected);
    for (const r of verified) assert(r.status==='db-verified' && r.charts===19);
  }
}
