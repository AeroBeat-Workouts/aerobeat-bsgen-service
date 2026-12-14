import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLedger } from './ledger.mjs';

test('bounded public scans cross empty pages and resolve conflicting jobs and old charts', async () => {
  const rows = {
    'aerobeat-queue': [
      { mapId: 'a', state: 'failed' }, { mapId: 'b', state: 'queued' },
      { mapId: 'B', state: 'failed' }, { mapId: 'c', state: 'leased' },
      { mapId: 'd', state: 'failed' }, { mapId: 'e', state: 'queued' },
    ],
    'aerobeat-catalog': [{ mapId: 'D' }, { mapId: 'e' }, { mapId: 'ff' }],
    'aerobeat-takedowns': [{ mapId: 'E' }],
  };
  const ledger = await buildLedger('1\nA\nb\nc\nd\ne\n2\n10\nF\nf\n', 'ff\n10\nF\r\nf\n2', async p => {
    assert.equal(p.Limit, 100);
    assert.match(p.FilterExpression, /^#provider = :provider/);
    assert.equal(p.ExpressionAttributeValues[':provider'], 'beatsaver');
    assert.match(p.ProjectionExpression, /^mapId(, |$)/);
    if (p.TableName === 'aerobeat-takedowns') {
      assert.match(p.FilterExpression, /sk = :stone/);
      assert.equal(p.ExpressionAttributeValues[':stone'], 'tombstone');
    }
    if (!p.ExclusiveStartKey) return { Items: [], LastEvaluatedKey: { key: 'next' } };
    assert.deepEqual(p.ExclusiveStartKey, { key: 'next' });
    return { Items: rows[p.TableName] };
  });
  assert.deepEqual(ledger.counts, { total: 9, failed: 1, active: 2, ready: 1, takedown: 1, missing: 4, variantsPending: 0, regenPending: 1 });
  assert.deepEqual(ledger.unresolvedBases, ['d']);
  assert.deepEqual(ledger.missing, ['10', 'f', '2', '1']);
  assert.equal(ledger.statuses.d, 'ready');
  assert.equal(ledger.statuses.e, 'takedown');
});

test('pending variants use newest exact analyzed base, never derivatives or tombstones', async () => {
  const base = { mapId: 'A', recipe: { musicalAnalysisVersion: '1.0.0' }, chartKey: 'current',
    packageSha256: 'sha', createdAt: '2026-12-12', bsgenVersion: '1.5.3' };
  const rows = { 'aerobeat-catalog': [base, { ...base, mapId: 'b' },
    { ...base, chartKey: 'older', createdAt: '2026-12-11' },
    { ...base, chartKey: 'selected', createdAt: '2026-12-13', selectedMusicalProfile: {} }],
    'aerobeat-takedowns': [{ mapId: 'B' }] };
  const ledger = await buildLedger('a\nb', 'a', async p => ({ Items: rows[p.TableName] }));
  assert.equal(ledger.counts.variantsPending, 1);
  assert.equal(ledger.variantsPending.a.chartKey, 'current');
  assert.equal(ledger.variantsPending.b, undefined);
});

test('old variants count once per converted song without requeueing selected-only IDs', async () => {
  const recipe = { musicalAnalysisVersion: '1.0.0' };
  const base = { mapId: 'a', chartKey: 'base', packageSha256: 'sha', recipe };
  const selected = { ...base, recipe: { ...recipe, musicalVariants: { profile: 'selected-v1' } } };
  const rows = { 'aerobeat-catalog': [base, selected, { ...selected, mapId: 'B' },
    { ...base, mapId: 'b', selectedMusicalProfile: {} }, { ...selected, mapId: 'c' },
    { ...selected, mapId: 'ff' }, { mapId: 'd' }], 'aerobeat-takedowns': [{ mapId: 'c' }] };
  const ledger = await buildLedger('a\nb\nc\nd\ne', 'b', async p => ({ Items: rows[p.TableName] }));
  assert.deepEqual(ledger.missing, ['e']);
  assert.deepEqual(Object.keys(ledger.variantsPending), ['a']);
  assert.deepEqual(ledger.unresolvedBases, ['b', 'd']);
  assert.equal(ledger.counts.regenPending, 3);
  assert.match(ledger.summary, /regeneration pending 3 \(1 analyzed bases, 2 unresolved\)/);
});

test('held identity preserves only the exact ordinary catalog pair outside normalized pins', async () => {
  const chartKey = '1b9c493ddcf34f05975b0d4fd05aba36a5590abc2a262bfac9ad5a5cf760f39d';
  const pin = { chartKey, packageSha256: 'sha', createdAt: '2026-12-12', bsgenVersion: '1.5.3' };
  const base = { ...pin, mapId: '32B4b', recipe: { musicalAnalysisVersion: '1.0.0' } };
  async function run(catalog, stones = [], inventory = '32b4b\na') {
    const tables = [];
    const ledger = await buildLedger(inventory, '', async ({ TableName }) => {
      tables.push(TableName);
      return { Items: { 'aerobeat-catalog': catalog, 'aerobeat-takedowns': stones }[TableName] ?? [] };
    });
    assert.deepEqual(tables, ['aerobeat-queue', 'aerobeat-catalog', 'aerobeat-takedowns']);
    return ledger;
  }
  const wrongKey = { ...base, mapId: '32b4B', chartKey: 'other', createdAt: '2026-12-11' };
  const ledger = await run([base, wrongKey]);
  assert.deepEqual(ledger.heldBaseIdentity, { mapId: '32B4b', chartKey });
  assert.deepEqual(ledger.variantsPending, { '32b4b': pin });
  for (const result of [await run([]), await run([wrongKey]), await run([{ ...base, mapId: 'a' }]),
    await run([{ ...base, selectedMusicalProfile: {} }]), await run([base], [], 'a'),
    await run([base], [{ mapId: '32B4B' }])]) {
    assert.equal(Object.hasOwn(result, 'heldBaseIdentity'), false);
  }
});

test('reject malformed inventory before scanning', async () => {
  await assert.rejects(buildLedger('a\nnot-an-id', '', assert.fail), /hexadecimal/);
});
