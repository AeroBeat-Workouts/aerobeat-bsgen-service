// Offline CPU rebuild of finished songs with the tempo-aware converter (sv949).
// node reconvert.mjs <out dir> <converter namespace> <song.ready dir>...
// An out dir named live replaces 19 existing records; any other is create-only (previous all null).
// Run inside the isolated tree. Reads old folders; writes only <out dir>. No network, audio or GPU.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {basename} from 'node:path';
import {gunzipSync, gzipSync} from 'node:zlib';
import {isDeepStrictEqual as same} from 'node:util';
import {strToU8, unzipSync, zipSync} from 'fflate';
import {readReady, writeReady} from './cpu-spool.mjs';
import {readActiveFamily} from './verify-serving.mjs';
import {MANIFEST_ENTRY} from './service/src/client/assemble.js';
import {bsIntermediateKey, chartKey, recipeConverterFingerprint} from './service/src/domain/identity.js';
import {chartSanity} from './service/src/domain/chart-sanity.js';
import {bakeJobVariants} from './service/src/pipeline/bake-stored-variant.js';
import {converterSourceHash, convertGeneratedPackage} from './service/src/pipeline/convert.js';

const [out, converterVersion, ...dirs] = process.argv.slice(2);
assert(out && /^web-content-authoring@0\.1\.0\+src\.[0-9a-f]{12}$/.test(converterVersion) && dirs.length);
const converter = {converterVersion, profileHash: 'default'};
const source = await converterSourceHash(new URL('../', import.meta.resolve('@aerobeat/web-content-authoring')).pathname);
assert.notEqual(source, 'web-content-authoring@0.1.0+src.8f8e1bae60f2', 'old converter loaded');
console.log(JSON.stringify({source, namespace: converterVersion}));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const live = basename(out) === 'live';
const limits = {maxBytes: 20 * 1024 ** 3};

async function rebuild(dir) {
  const began = Date.now();
  const {pin, records: [old, ...oldVariants], objects, covers} = await readReady(dir);
  const find = key => { const o = objects.find(o => o.key === key); assert(o, `missing ${key}`); return o; };
  const raw = find(old.rawChartsKey), prior = JSON.parse(gunzipSync(find(old.packageBlobKey).body));
  const entries = unzipSync(raw.body);
  const audioManifest = JSON.parse(Buffer.from(entries[MANIFEST_ENTRY]));
  delete entries[MANIFEST_ENTRY];
  const levels = Object.fromEntries(['Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus'].map(d =>
    [d, JSON.parse(Buffer.from(entries[`${d}Standard.dat`]))]));
  entries[prior.songFilename] = strToU8('placeholder');
  // Same title as the first conversion, so package IDs stay the same.
  const {audioContentHash: _, ...charts} = await convertGeneratedPackage(zipSync(entries), {provider: old.provider,
    mapId: old.mapId, sourceVersionHash: old.inputDigest.slice(0, 40), title: prior.packages[0].package.songName,
    converterVersion, chartsOnly: true});
  const bundle = {...charts, audioManifest, rawChartsKey: old.rawChartsKey};
  assert.equal(bundle.packages.length, 5);
  assert.equal(pin.sourceVersionHash, old.sourceVersionHash);
  assert.equal(audioManifest.source.sourceVersionHash, old.sourceVersionHash);
  // Package source hashes hold the archive digest prefix, not the BeatSaver version. Keep the originals.
  const ids = b => b.packages.map(p => [p.difficulty, p.packageId, p.package.source.sourceVersionHash]);
  assert.deepEqual(ids(bundle), ids(prior), 'package identity changed');
  for (const {difficulty, package: {song: {timing}}} of bundle.packages) {
    const events = levels[difficulty].bpmEvents.filter((e, i) => i || e.b > 0);
    assert.deepEqual(timing.tempoSegments.slice(1), events.map(e => ({startBeat: e.b, bpm: e.m})), `${difficulty} tempo`);
  }
  const sane = chartSanity(bundle);
  if (!sane.ok) return {status: 'held', mapId: old.mapId, problems: sane.problems};

  const fingerprint = recipeConverterFingerprint(converter, old.recipe);
  const key = chartKey(bsIntermediateKey(old.recipe, old, old.inputDigest), fingerprint);
  const made = new Map();
  const blobs = {async put(name, bytes) {
    assert(!made.has(name)); const body = Buffer.from(bytes);
    made.set(name, {key: name, args: [], body, sha256: sha(body)}); return {sha256: sha(body)};
  }};
  const body = gzipSync(Buffer.from(JSON.stringify(bundle)), {level: 9});
  // Content-addressed like the variants. The old plain key would overwrite the live base file.
  const packageBlobKey = `converted/${key}/${sha(body)}.json.gz`;
  await blobs.put(packageBlobKey, body);
  const base = {...old, chartKey: key, converterFingerprint: fingerprint, converterVersion, packageBlobKey,
    manifestBlobKey: packageBlobKey, packageSha256: sha(body), createdAt: new Date().toISOString()};
  const variants = await bakeJobVariants({catalog: {async putChart() {}}, blobs, converter, base, bundle});
  const records = [base, ...variants];
  await readActiveFamily({record: base, selected: variants, covers},
    {getChart: async k => records.find(r => r.chartKey === k)}, null);
  const byKey = new Map([old, ...oldVariants].map(r => [r.chartKey, r]));
  assert(records.every(r => byKey.has(r.chartKey)), 'chart key changed');
  const family = {pin, records, previous: records.map(r => live ? byKey.get(r.chartKey) : null), covers,
    baseBlobKey: packageBlobKey, objects: [...covers.map(c => find(c.key)), raw, ...made.values()]};
  assert.equal(family.objects.length, 24);
  const ready = await writeReady(out, family, limits);
  const oldSha = new Map(oldVariants.map(r => [JSON.stringify(r.recipe.musicalVariants), r]));
  return {status: 'rebuilt', mapId: old.mapId, seconds: (Date.now() - began) / 1000, dir: ready, baseKey: key,
    replaces: family.previous.filter(Boolean).length, baseUnchanged: same(bundle, prior),
    variantsUnchanged: variants.filter(r => oldSha.get(JSON.stringify(r.recipe.musicalVariants)).packageSha256 === r.packageSha256).length,
    oldHeuristic: oldVariants[0].variantHeuristicVersion, heuristic: variants[0].variantHeuristicVersion,
    segments: bundle.packages.map(p => p.package.song.timing.tempoSegments.length),
    durations: bundle.packages.map((p, i) => [prior.packages[i].package.song.durationSec, p.package.song.durationSec]),
    audio: audioManifest.sourceDurationSeconds};
}

for (const dir of dirs) {
  try { console.log(JSON.stringify(await rebuild(dir))); }
  catch (error) { console.log(JSON.stringify({status: 'error', mapId: basename(dir, '.ready'), message: String(error.message).slice(0, 400)})); process.exitCode = 1; }
}
