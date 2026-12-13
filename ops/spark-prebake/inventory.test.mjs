import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eligible, inventory } from './inventory.mjs';

const map = { id: 'AB', uploaded: '2020-01-01T00:00:00.000123Z', automapper: true,
  metadata: { duration: 1 }, versions: [{ state: 'Draft' }, { state: 'Published' }] };
const response = docs => Response.json({ docs });
async function directory(t) {
  const dir = await mkdtemp(join(tmpdir(), 'inventory-'));
  t.after(() => rm(dir, { recursive: true }));
  return dir;
}

test('published automaps included; duration, removal, NSFW and ID boundaries', () => {
  assert.ok(eligible(map));
  assert.ok(eligible({ ...map, metadata: { duration: 480 } }));
  for (const patch of [{ id: 'bad-key' }, { deletedAt: 'today' }, { nsfw: true }, { versions: [{ state: 'Draft' }] },
    ...[0, 481, '1', null].map(duration => ({ metadata: { duration } }))]) assert.ok(!eligible({ ...map, ...patch }));
});

test('retry, resume after failure, dedup across timestamp overlap and publish only at EOF', async t => {
  const dir = await directory(t);
  const file = join(dir, 'inventory.txt');
  await writeFile(file, 'old\n');
  const delays = [];
  const wait = ms => delays.push(ms);
  const oldest = { ...map, id: 'CD', uploaded: '2019-01-01T00:00:00Z' };
  const replies = [new Response(null, { status: 429, headers: { 'Retry-After': '10' } }),
    response([...Array(99).fill(map), oldest]), new Response(null, { status: 403 })];
  await assert.rejects(inventory(dir, { wait, request: async () => replies.shift() }), /403/);
  assert.ok(delays[0] >= 10000);
  assert.equal(await readFile(file, 'utf8'), 'old\n');
  const result = await inventory(dir, { wait, request: async url => {
    assert.equal(url.pathname, '/maps/latest');
    assert.equal(url.searchParams.get('automapper'), 'true');
    if (url.searchParams.get('before') === map.uploaded) return response([{ ...oldest, id: 'cd' }, { ...oldest, id: 'EF' }]);
    assert.equal(url.searchParams.get('before'), oldest.uploaded);
    return response([]);
  } });
  assert.equal(result.complete, true);
  assert.equal(await readFile(file, 'utf8'), 'ab\ncd\nef\n');
});

test('bounded samples and stalled cursors never publish', async t => {
  const dir = await directory(t);
  const options = { wait: async () => {}, request: async () => response([map]), maxPages: 1 };
  assert.equal((await inventory(dir, options)).complete, false);
  await assert.rejects(inventory(dir, options), /stalled/);
  await assert.rejects(readFile(join(dir, 'inventory.txt')), { code: 'ENOENT' });
});
