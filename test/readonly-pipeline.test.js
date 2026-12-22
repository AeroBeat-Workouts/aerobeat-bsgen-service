import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { test } from 'node:test';
import { createPipeline } from '../src/pipeline/generate.js';
import { bsIntermediateKey, chartKey, normalizeRecipe, recipeConverterFingerprint } from '../src/domain/identity.js';

// Also usable against the packaged createPipeline in offline overlay checks.
export async function checkReadOnly(makePipeline) {
  const ref = { provider: 'beatsaver', mapId: 'abc' };
  const recipe = { bsgenVersion: '1.5.3', weightsHash: 'a'.repeat(64), stars: [2, 3, 4, 5, 6], seed: 42 };
  const options = { readOnly: true };
  const digest = 'b'.repeat(64);
  const bytes = gzipSync(JSON.stringify({ packages: [{ difficulty: 'Expert' }] }));
  const packageSha256 = createHash('sha256').update(bytes).digest('hex');
  const scoreMetadata = { targets: 125 };
  const data = new Map([
    ['stored.gz', bytes],
    [`song-scores/v1/${packageSha256}.json.gz`, gzipSync(JSON.stringify({ Expert: scoreMetadata }))],
  ]);
  let stored = Object.freeze({ ...ref, chartKey: 'cached', packageBlobKey: 'stored.gz', packageSha256,
    inputDigest: digest, availability: { kneeStrikesAvailable: false } });
  let removed = false;
  const forbidden = () => assert.fail('unexpected write, recovery or conversion');
  const pipeline = makePipeline({
    converter: { converterVersion: '1.0.0', profileHash: 'p1' },
    providers: { beatsaver: {
      resolve: async () => ({ ref, archiveDigest: digest, sourceVersionHash: 'c'.repeat(40),
        sourceDownloadUrl: 'https://example.invalid/song.zip', sourceVersionVerifiedAt: '2026-01-01T00:00:00Z' }),
      resolveSource: forbidden, audio: forbidden,
    } },
    catalog: { getChart: async () => stored, listByMap: async () => [], listByIntermediate: forbidden,
      associateSourceVersion: forbidden, putChart: forbidden },
    blobs: { get: async key => data.get(key), put: forbidden, has: async key => {
      assert.equal(key, 'playlist-covers/abc.128.ktx2');
      return data.has(key);
    } },
    takedowns: { get: async () => removed ? { createdAt: '2026-01-01' } : null },
    annotateMusicalVariants: forbidden,
  });
  assert.equal(await pipeline.hasSongCover128('abc'), false);
  data.set('playlist-covers/abc.128.ktx2', Buffer.from('cover'));
  assert.equal(await pipeline.hasSongCover128('abc'), true);
  const lookup = () => pipeline.lookup(ref, recipe, options);
  const hit = await lookup();
  assert.deepEqual(hit, { hit: true, record: stored });
  const fetchPackage = () => pipeline.fetchPackage(hit.record, options);
  assert.deepEqual(JSON.parse(Buffer.from(await fetchPackage())).packages[0].scoreMetadata, scoreMetadata);
  data.clear();
  assert.equal(await fetchPackage(), null);
  stored = { ...stored, inputDigest: 'd'.repeat(64) };
  await assert.rejects(lookup, { code: 'input_stale' });
  stored = null;
  assert.deepEqual(await lookup(), { hit: false, reason: 'miss' });
  removed = true;
  await assert.rejects(lookup, { code: 'taken_down' });
  await assert.rejects(fetchPackage, { code: 'taken_down' });
}

test('read-only pipeline preserves cache checks and scoring without repairs', () => checkReadOnly(createPipeline));

test('default BeatSaver reads prefer analyzed packages but retain historical hits', async () => {
  const ref = { provider: 'beatsaver', mapId: '119e9' };
  const inputDigest = 'b'.repeat(64);
  const stable = { version: '1.5.3', weightsHash: 'a'.repeat(64) };
  const converter = { converterVersion: '1.0.0', profileHash: 'p1' };
  function base(musicalAnalysisVersion, packageBlobKey) {
    const recipe = normalizeRecipe({ bsgenVersion: stable.version, weightsHash: stable.weightsHash, musicalAnalysisVersion });
    const key = chartKey(bsIntermediateKey(recipe, ref, inputDigest), recipeConverterFingerprint(converter, recipe));
    return { ...ref, chartKey: key, inputDigest, recipe, packageBlobKey,
      sourceVersionHash: 'd'.repeat(40), sourceDownloadUrl: 'https://example.invalid/source.zip',
      sourceVersionVerifiedAt: '2026-12-21T00:00:00Z' };
  }
  const historical = base(null, 'historical');
  const analyzed = base('1.0.0', 'analyzed');
  const charts = new Map([historical, analyzed].map(record => [record.chartKey, record]));
  const pipeline = createPipeline({
    converter, versions: { stable, preview: null, legacy: null },
    providers: { beatsaver: { resolve: async () => ({ ref, archiveDigest: inputDigest }) } },
    catalog: { listByMap: async () => [], getChart: async key => charts.get(key) },
    blobs: { get: async key => Buffer.from(JSON.stringify({ schema: 'aerobeat/generated-converted-charts', version: 1, key,
      audioManifest: { source: { ...ref, serverDelivered: false, entry: 'song.ogg', archiveSha256: inputDigest,
        sourceVersionHash: analyzed.sourceVersionHash, sourceDownloadUrl: analyzed.sourceDownloadUrl },
        verify: { kind: 'sha256', sha256: 'e'.repeat(64) } } })) },
  });
  const options = { readOnly: true };
  const lookup = () => pipeline.lookup(ref, {}, options);
  assert.deepEqual((await pipeline.lookup(ref, {})).record, analyzed);
  assert.equal(JSON.parse((await pipeline.fetchPackage((await lookup()).record, options)).toString()).key, 'analyzed');
  assert.deepEqual((await pipeline.lookup(ref, { seed: 42 })).record, historical);
  assert.deepEqual((await pipeline.lookup(ref, { musicalAnalysisVersion: null })).record, historical);
  charts.set(analyzed.chartKey, { ...analyzed, inputDigest: 'c'.repeat(64) });
  await assert.rejects(lookup, { code: 'input_stale' });
  charts.delete(analyzed.chartKey);
  assert.equal((await lookup()).record, historical);
  assert.equal((await pipeline.lookup(ref, { musicalAnalysisVersion: '1.0.0' })).hit, false);
  charts.clear();
  assert.deepEqual(await lookup(), { hit: false, reason: 'miss' });
});
