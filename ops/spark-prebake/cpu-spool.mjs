// Dedicated local spool, one producer per host. A failed write leaves its
// reservation in place for reconciliation; only *.ready may be consumed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, mkdir, open, readFile, readdir, rename } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function validate({pin, records, previous, objects}) {
  assert(typeof pin?.mapId === 'string' && /^[a-z0-9_-]+$/i.test(pin.mapId), 'Invalid map ID');
  assert(Array.isArray(records) && (previous === null ||
    (Array.isArray(previous) && previous.length === records.length)), 'Invalid previous records');
  assert(Array.isArray(objects), 'Invalid object list');
  const keys = new Set();
  for (const {key, args} of objects) {
    assert(typeof key === 'string' && key && Array.isArray(args), 'Invalid spool object');
    assert(!keys.has(key), 'Duplicate object key');
    keys.add(key);
  }
}

async function sync(path, bytes) {
  const file = await open(path, bytes === undefined ? 'r' : 'wx', 0o600);
  try {
    if (bytes !== undefined) await file.writeFile(bytes);
    await file.sync();
  } finally {
    await file.close();
  }
}

async function checkCapacity(root, id, bytes, {maxBytes, maxSongs}) {
  assert(Number.isSafeInteger(maxBytes) && maxBytes > 0 &&
    Number.isSafeInteger(maxSongs) && maxSongs > 0, 'Invalid spool quota');
  const entries = await readdir(root, {withFileTypes:true});
  assert(!entries.some(e => e.name === `${id}.ready` || e.name === `${id}.tmp`), 'Duplicate spool song');
  assert(bytes <= maxBytes, 'Single family exceeds spool byte quota');
  if (entries.length >= maxSongs) return 'Spool song quota exceeded';
  for (const entry of entries) {
    assert(entry.isDirectory(), 'Unexpected spool entry');
    const dir = join(root, entry.name);
    try {
      for (const name of await readdir(dir)) {
        const stat = await lstat(join(dir, name));
        assert(stat.isFile(), 'Unexpected spool file');
        bytes += stat.size;
      }
    } catch (error) {
      // The reconciler moves entire ready directories, never individual files.
      if (error.code !== 'ENOENT' || !entry.name.endsWith('.ready')) throw error;
      if (await lstat(dir).catch(e=>{if (e.code !== 'ENOENT') throw e;})) throw error;
      return 'Spool archive in progress';
    }
  }
  if (bytes > maxBytes) return 'Spool byte quota exceeded';
}

export async function verifyTransfer(dir, id) {
  const bytes = await readFile(join(dir, 'manifest'));
  const json = bytes.subarray(65);
  assert(bytes[64] === 10 && sha(json) === bytes.toString('utf8', 0, 64), 'Spool manifest checksum mismatch');
  const family = JSON.parse(json);
  validate(family);
  assert.equal(family.pin.mapId, id, 'Spool song mismatch');
  for (const [i, object] of family.objects.entries()) {
    object.body = await readFile(join(dir, `${i}.bin`));
    assert(sha(object.body) === object.sha256, 'Spool object checksum mismatch');
  }
  return family;
}

export async function writeReady(root, {pin, records, previous, objects, covers, baseBlobKey}, limits) {
  validate({pin, records, previous, objects});
  const metadata = objects.map(({key, body, args}) => {
    assert(Buffer.isBuffer(body), 'Invalid spool body');
    return {key, args, sha256:sha(body)};
  });
  const json = JSON.stringify({pin, records, previous, covers, baseBlobKey, objects:metadata});
  const manifest = Buffer.from(`${sha(json)}\n${json}`);
  const bytes = objects.reduce((total, obj) => total + obj.body.length, manifest.length);
  root = resolve(root);
  const id = pin.mapId;
  const tmp = join(root, `${id}.tmp`), ready = join(root, `${id}.ready`);
  await mkdir(root, {recursive:true, mode:0o700});
  for (;;) {
    const reason = await checkCapacity(root, id, bytes, limits);
    if (!reason) break;
    assert(limits.waitForSpace, reason);
    await limits.waitForSpace(reason);
  }
  await mkdir(tmp, {mode:0o700});
  for (const [i, {body}] of objects.entries()) await sync(join(tmp, `${i}.bin`), body);
  await sync(join(tmp, 'manifest'), manifest);
  await sync(tmp);
  await verifyTransfer(tmp, id);
  await rename(tmp, ready);
  await sync(root);
  return ready;
}

export async function readReady(dir) {
  const name = basename(resolve(dir));
  assert(name.endsWith('.ready'), 'Spool directory is not ready');
  return verifyTransfer(dir, name.slice(0, -6));
}
