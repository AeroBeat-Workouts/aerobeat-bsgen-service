// he4qe: a play of an unscored stored package computes its score once, keeps it with a
// create-only write, and never delays or breaks the package.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createPipeline, sha256Hex } from '../src/pipeline/generate.js';
import { packageScores, scoreKey } from '../src/pipeline/score-package.js';

const timing = { anchorMs: 0, tempoSegments: [{ startBeat: 0, bpm: 120 }], stopSegments: [],
  timeSignatureSegments: [{ startBeat: 0, numerator: 4, denominator: 4 }] };
const flow = (...starts) => ({ mode: 'flow', beats: starts.map(start => ({ start, type: 'note' })) });
const boxing = (rulesetId, ...types) => ({ mode: 'boxing', prototype: { rulesetId }, beats: types.map((type, start) => ({ type, start })) });
const entry = (difficulty, ...charts) => ({ difficulty, package: { packageId: difficulty, song: { timing }, charts } });
const charts = (...n) => [flow(...n), boxing('boxing_collider_v1', 'guard', 'straight_left'), boxing('boxing_collider_vr_v1', 'hook_right')];
const baseBundle = { songFilename: 'song.egg', packages: [entry('Hard', ...charts(0, 1, 2)), entry('Expert', ...charts(0, 1, 2, 3))] };
const variantBundle = { songFilename: 'song.egg', packages: [entry('Hard', ...charts(0, 2)), entry('Expert', ...charts(0, 1, 3))] };
const gz = b => new Uint8Array(gzipSync(JSON.stringify(b)));
const baseBytes = gz(baseBundle), variantBytes = gz(variantBundle);
const baseSha = sha256Hex(baseBytes), variantSha = sha256Hex(variantBytes);
const selection = { profile: 'selected-v1', mode: 'flow', lane: '90', knees: false };
const baseRow = { chartKey: 'b'.repeat(64), packageBlobKey: 'converted/base.json.gz', packageSha256: baseSha };
const variantRow = { chartKey: 'v'.repeat(64), packageBlobKey: 'converted/v.json.gz', packageSha256: variantSha,
  selectedMusicalProfile: selection, basePackageSha256: baseSha, baseChartKey: baseRow.chartKey };

function store({ putDelayMs = 0, failPut = false, getDelayMs = 0 } = {}) {
  const files = new Map([[baseRow.packageBlobKey, baseBytes], [variantRow.packageBlobKey, variantBytes]]);
  const puts = [], gets = [];
  const blobs = {
    async get(key) { gets.push(key); if (getDelayMs && key === baseRow.packageBlobKey) await new Promise(r => setTimeout(r, getDelayMs)); return files.get(key) ?? null; },
    async put(key, body, options) {
      puts.push({ key, options });
      if (putDelayMs) await new Promise(r => setTimeout(r, putDelayMs));
      if (failPut) throw new Error('denied');
      if (files.has(key)) throw new Error('exists');
      files.set(key, body); return { key, bytes: body.length, sha256: sha256Hex(body) };
    },
  };
  const rows = new Map([[baseRow.chartKey, baseRow], [variantRow.chartKey, variantRow]]);
  const catalog = { async getChart(k) { return rows.get(k) ?? null; } };
  const warnings = [];
  const pipeline = createPipeline({ blobs, catalog, scoreOnPlay: { log: { warn: m => warnings.push(m) }, timeoutMs: 200, retryMs: 60000 } });
  const load = async (row, opts) => JSON.parse(Buffer.from(await pipeline.fetchPackage(row, { readOnly: true, ...opts })).toString());
  return { files, puts, gets, rows, pipeline, warnings, load };
}
const served = async (s, row, opts) => new TextDecoder().decode(await s.pipeline.fetchPackage(row, opts));
const scored = b => b.packages.map(p => p.scoreMetadata);

test('an unscored base package is scored on first play with one create-only write', async () => {
  const s = store();
  const row = { ...baseRow };
  const first = JSON.parse(await served(s, row));
  const expected = packageScores(baseBundle, baseBundle, undefined);
  assert.deepEqual(scored(first), [expected.Hard, expected.Expert]);
  assert.equal(s.puts.length, 1);
  assert.deepEqual(s.puts[0], { key: scoreKey(baseSha), options: { ifAbsent: true, contentType: 'application/gzip' } });
  assert.deepEqual(JSON.parse(gunzipSync(s.files.get(scoreKey(baseSha)))), expected);
  const again = JSON.parse(await served(s, row));
  assert.deepEqual(scored(again), scored(first));
  assert.equal(s.puts.length, 1, 'later plays read the stored file');
});

test('a selected variant is scored against its own bound base package', async () => {
  const s = store();
  const bundle = JSON.parse(await served(s, variantRow));
  const expected = packageScores(baseBundle, variantBundle, selection);
  assert.deepEqual(scored(bundle), [expected.Hard, expected.Expert]);
  assert.equal(s.puts[0].key, scoreKey(variantSha, selection, baseSha));
  assert.ok(s.gets.includes(baseRow.packageBlobKey));
});

test('a mismatched or missing base plays unscored and writes nothing', async () => {
  for (const change of [{ baseChartKey: undefined }, { basePackageSha256: 'c'.repeat(64) }, { baseChartKey: 'x'.repeat(64) }]) {
    const s = store();
    const bundle = JSON.parse(await served(s, { ...variantRow, ...change }));
    assert.deepEqual(scored(bundle), [undefined, undefined]);
    assert.equal(s.puts.length, 0);
  }
  const s = store();
  s.files.set(baseRow.packageBlobKey, gz({ ...baseBundle, songFilename: 'other.egg' }));
  assert.deepEqual(scored(JSON.parse(await served(s, variantRow))), [undefined, undefined]);
  assert.equal(s.puts.length, 0);
});

test('read-only requests never compute or write', async () => {
  const s = store();
  assert.equal(await served(s, baseRow, { readOnly: true }), JSON.stringify(baseBundle));
  assert.equal(s.puts.length, 0);
});

test('a slow compute or write never holds up the package', async () => {
  const s = store({ getDelayMs: 1000 });
  const t = Date.now();
  const bundle = JSON.parse(await served(s, variantRow));
  assert.ok(Date.now() - t < 800, `took ${Date.now() - t} ms`);
  assert.deepEqual(scored(bundle), [undefined, undefined]);
  const w = store({ putDelayMs: 1000 });
  const t2 = Date.now();
  JSON.parse(await served(w, baseRow));
  assert.ok(Date.now() - t2 < 800);
});

test('concurrent plays share one compute; a failed write still serves scores and is not retried at once', async () => {
  const s = store({ putDelayMs: 50, failPut: true });
  const results = await Promise.all([1, 2, 3, 4].map(() => served(s, baseRow)));
  assert.equal(s.puts.length, 1, 'one compute and one write attempt for four plays');
  for (const r of results) assert.equal(scored(JSON.parse(r)).filter(Boolean).length, 2);
  await served(s, baseRow);
  assert.equal(s.puts.length, 1, 'failure remembered; no write storm');
  assert.match(s.warnings.join('\n'), /write-through skipped/);
});

test('a broken stored score file or failing compute never breaks playback', async () => {
  const s = store();
  s.files.set(baseRow.packageBlobKey, gz({ packages: [{ difficulty: 'Hard', package: null }] }));
  const row = { ...baseRow, packageSha256: sha256Hex(s.files.get(baseRow.packageBlobKey)) };
  const out = await served(s, row);
  assert.deepEqual(JSON.parse(out), { packages: [{ difficulty: 'Hard', package: null }] });
  assert.equal(s.puts.length, 0);
  assert.match(s.warnings.join('\n'), /compute failed/);
});

test('a stored package that is not JSON still plays (review finding 1)', async () => {
  const s = store();
  const bad = new Uint8Array(gzipSync('not json'));
  s.files.set('converted/bad.json.gz', bad);
  const row = { ...baseRow, packageBlobKey: 'converted/bad.json.gz', packageSha256: sha256Hex(bad) };
  assert.equal(await served(s, row), 'not json');
  assert.equal(s.puts.length, 0);
});

test('ineligible or recently failed packages are not re-parsed (review finding 2)', async () => {
  const { scoreOnPlay } = await import('../src/pipeline/score-package.js');
  let parses = 0;
  const read = () => { parses++; return baseBundle; };
  const scoresFor = scoreOnPlay({ blobs: { async put() { throw new Error('denied'); } }, catalog: {}, log: { warn() {} } });
  assert.equal(await scoresFor({ ...variantRow, selectedMusicalProfile: { profile: 'other' } }, read, { profile: 'other' }), null);
  assert.equal(await scoresFor({ ...variantRow, basePackageSha256: undefined }, read, selection), null);
  assert.equal(parses, 0);
  assert.ok(await scoresFor(baseRow, read, undefined));
  assert.ok(await scoresFor(baseRow, read, undefined), 'failed write remembered with its scores');
  assert.equal(parses, 1);
});

test('a request that never settles does not pin the key forever (review finding 3)', async () => {
  const { scoreOnPlay } = await import('../src/pipeline/score-package.js');
  let puts = 0;
  const scoresFor = scoreOnPlay({ blobs: { put() { puts++; return new Promise(() => {}); } }, catalog: {},
    log: { warn() {} }, timeoutMs: 20, retryMs: 50 });
  assert.equal(await scoresFor(baseRow, () => baseBundle, undefined), null);
  assert.equal(await scoresFor(baseRow, () => baseBundle, undefined), null);
  assert.equal(puts, 1, 'within the window the stuck attempt is reused');
  await new Promise(r => setTimeout(r, 70));
  await scoresFor(baseRow, () => baseBundle, undefined);
  assert.equal(puts, 2, 'after the window a new attempt starts');
});
