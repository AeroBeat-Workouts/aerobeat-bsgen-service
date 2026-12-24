import test from 'node:test';
import assert from 'node:assert/strict';
import { variantProgress } from './variant-progress.mjs';
import { buildLedger, reportedVariantVersion } from './ledger.mjs';
import * as recipe from '../../src/pipeline/bake-stored-variant.js';

test('only current selectors on the same exact base reduce pending work', () => {
  const progress = variantProgress(recipe);
  const base = { chartKey: 'abc', packageSha256: 'base', bsgenVersion: '1.5.3' };
  for (const [i, selection] of recipe.variantSelections.entries()) {
    const row = { baseChartKey: 'abc', basePackageSha256: 'base', chartKey: `key${i}`,
      packageSha256: 'variant', bsgenVersion: '1.5.3', variantHeuristicVersion: recipe.variantHeuristicVersion,
      selectedMusicalProfile: selection };
    for (const change of [{ variantHeuristicVersion: 'old' }, { basePackageSha256: 'other' },
      { baseChartKey: 'other' }, { bsgenVersion: 'old' }, { packageSha256: undefined }]) {
      progress.observe('a', { ...row, ...change });
    }
    assert.equal(progress.remaining('a', base).length, 18 - i);
    progress.observe('a', row);
    progress.observe('a', row);
  }
  assert.deepEqual(progress.remaining('a', base), []);
  assert.equal(progress.remaining('b', base).length, 18);
});

test('completed bases leave regeneration, not the converted ledger, regardless of scan order', async () => {
  const base = { mapId: 'a', chartKey: 'base', packageSha256: 'sha', bsgenVersion: '1.5.3',
    recipe: { musicalAnalysisVersion: '1.0.0' } };
  const variants = recipe.variantSelections.map((selectedMusicalProfile, i) => ({
    ...base, chartKey: `key${i}`, packageSha256: `sha${i}`, baseChartKey: 'base', basePackageSha256: 'sha',
    variantHeuristicVersion: reportedVariantVersion, selectedMusicalProfile,
  }));
  const scan = rows => buildLedger('a\nb', '', async p => ({ Items: p.TableName === 'aerobeat-catalog'
    ? [...rows, base, { mapId: 'b' }] : [] }));
  const partial = await scan(variants.slice(1));
  assert.deepEqual(partial.variantsPending.a.remaining, [recipe.variantSelections[0]]);
  assert.equal(partial.counts.regenPending, 2);
  const complete = await scan(variants);
  assert.equal(complete.counts.ready, 2);
  assert.equal(complete.counts.regenPending, 1);
  assert.deepEqual(complete.unresolvedBases, ['b']);
  assert.deepEqual(complete.variantsPending, {});
  assert.equal(complete.variantHeuristicVersion, reportedVariantVersion);
  const older = await scan(variants.map(row => ({ ...row, variantHeuristicVersion: '1.2.8' })));
  assert.equal(older.counts.variantsPending, 1);
});
