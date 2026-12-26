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

function bundle(...times) {
  return { packages: times.map(durationSec => ({ package: { song: { durationSec },
    charts: [{ beats: [{ start: durationSec * 2 }] }] } })),
    audioManifest: { sourceDurationSeconds: 120, edits: { leadSeconds: 0 } } };
}

test('118 and 119 second charts share the same recording and lead', () => {
  assert.equal(radioDuration(bundle(118, 118)), 120);
  const song = bundle(118, 119);
  assert.equal(radioDuration(song), 120);
  song.audioManifest.edits.leadSeconds = 1.25;
  assert.equal(radioDuration(song), 121.25);
});

test('every difficulty needs a positive finite length and safe notes', () => {
  for (const invalid of [0, -1, NaN, Infinity, '119', null, undefined]) {
    assert.equal(radioDuration(bundle(118, invalid)), null);
  }
  const missing = bundle(118, 119), empty = bundle(118, 119);
  delete missing.packages[1].package.charts;
  empty.packages[1].package.charts[0].beats = [];
  for (const b of [null, bundle(), missing, empty, bundle(118, 121), bundle(121, 121)]) assert.equal(radioDuration(b), null);
});

test('missing or invalid audio timing never falls back to the chart', () => {
  const { packages } = bundle(91);
  const duration = (sourceDurationSeconds, leadSeconds) => radioDuration({ packages,
    audioManifest: { sourceDurationSeconds, edits: { leadSeconds } } });
  assert.equal(radioDuration({ packages }), null);
  assert.equal(radioDuration({ packages, audioManifest: { sourceDurationSeconds: 93 } }), null);
  assert.equal(duration(92.992, 0), 92.992);
  assert.equal(duration(0, 1), null);
  for (const invalid of [undefined, null, -1, '1', NaN, Infinity]) {
    assert.equal(duration(invalid, 1), null);
    assert.equal(duration(93, invalid), null);
  }
  assert.equal(duration(Number.MAX_VALUE, Number.MAX_VALUE), null);
});
