import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageLocal, readLocal } from './local-holds.mjs';

function scratch(t) {
  const root = mkdtempSync(join(tmpdir(), 'local-holds-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

// At 120 bpm, beat 36 is eight seconds past the end, beyond safe trimming.
function row(mapId, ...ends) {
  const charts = ends.map((end, i) => ({
    mode: ['boxing', 'flow', 'mixed'][i], beats: end === null ? [] : [{ start: end }],
  }));
  return { mapId, id: `job-${mapId}`, bundle: {
    audioManifest: { sourceDurationSeconds: 10 },
    packages: [{ difficulty: 1, package: { charts } }],
  } };
}

const open = () => false;
const held = mapId => ({ status: 'held', mapId, id: `job-${mapId}`, reason: 'notes_past_audio' });
const staged = mapId => ({ status: 'staged', mapId, id: `job-${mapId}` });
const records = root => readFileSync(join(root, 'rows.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));

function check(root, rows, expected) {
  assert.deepEqual(records(root), expected);
  const successes = expected.filter(r => r.status === 'staged').map(r => r.mapId);
  assert.deepEqual(readLocal(rows, root), successes);
  for (const { mapId } of rows) {
    assert.equal(existsSync(join(root, `${mapId}.ready`)), successes.includes(mapId), mapId);
  }
  const marker = join(root, 'first-ok');
  if (successes.length) assert.equal(readFileSync(marker, 'utf8').trim(), successes[0]);
  else assert.equal(existsSync(marker), false);
}

test('STOP after a durable hold prevents staging the next row', async t => {
  const root = scratch(t);
  const rows = [row('a', 36), row('b', 8)];
  let checks = 0;
  await stageLocal(rows, root, () => {
    if (++checks === 1) return false;
    assert.deepEqual(records(root), [held('a')]);
    return true;
  });
  assert.equal(checks, 2);
  check(root, rows, [held('a')]);
});

test('two consecutive timing holds still allow the first success', async t => {
  const root = scratch(t);
  const rows = [row('a', 36), row('b', 36, 40), row('c', 8)];
  await stageLocal(rows, root, open);
  check(root, rows, [held('a'), held('b'), staged('c')]);
});

test('interleaved holds preserve success order and the first success marker', async t => {
  const root = scratch(t);
  const rows = [row('a', 36), row('d', 8), row('c', 40), row('b', 8)];
  await stageLocal(rows, root, open);
  check(root, rows, [held('a'), staged('d'), held('c'), staged('b')]);
});

test('stale readiness is rejected before an all-held run starts', async t => {
  const root = scratch(t);
  writeFileSync(join(root, 'first-ok'), 'old');
  await assert.rejects(stageLocal([row('a', 36)], root, open), /stale first-ok/);
  assert.equal(existsSync(join(root, 'rows.jsonl')), false);
});

test('failed hold append stops before the next row', async t => {
  const root = scratch(t);
  const log = join(root, 'rows.jsonl');
  let checks = 0;
  await assert.rejects(stageLocal([row('a', 36), row('b', 8)], root, () => {
    checks++;
    rmSync(log);
    mkdirSync(log);
    return false;
  }), { code: 'EISDIR' });
  assert.equal(checks, 1);
  for (const file of ['a.ready', 'b.ready', 'first-ok']) assert.equal(existsSync(join(root, file)), false);
});

test('all held produces neither output nor a first success', async t => {
  const root = scratch(t);
  const rows = [row('a', 36), row('b', 40)];
  await stageLocal(rows, root, open);
  check(root, rows, [held('a'), held('b')]);
});

for (const ends of [[36, null], [36, 40, null]]) {
  test(`no notes after ${ends.length - 1} timing errors remains terminal`, async t => {
    const root = scratch(t);
    const rows = [row('a', ...ends), row('b', 8)];
    await assert.rejects(stageLocal(rows, root, open), /no notes/);
    assert.throws(() => readLocal(rows, root));
    assert.deepEqual(records(root).map(r => [r.mapId, r.status]), [['a', 'failed']]);
    for (const file of ['a.ready', 'b.ready', 'first-ok']) assert.equal(existsSync(join(root, file)), false);
  });
}

for (const change of [{ id: 'job-b' }, { mapId: 'b' }, { reason: 'generation_failed' }, { extra: true }]) {
  test(`reader rejects an invalid held ${Object.keys(change)[0]} before crediting later output`, async t => {
    const root = scratch(t);
    const rows = [row('a', 36), row('b', 8)];
    await stageLocal(rows, root, open);
    const log = records(root);
    Object.assign(log[0], change);
    writeFileSync(join(root, 'rows.jsonl'), log.map(r => JSON.stringify(r) + '\n').join(''));
    assert.throws(() => readLocal(rows, root));
  });
}

test('reader rejects ready output for a held row', async t => {
  const root = scratch(t);
  const rows = [row('a', 36), row('b', 8)];
  await stageLocal(rows, root, open);
  writeFileSync(join(root, 'a.ready'), 'unexpected');
  assert.throws(() => readLocal(rows, root));
});

test('stale output is terminal even on an otherwise holdable row', async t => {
  const root = scratch(t);
  writeFileSync(join(root, 'a.ready'), 'prior');
  await assert.rejects(stageLocal([row('a', 36), row('b', 8)], root, open));
  assert.deepEqual(records(root), [{ status: 'failed', mapId: 'a' }]);
  assert.equal(readFileSync(join(root, 'a.ready'), 'utf8'), 'prior');
  assert.equal(existsSync(join(root, 'b.ready')), false);
});

test('a missing journal is not replaced by a suffix', async t => {
  const root = scratch(t);
  const log = join(root, 'rows.jsonl');
  let checks = 0;
  await assert.rejects(stageLocal([row('a', 36), row('b', 40), row('c', 8)], root, () => {
    if (++checks === 2) rmSync(log);
    return false;
  }), { code: 'ENOENT' });
  assert.equal(checks, 2);
  for (const file of ['rows.jsonl', 'c.ready', 'first-ok']) assert.equal(existsSync(join(root, file)), false);
});

test('restart cannot replay a held row even with a now-valid bundle', async t => {
  const root = scratch(t);
  const rows = [row('a', 36)];
  await stageLocal(rows, root, open);
  const changed = [row('a', 8)];
  assert.throws(() => readLocal(changed, root));
  await assert.rejects(stageLocal(changed, root, open), { code: 'EEXIST' });
  check(root, rows, [held('a')]);
});
