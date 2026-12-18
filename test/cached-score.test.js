import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { createPipeline, sha256Hex } from '../src/pipeline/generate.js';
import { scoreKey } from '../src/pipeline/score-package.js';

const id = '570';
const hash = 'a'.repeat(40);
const source = { provider: 'beatsaver', sourceId: id, sourceVersionHash: hash };
const plain = JSON.stringify({ audioContentHash: `sha256:${'b'.repeat(64)}`, songFilename: 'song.egg',
  packages: ['Hard', 'Expert'].map(difficulty => ({ difficulty, package: { source } })) });
const bytes = gzipSync(plain);
const sha = sha256Hex(bytes);
const scores = { Hard: { xr: { selected: 12 } }, Expert: { xr: { selected: 24 } } };
const record = { packageBlobKey: 'chart.gz', packageSha256: sha };

test('only an exact score file enriches old charts; absence or corruption keeps playback intact', async () => {
  const files = new Map([['chart.gz', bytes]]);
  const pipeline = createPipeline({ blobs: files });
  const load = async row => Buffer.from(await pipeline.fetchPackage(row)).toString();
  assert.equal(await load(record), plain);
  files.set(scoreKey(sha), Buffer.from('invalid'));
  assert.equal(await load(record), plain);
  files.set(scoreKey(sha), gzipSync(JSON.stringify(scores)));
  assert.equal(await load({ ...record, packageSha256: 'c'.repeat(64) }), plain);
  const bundle = JSON.parse(await load(record));
  assert.deepEqual(bundle.packages.map(p => p.scoreMetadata), Object.values(scores));
  assert.deepEqual(files.get('chart.gz'), gzipSync(plain));
});

test('stored mapper response carries only the requested difficulty and its score', async () => {
  const prefix = 'beatsaver-original/4e37959e4ead';
  const index = { [id]: { hash, sha, archiveSha256: 'd'.repeat(64), difficulties: [3, 4] } };
  const files = new Map([[`${prefix}/index.json`, Buffer.from(JSON.stringify(index))],
    [`${prefix}/${id}/${hash}.json.gz`, bytes], [scoreKey(sha), gzipSync(JSON.stringify(scores))]]);
  const pipeline = createPipeline({ blobs: { get: async key => files.get(key) } });
  const bundle = JSON.parse(await pipeline.storedOriginalPackage(id, 4));
  assert.equal(bundle.packages.length, 1);
  assert.equal(bundle.packages[0].difficulty, 'Expert');
  assert.deepEqual(bundle.packages[0].scoreMetadata, scores.Expert);
  assert.equal(await pipeline.storedOriginalPackage(id, 5), null);
});
