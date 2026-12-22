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

// Called serially by the one uploader. Never retry a failed mutation here.
// A matching existing body also reconciles an interrupted earlier upload.
export async function uploadReady(dir, stores, publishFamily, expectedPin) {
  const family = await readReady(dir);
  if (expectedPin) assert.deepEqual(family.pin, expectedPin, 'Unexpected staged song');
  const {pin, records, previous, objects, covers} = family;
  await preflight(stores, family);
  const pending = new Map(objects.map(o=>[o.key,o]));
  for (const {key, digest} of [
    ...records.map(r=>({key:r.packageBlobKey,digest:r.packageSha256})),
    ...covers.map(c=>({key:c.key,digest:c.sha256})),
  ]) {
    const object = pending.get(key);
    let bytes = await stores.blobs.get(key);
    if (bytes === null && object) {
      await stores.blobs.put(key, object.body, ...object.args);
      bytes = await stores.blobs.get(key);
    }
    assert(bytes && sha(bytes) === digest, 'Family object readback mismatch');
  }
  const baseBytes = await stores.blobs.get(family.baseBlobKey);
  assert(baseBytes && sha(baseBytes) === pin.packageSha256, 'Base object readback mismatch');
  const detail = await stores.sourceDetail(pin.mapId);
  const current = detail?.versions?.[0];
  assert(detail?.id?.toLowerCase() === pin.mapId && current?.state === 'Published' &&
    current.hash?.toLowerCase() === pin.sourceVersionHash, 'Source changed or withdrawn');
  const base = await preflight(stores, family);
  await publishFamily({records, previous, basePin:{...pin,packageBlobKey:base.packageBlobKey}});
  await readActiveFamily({record:base, selected:records, covers}, stores.catalog, stores.blobs);
  return {status:'switched', mapId:pin.mapId};
}
