import assert from 'node:assert/strict';
import { test } from 'node:test';
import { zipSync } from 'fflate';
import { gzipSync } from 'node:zlib';
import { createPipeline } from '../src/pipeline/generate.js';
import { normalizeRecipe, generatorFingerprint, recipeConverterFingerprint } from '../src/domain/identity.js';
import { MANIFEST_SCHEMA, sha256 } from '../src/pipeline/manifest.js';

const ref = { provider: 'beatsaver', mapId: 'abc' };
const converter = { converterVersion: 'fixture', profileHash: 'rules' };
const digest = 'a'.repeat(64);
const original = {
  schema: MANIFEST_SCHEMA, version: 1, songFilename: 'song.ogg',
  source: { ...ref, archiveSha256: digest, entry: 'source.egg' },
  edits: { leadSeconds: 1, gainDb: 3 }, verify: { kind: 'sha256', sha256: 'b'.repeat(64) },
};
const association = { sourceVersionHash: 'c'.repeat(40), sourceDownloadUrl: 'https://fixture.invalid/version.zip',
  entry: 'Music/source.egg', sourceVersionVerifiedAt: '2026-12-10T00:00:00Z' };

function setup() {
  const recipe = normalizeRecipe({ bsgenVersion: '1.5.3', weightsHash: 'd'.repeat(64), musicalAnalysisVersion: '1.0.0' });
  const legacy = { schema: 'aerobeat/generated-converted-charts', version: 1, packages: [],
    audioManifest: { ...original, source: { ...original.source, serverDelivered: true }, edits: { leadSeconds: 0, gainDb: 0 } } };
  const bytes = new Map([
    ['raw.zip', zipSync({ 'aerobeat-generation.json': Buffer.from(JSON.stringify(original)) })],
    ['old.gz', gzipSync(JSON.stringify(legacy))],
  ]);
  let row = { ...ref, mapId: 'ABC', inputDigest: digest, recipe, stars: recipe.stars, modes: recipe.modes,
    chartKey: 'accepted', generatorFingerprint: generatorFingerprint(recipe), bsgenVersion: recipe.bsgenVersion,
    converterFingerprint: recipeConverterFingerprint(converter, recipe), rawChartsKey: 'raw.zip', packageBlobKey: 'old.gz',
    audioBlobKey: 'old-audio', audioExpiresAt: '2099-01-01T00:00:00Z' };
  const calls = [];
  const pipeline = createPipeline({ converter, versions: { stable: { version: '1.5.4', weightsHash: 'e'.repeat(64) } },
    blobs: { get: key => bytes.get(key), put(key, value) { calls.push('blob'); bytes.set(key, value); return { sha256: sha256(value) }; } },
    catalog: { listByMap: (_, id) => id === row.mapId ? [row] : [], getChart: key => key === row.chartKey ? row : null,
      putChart(value) { calls.push('chart'); row = value; } },
    providers: { beatsaver: {
      resolve: () => ({ ref, archiveDigest: digest }),
      resolveSource(map, proof) {
        calls.push('proof');
        assert.deepEqual(map, ref);
        assert.equal(proof.audioSha256, original.verify.sha256);
        assert.equal(proof.archiveSha256, digest);
        assert.equal(proof.entry, original.source.entry);
        return association;
      },
    } },
  });
  return { pipeline, bytes, calls, legacy, row };
}

test('read-only lookup reuses a compatible analyzed generation without repairs; producer and recipe pins are strict', async () => {
  const { pipeline, calls, legacy, row } = setup();
  const options = { readOnly: true };
  assert.deepEqual(await pipeline.lookup(ref, {}, options), { hit: true, record: row });
  assert.deepEqual(JSON.parse(Buffer.from(await pipeline.fetchPackage(row, options))), legacy);
  assert.equal(await pipeline.fetchDeliveredAudio(row), null);
  for (const pin of [{ weightsHash: 'e'.repeat(64) }, { seed: row.recipe.seed + 1 }]) {
    assert.equal((await pipeline.lookup(ref, pin, options)).hit, false);
  }
  assert.deepEqual(calls, []);
});

test('delivery restores raw edits and verified source once without rewriting accepted bytes or serving audio', async () => {
  const { pipeline, bytes, calls, row } = setup();
  const old = bytes.get('old.gz');
  const { record } = await pipeline.lookup(ref, {});
  assert.equal(record.chartKey, row.chartKey);
  assert.equal(record.audioBlobKey, undefined);
  assert.equal(record.audioExpiresAt, undefined);
  assert.equal(record.packageSha256, sha256(bytes.get(record.packageBlobKey)));
  assert.equal(bytes.get('old.gz'), old);
  const bundle = JSON.parse(Buffer.from(await pipeline.fetchPackage(record)));
  assert.deepEqual(bundle.audioManifest.edits, original.edits);
  assert.deepEqual(bundle.audioManifest.source, { ...original.source, serverDelivered: false, entry: association.entry,
    sourceVersionHash: association.sourceVersionHash, sourceDownloadUrl: association.sourceDownloadUrl });
  assert.deepEqual(calls, ['proof', 'blob', 'chart']);
});

test('missing immutable raw manifest refuses recovery without publishing or returning legacy audio', async () => {
  const { pipeline, bytes, calls } = setup();
  bytes.delete('raw.zip');
  await assert.rejects(pipeline.lookup(ref, {}), { code: 'audio_unavailable' });
  assert.deepEqual(calls, []);
});
