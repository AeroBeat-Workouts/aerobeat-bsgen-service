import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readReady, writeReady} from './cpu-spool.mjs';
import {readActiveFamily} from './verify-serving.mjs';

const sha = body => createHash('sha256').update(body).digest('hex');
const coverKeys = pin => ['256.png','128.ktx2','256.ktx2','512.ktx2'].map(suffix =>
  `playlist-covers/${pin.mapId}-${pin.sourceVersionHash}.${suffix}`);

// Give the baker only read capabilities and local substitutes for both writes.
export async function stageFamily(prepare, args, root, limits) {
  const {pin, stores} = args;
  assert(args.repair === true && pin.checkOnly === false);
  const old = new Map(), objects = new Map(), writes = new Map();
  const catalog = {
    async getChart(key) {
      const row = await stores.catalog.getChart(key);
      if (key !== pin.chartKey && !old.has(key)) old.set(key, row ?? null);
      return row;
    },
    async putChart(row) {
      assert(old.has(row.chartKey) && !writes.has(row.chartKey));
      assert.equal(objects.get(row.packageBlobKey)?.sha256, row.packageSha256);
      writes.set(row.chartKey, row);
    },
  };
  const blobs = {
    get:key => objects.get(key)?.body ?? stores.blobs.get(key),
    async put(key, bytes, ...args) {
      const body = Buffer.from(bytes), sha256 = sha(body);
      assert(!objects.has(key) && objects.size < 22);
      if (coverKeys(pin).includes(key)) {
        assert.deepEqual(args, [{ifAbsent:true, contentType:key.endsWith('.png') ? 'image/png' : 'image/ktx2'}]);
      } else {
        assert(!args.length && /^converted\/[a-f0-9]{64}\//.test(key) && key === `converted/${key.split('/')[1]}/${sha256}.json.gz`);
      }
      objects.set(key, {key, body, args, sha256});
      return {sha256};
    },
  };
  const out = await prepare({...args, stores:{catalog, blobs, takedowns:{get:(...a)=>stores.takedowns.get(...a)}}});
  if (pin.packageBlobKey) assert.equal(out.record.packageBlobKey, pin.packageBlobKey, 'Queued base pointer changed');
  const {selected:records, covers} = out;
  assert.equal(writes.size, out.repaired);
  assert.equal(old.size, 18);
  const previous = records.map(row => {
    assert(old.has(row.chartKey));
    assert.deepEqual(writes.get(row.chartKey) ?? old.get(row.chartKey), row);
    return old.get(row.chartKey);
  });
  const family = {pin, records, previous, covers, baseBlobKey:out.record.packageBlobKey, objects:[...objects.values()]};
  await validateFamily(out.record, family);
  const dir = await writeReady(root, family, limits);
  return {status:'staged', mapId:pin.mapId, dir, repaired:out.repaired};
}

async function validateFamily(base, {pin, records, covers, objects}) {
  for (const key of ['provider','mapId','sourceVersionHash','chartKey','packageSha256']) {
    assert.equal(base?.[key], pin[key], 'Stale base or source');
  }
  const rows = new Map([base, ...records].map(row => [row.chartKey, row]));
  // Reuse the serving validator against the proposed set, not as live evidence.
  await readActiveFamily({record:base, selected:records, covers}, {getChart:key=>rows.get(key)}, null);
  assert.deepEqual(covers.map(c=>c.key).sort(), coverKeys(pin).sort());
  const expected = new Map(records.map(r=>[r.packageBlobKey,r.packageSha256]));
  for (const c of covers) expected.set(c.key,c.sha256);
  for (const object of objects) assert.equal(expected.get(object.key), object.sha256);
}

async function preflight(stores, family) {
  const {pin} = family;
  assert(!await stores.takedowns.get('beatsaver',pin.mapId), 'Taken down');
  const base = await stores.catalog.getChart(pin.chartKey);
  await validateFamily(base, family);
  assert.equal(base.packageBlobKey, family.baseBlobKey, 'Base pointer changed');
  return base;
}

// Scheduled uploads supply a failure journal. Other callers remain fail-fast.
// The Spark transport enforces create-only writes for converted packages;
// covers carry their own ifAbsent option. Only a fresh null permits a PUT.
export async function verifyObject(blobs, {key, digest, object, mapId, base}, log) {
  const limit = log ? 3 : 1;
  function failure(attempt, operation, error, terminal = false) {
    if (!log) throw error;
    log({mapId, key, status:'object-failure', attempt, operation,
      reason:error?.code ?? error?.name ?? 'unknown', httpStatus:error?.$metadata?.httpStatusCode});
    // Preserve hard transport checks even if a later GET would return matching bytes.
    if (terminal || /^(Cover |Converted |Unsupported converted )/i.test(error?.message)) {
      throw Object.assign(new Error('Family object unresolved', {cause:error}), {code:'OBJECT_UNRESOLVED'});
    }
  }
  for (let attempt = 1; attempt <= limit; attempt++) {
    let bytes;
    const read = fresh => fresh && blobs.getFresh ? blobs.getFresh(key) : blobs.get(key);
    try { bytes = await read(attempt > 1); }
    catch (error) {
      failure(attempt, 'get', error, attempt === limit);
      continue;
    }
    if (bytes === null && object) {
      let uncertain = false;
      try { await blobs.put(key, object.body, ...object.args); }
      catch (error) {
        // A lost response can mean success, even on the last attempt.
        uncertain = true;
        failure(attempt, 'put', error);
      }
      try { bytes = await read(uncertain || attempt > 1); }
      catch (error) {
        failure(attempt, 'readback', error, attempt === limit);
        continue;
      }
    }
    if (bytes && sha(bytes) === digest) return;
    failure(attempt, bytes === null ? 'missing' : 'checksum', new Error(`${base ? 'Base' : 'Family'} object readback mismatch`),
      bytes !== null || !object || attempt === limit);
  }
}

// The catalog transaction and active-family check are never retried here.
export async function uploadReady(dir, stores, publishFamily, expectedPin, log) {
  const family = await readReady(dir);
  if (expectedPin) assert.deepEqual(family.pin, expectedPin, 'Unexpected staged song');
  const {pin, records, previous, objects, covers} = family;
  await preflight(stores, family);
  const pending = new Map(objects.map(o=>[o.key,o]));
  const targets = [
    ...records.map(r=>({key:r.packageBlobKey,digest:r.packageSha256})),
    ...covers.map(c=>({key:c.key,digest:c.sha256})),
  ];
  // Only the scheduled D upload supplies a journal. Drain every in-flight
  // operation before changing the active pin, including on a deferred song.
  const width = log ? 4 : 1;
  for (let i = 0; i < targets.length; i += width) {
    const results = await Promise.allSettled(targets.slice(i,i+width).map(({key,digest}) =>
      verifyObject(stores.blobs, {key, digest, object:pending.get(key), mapId:pin.mapId}, log)));
    const failures = results.filter(r=>r.status==='rejected');
    const hard = failures.find(r=>r.reason?.code !== 'OBJECT_UNRESOLVED');
    if (failures.length) throw (hard ?? failures[0]).reason;
  }
  await verifyObject(stores.blobs, {key:family.baseBlobKey, digest:pin.packageSha256, mapId:pin.mapId, base:true}, log);
  const detail = await stores.sourceDetail(pin.mapId);
  const current = detail?.versions?.[0];
  assert(detail?.id?.toLowerCase() === pin.mapId && current?.state === 'Published' &&
    current.hash?.toLowerCase() === pin.sourceVersionHash, 'Source changed or withdrawn');
  const base = await preflight(stores, family);
  await publishFamily({records, previous, basePin:{...pin,packageBlobKey:base.packageBlobKey}});
  await readActiveFamily({record:base, selected:records, covers}, stores.catalog, stores.blobs);
  // Opt-in (SCORE_PUT=GO). Logs its own outcome and never throws.
  if (stores.scorePut) await scoreStep({blobs:stores.blobs, put:stores.scorePut,
    baseKey:family.baseBlobKey, baseSha:pin.packageSha256, mapId:pin.mapId, log});
  return {status:'switched', mapId:pin.mapId};
}

// Lazy and guarded: a missing publish-scores.mjs can never fail a publish (review A4).
async function scoreStep(args) {
  try { await (await import('./publish-scores.mjs')).putBaseScores(args); }
  catch (error) { try { args.log?.({mapId:args.mapId, status:'score-failure', reason:String(error?.message ?? error).slice(0,200)}); } catch {} }
}
