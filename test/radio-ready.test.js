import test from 'node:test';
import assert from 'node:assert/strict';
import { bsIntermediateKey, chartKey, normalizeRecipe, recipeConverterFingerprint } from '../src/domain/identity.js';
import { radioFamilies, radioDuration } from '../src/domain/radio-ready.js';

function fixture() {
  const recipe = normalizeRecipe({ bsgenVersion: '1', weightsHash: 'abc', musicalAnalysisVersion: '1.0.0' });
  const converter = { converterVersion: '1', profileHash: 'test' };
  const row = { provider: 'beatsaver', mapId: 'abc', sourceVersionHash: 'a'.repeat(40), inputDigest: 'c'.repeat(64), difficulties: ['Expert'] };
  const intermediate = bsIntermediateKey(recipe, row, row.inputDigest);
  const catalog = [];
  function add(selection) {
    const r = normalizeRecipe({ ...recipe, musicalVariants: selection });
    const key = chartKey(intermediate, recipeConverterFingerprint(converter, r));
    catalog.push({ ...row, chartKey: key, recipe: r, packageBlobKey: `converted/${key}.json.gz` });
  }
  add();
  for (const knees of [true, false]) for (const lane of ['360', '90', 'off']) for (const mode of ['mixed', 'flow', 'boxing']) {
    add({ profile: 'selected-v1', lane, knees, mode });
  }
  return { catalog, converter, recipe, removed: new Set(), snapshot: { songs: { 'beatsaver:abc': row } } };
}

test('only the exact analyzed base and all 18 current selected keys qualify', () => {
  const input = fixture();
  assert.equal(radioFamilies(input).get('beatsaver:abc'), input.catalog[0]);
  for (const patch of [{ sourceVersionHash: 'b'.repeat(40) }, { packageBlobKey: '' }, { difficulties: [] }, { chartKey: 'stale' }]) {
    const copy = structuredClone(input);
    Object.assign(copy.catalog[18], patch);
    copy.catalog.push(copy.catalog[1]);
    assert.equal(radioFamilies(copy).size, 0);
  }
  assert.equal(radioFamilies({ ...input, catalog: input.catalog.slice(1) }).size, 0);
  assert.equal(radioFamilies({ ...input, converter: { ...input.converter, converterVersion: '2' } }).size, 0);
  input.removed.add('beatsaver:abc');
  assert.equal(radioFamilies(input).size, 0);
});

test('package timeline must exist and agree across difficulties', () => {
  const bundle = (...times) => ({ packages: times.map(durationSec => ({ package: { song: { durationSec } } })) });
  assert.equal(radioDuration(bundle(180.125, 180.125)), 180.125);
  for (const b of [null, bundle(), bundle(0), bundle(NaN), bundle(180, 181)]) assert.equal(radioDuration(b), null);
});
