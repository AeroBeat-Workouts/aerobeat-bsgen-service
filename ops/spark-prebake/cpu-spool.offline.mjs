import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, stat, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import test from 'node:test';
import { readReady, writeReady } from './cpu-spool.mjs';

const limits = {maxBytes:65536, maxSongs:2};
async function spool(t) {
  const root = await mkdtemp(join(tmpdir(), 'cpu-spool-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  return root;
}
function song(mapId = 'ab1') {
  return {
    pin:{mapId, chartKey:'base'}, records:[{chartKey:'variant'}], previous:[null],
    objects:[
      {key:'converted/variant', body:Buffer.from([0, 255, 1]), args:[]},
      {key:'covers/256.png', body:Buffer.from('cover'), args:[{ifAbsent:true}]}
    ]
  };
}

test('ready directory round trips records, binary objects and cover arguments', async t => {
  const root = await spool(t);
  const family = song();
  const dir = await writeReady(root, family, limits);
  assert(isAbsolute(dir));
  assert.deepEqual(await readdir(root), ['ab1.ready']);
  assert.deepEqual(await readReady(dir), {...family, objects:family.objects.map(obj => ({
    ...obj, sha256:createHash('sha256').update(obj.body).digest('hex')
  }))});
  const second = await writeReady(root, {...song('ab2'), previous:null}, limits);
  assert.equal((await readReady(second)).previous, null);
});

test('truncated bodies, same-size corruption and truncated metadata fail closed', async t => {
  const dir = await writeReady(await spool(t), song(), limits);
  const body = join(dir, '1.bin');
  await truncate(body, 1);
  await assert.rejects(readReady(dir), /object checksum/);
  await writeFile(body, 'other');
  await assert.rejects(readReady(dir), /object checksum/);
  await truncate(join(dir, 'manifest'), 32);
  await assert.rejects(readReady(dir), /manifest checksum/);
});

test('duplicate song or object key cannot overwrite an existing family', async t => {
  const root = await spool(t);
  const family = song();
  const dir = await writeReady(root, family, limits);
  family.objects[0].body.fill(4);
  await assert.rejects(writeReady(root, family, limits), /Duplicate spool song/);
  assert.deepEqual((await readReady(dir)).objects[0].body, song().objects[0].body);
  const duplicate = song('ab2');
  duplicate.objects.push(duplicate.objects[0]);
  await assert.rejects(writeReady(root, duplicate, limits), /Duplicate object key/);
  assert.deepEqual(await readdir(root), ['ab1.ready']);
});

test('ready and abandoned files count toward exact byte and song limits', async t => {
  const root = await spool(t);
  const dir = await writeReady(root, song(), limits);
  let size = 0;
  for (const file of await readdir(dir)) size += (await stat(join(dir, file))).size;
  const tmp = join(root, 'ab2.tmp');
  await mkdir(tmp);
  await writeFile(join(tmp, '0.bin'), 'abc');
  await assert.rejects(readReady(tmp), /not ready/);
  await assert.rejects(writeReady(root, song('ab2'), limits), /Duplicate spool song/);
  await assert.rejects(writeReady(root, song('ab3'), limits), /song quota/);
  const exact = {maxSongs:3, maxBytes:2 * size + 3};
  await assert.rejects(writeReady(root, song('ab3'), {...exact, maxBytes:exact.maxBytes - 1}), /byte quota/);
  assert.deepEqual((await readdir(root)).sort(), ['ab1.ready', 'ab2.tmp']);
  await writeReady(root, song('ab3'), exact);
});

test('byte-only staging continues past 256 and still enforces actual bytes', async t => {
  const root = await spool(t);
  for (let i=0; i<256; i++) await mkdir(join(root, `${i}.tmp`));
  const ready = await writeReady(root, song(), {maxBytes:50_000_000_000});
  assert.equal((await readReady(ready)).pin.mapId,'ab1');
  await assert.rejects(writeReady(root,song('ab2'),{maxBytes:1}),/byte quota/);
});

test('invalid limits and misaligned previous records leave no reservation', async t => {
  const root = await spool(t);
  await assert.rejects(writeReady(root, song(), {...limits, maxBytes:NaN}), /Invalid spool quota/);
  await assert.rejects(writeReady(root, {...song(), previous:[]}, limits), /previous records/);
  assert.deepEqual(await readdir(root), []);
});
