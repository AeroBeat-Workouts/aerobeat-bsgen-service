// Offline pipeline integration: fixture provider/model, real converter, baker and local stores.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { unzipSync, zipSync, strToU8 } from 'fflate';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuthoredBeatToTimelineMs as authoredBeatToMs } from '@aerobeat/web-contracts/authored-timing';
import { MANIFEST_ENTRY } from '../src/client/assemble.js';
import { createPipeline } from '../src/pipeline/generate.js';
import { annotateMusicalVariants } from '../src/pipeline/musical-variants.js';
import { createPermissiveGate } from '../src/pipeline/gate.js';
import { createLocalBlobStore } from '../src/local/blob-store.js';
import { createLocalCatalogStore } from '../src/local/catalog-store.js';
import { createLocalQueueStore } from '../src/local/queue-store.js';
import { writeFakePackage } from './helpers/fake-package.js';

const ref = { provider: 'beatsaver', mapId: 'a014' };
const recipe = { bsgenVersion: '1.5.3', weightsHash: 'a'.repeat(64), stars: [3], musicalAnalysisVersion: '1.0.0' };
const requested = { profile: 'selected-v1', mode: 'boxing', lane: '90', knees: true };
const point = s => ({ sourceSeconds: s, chartSeconds: s, beat: null });

async function harness(t, failBake = false, seconds = 200) {
  const root = await mkdtemp(join(tmpdir(), 'same-job-variants-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  // Same decodable silent WAV as musical-pipeline: keep duration and chart sanity checks real.
  const audio = join(root, 'original.wav');
  const pcm = Buffer.alloc(44 + Math.round(seconds * 8000) * 2);
  pcm.write('RIFF'); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8);
  pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(8000, 24); pcm.writeUInt32LE(16000, 28);
  pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36);
  pcm.writeUInt32LE(pcm.length - 44, 40);
  const archive = zipSync({
    'Info.dat': strToU8(JSON.stringify({ songFilename: 'original.wav', coverImageFilename: 'art.ppm' })),
    'original.wav': pcm,
    'art.ppm': Buffer.concat([Buffer.from('P6\n32 16\n255\n'), Buffer.alloc(32 * 16 * 3, 120)]),
  });
  const archiveDigest = createHash('sha256').update(archive).digest('hex');
  await writeFile(audio, archive);
  const blobs = createLocalBlobStore({ root: join(root, 'blobs') });

  const queue = createLocalQueueStore({ root: join(root, 'queue') });
  const catalog = createLocalCatalogStore({ root: join(root, 'catalog') });
  const calls = { analysis: 0, model: 0, selected: 0, complete: [] };
  const deps = {
    queue, catalog, blobs,
    workDir: join(root, 'work'), gate: createPermissiveGate(),
    converter: { converterVersion: 'fixture-v1', profileHash: 'p' },
    providers: { beatsaver: {
      async resolve(ref) { return { ref, archiveDigest, title: 'Fixture',
        sourceVersionHash: 'a'.repeat(40), sourceDownloadUrl: 'https://example.invalid/source.zip',
        sourceVersionVerifiedAt: '2026-12-10T23:00:00.000Z' }; },
      async audio() { return { path: audio, entry: 'original.wav', async dispose() {} }; },
    } },
    compute: {
      async analyzeAudio() {
        calls.analysis++;
        return { schema: 'bsgen.musical-analysis', schemaVersion: 1, algorithmVersion: '1.0.0',
          timing: { audioLeadInSeconds: 0, beatCount: 0 },
          sections: Array.from({ length: 19 }, (_, i) => ({ id: `s${i}`, start: point(10 + i * 10), end: point(20 + i * 10), strength: 1, confidence: 1, reasons: ['sustained_rms_increase'] })),
          drops: [65, 105, 145, 185].map((s, i) => ({ id: `d${i}`, ...point(s), strength: 1, confidence: 1, reasons: ['sustained_energy_release'] })),
          energy: { bins: Array.from({ length: 20 }, (_, i) => ({ start: point(i * 10), end: point((i + 1) * 10), rmsRelative: [0.2, 0.55, 0.9][Math.max(0, i - 1) % 3], peakRelative: 1 })) } };
      },
      async run({ outDir }) {
        calls.model++;
        // Exercise all five slots through the converter; upper levels reuse fixture notes.
        const packagePath = await writeFakePackage(outDir, 'selected-source');
        const files = unzipSync(await readFile(packagePath));
        const info = JSON.parse(new TextDecoder().decode(files['Info.dat']));
        const maps = info._difficultyBeatmapSets[0]._difficultyBeatmaps;
        for (const name of ['Hard', 'Expert', 'ExpertPlus']) {
          const filename = `${name}Standard.dat`;
          files[filename] = files['NormalStandard.dat'];
          maps.push({ ...maps[1], _difficulty: name, _difficultyRank: maps.length * 2 + 1, _beatmapFilename: filename });
        }
        files['Info.dat'] = strToU8(JSON.stringify(info));
        await writeFile(packagePath, zipSync(files));
        return { packagePath,
          log: '', elapsedMs: 1, bsgenVersion: recipe.bsgenVersion };
      },
    },
    async annotateMusicalVariants(bundle, selection) {
      if (selection?.profile === 'selected-v1') {
        calls.selected++;
        if (failBake && calls.selected === 2) throw new Error('fixture selected bake failed');
      }
      await annotateMusicalVariants(bundle, selection);
    },
  };
  const pipeline = createPipeline(deps);

  // Inspect at the lease boundary, not after processNext/generate returns. No jobStatus
  // or submit here: either could mask an incomplete job by deriving missing profiles.
  const complete = queue.complete;
  queue.complete = async (id, leaseId) => {
    calls.complete.push(id);
    for (const size of [128, 256, 512]) {
      const texture = await blobs.get(`playlist-covers/${ref.mapId}-${'a'.repeat(40)}.${size}.ktx2`);
      assert.equal(Buffer.from(texture).readUInt32LE(20), size);
    }
    const records = await catalog.listByMap(ref.provider, ref.mapId);
    assert.equal(records.length, 19, 'expected base and 18 stored selections before completion');
    const { record: base } = await pipeline.lookup(ref, recipe);
    assert.ok(base);
    assert.deepEqual(base.difficulties, ['Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus']);
    const keys = new Set([base.chartKey]);
    for (const mode of ['flow', 'boxing', 'mixed']) {
      for (const lane of ['off', '90', '360']) {
        for (const knees of [false, true]) {
          const musicalVariants = { profile: 'selected-v1', mode, lane, knees };
          const { record } = await pipeline.lookup(ref, { ...recipe, musicalVariants });
          assert.deepEqual(record?.selectedMusicalProfile, musicalVariants);
          assert.equal(record.rawChartsKey, base.rawChartsKey);
          keys.add(record.chartKey);
          const bundle = JSON.parse(new TextDecoder().decode(await pipeline.fetchPackage(record)));
          assert.deepEqual(bundle.packages.map(p => p.difficulty), base.difficulties);
          assert.equal(record.baseChartKey, base.chartKey);
          assert.equal(record.basePackageSha256, base.packageSha256);
          assert.equal(bundle.variantHeuristicVersion, '1.2.13');
          assert.ok(bundle.packages.every(p => p.variantHeuristicVersion === '1.2.13'));
        }
      }
    }
    assert.equal(keys.size, 19);
    return complete(id, leaseId);
  };
  return { pipeline, queue, calls, catalog, blobs, audio, deps, root };
}

import { repairStoredFamily } from '../src/pipeline/bake-stored-variant.js';
import { prepareStoredFamily } from '../src/pipeline/stored-family.js';

test('CPU repairs one missing texture only on an explicitly writable public pin', async t => {
  const { pipeline, catalog, blobs, calls, audio } = await harness(t);
  await pipeline.submit(ref, recipe, { purpose: 'backfill', priority: 0 });
  const { record, covers } = await pipeline.processNext();
  const pin = { ...record, checkOnly: true };
  const stores = { catalog, blobs, takedowns: { get: async () => null } };
  let reads = 0, disposed = 0;
  const provider = {
    async resolve() { reads++; return { sourceVersionHash: pin.sourceVersionHash, archiveDigest: pin.inputDigest }; },
    async audio() { return { path: audio, dispose: async () => { disposed++; } }; },
  };
  const opts = { pin, stores, provider, repair: true, converter: { converterVersion: 'fixture-v1', profileHash: 'p' } };
  await assert.rejects(prepareStoredFamily({ ...opts, pin: { ...pin, provider: 'upload' } }), /Invalid public pin/);
  await assert.rejects(prepareStoredFamily({ ...opts, stores: { ...stores, takedowns: { get: async () => true } } }), /Taken down/);
  const missing = covers.find(c => c.width === 128);
  await blobs.delete(missing.key);
  await assert.rejects(prepareStoredFamily(opts), /Missing verified/);
  assert.equal(reads, 0);
  pin.checkOnly = false;
  const result = await prepareStoredFamily(opts);
  assert.equal(result.repaired, 0);
  assert.equal(result.selected.length, 18);
  assert.deepEqual(result.covers.filter(c => !c.reused).map(c => c.sha256), [missing.sha256]);
  assert.ok((await prepareStoredFamily(opts)).covers.every(c => c.reused));
  assert.deepEqual([reads, disposed, calls.analysis, calls.model], [1, 1, 1, 1]);
});

test('CPU inspects without writing and replaces only stale selections after readback', async t => {
  const { pipeline, catalog, blobs, calls } = await harness(t);
  await pipeline.submit(ref, recipe, { purpose: 'backfill', priority: 0 });
  const { record: pin, selected } = await pipeline.processNext();
  const options = { catalog, blobs, pin, converter: { converterVersion: 'fixture-v1', profileHash: 'p' } };
  assert.equal((await repairStoredFamily(options)).needed, 0);
  for (const record of selected.slice(0, 2)) await catalog.putChart({ ...record, variantHeuristicVersion: '1.2.8' });
  const writes = [], put = catalog.putChart;
  catalog.putChart = record => { writes.push(record.chartKey); return put(record); };
  assert.equal((await repairStoredFamily(options)).needed, 2);
  assert.equal(writes.length, 0);
  const get = blobs.get;
  await assert.rejects(repairStoredFamily({ ...options, repair: true, blobs: { ...blobs,
    get: key => key === selected[1].packageBlobKey ? Buffer.from('bad') : get(key) } }), /readback mismatch/);
  assert.equal(writes.length, 0);
  const repaired = await repairStoredFamily({ ...options, repair: true });
  assert.equal(repaired.repaired, 2);
  assert.equal(repaired.selected.length, 18);
  assert.deepEqual(writes, selected.slice(0, 2).map(r => r.chartKey));
  assert.equal((await repairStoredFamily(options)).needed, 0);
  assert.deepEqual([calls.analysis, calls.model], [1, 1]);
});

test('processNext stores every selection before completing one analyzed backfill', async t => {
  const { pipeline, queue, calls } = await harness(t);
  const job = await pipeline.submit(ref, recipe, { purpose: 'backfill', priority: 0 });
  assert.equal(job.state, 'queued');
  const work = await pipeline.processNext();
  const item = await queue.get(job.jobId);
  assert.equal(work.ok, true, item.lastError);
  assert.equal(work.record.chartKey, job.chartKey);
  assert.equal(item.state, 'done');
  assert.deepEqual(calls, { analysis: 1, model: 1, selected: 18, complete: [job.jobId] });
  assert.equal(await pipeline.processNext(), null);
});

test('direct generate completes the full family and returns the requested selection', async t => {
  const { pipeline, queue, calls } = await harness(t);
  const { record } = await pipeline.generate(ref, { ...recipe, musicalVariants: requested });
  assert.deepEqual(record.selectedMusicalProfile, requested);
  const item = await queue.findByKey(record.intermediateKey);
  assert.equal(item.state, 'done');
  assert.deepEqual(calls, { analysis: 1, model: 1, selected: 18, complete: [item.id] });
});

test('a selected bake failure fails the shared job without attempting completion', async t => {
  const { pipeline, queue, calls } = await harness(t, true);
  const job = await pipeline.submit(ref, { ...recipe, musicalVariants: requested });
  const work = await pipeline.processNext();
  assert.equal(work.ok, false);
  assert.equal(work.jobId, job.jobId);
  const item = await queue.get(job.jobId);
  assert.equal(item.state, 'failed');
  assert.match(item.lastError, /fixture selected bake failed/);
  assert.deepEqual(calls.complete, []);
  assert.deepEqual([calls.analysis, calls.model], [1, 1]);
});

test('direct analyzed generation rejects a failed bake before completion', async t => {
  const { pipeline, calls } = await harness(t, true);
  await assert.rejects(pipeline.generate(ref, recipe), /fixture selected bake failed/);
  assert.deepEqual(calls.complete, []);
  assert.deepEqual([calls.analysis, calls.model], [1, 1]);
});

const convertedFiles = async (root) => (await readdir(join(root, 'blobs'), { recursive: true })).filter(f => f.includes('converted') && f.includes('.json.gz'));
/** Seconds at which the fixture's last authored activity ends, read from the package. */
async function fixtureEnd(t) {
  const { pipeline } = await harness(t);
  const { record } = await pipeline.generate(ref, recipe);
  const { packages } = JSON.parse(new TextDecoder().decode(await pipeline.fetchPackage(record)));
  return Math.max(...packages.flatMap(({ package: p }) => p.charts.flatMap(c => c.beats.map(b => authoredBeatToMs(p.song.timing)(b.end ?? b.start) / 1000))));
}

test('a song whose last note is 1 s late is held before annotation and storage', async t => {
  const end = await fixtureEnd(t);
  const { pipeline, queue, calls, catalog, root } = await harness(t, false, end - 1);
  const job = await pipeline.submit(ref, recipe, { purpose: 'backfill', priority: 0 });
  const work = await pipeline.processNext();
  assert.deepEqual({ ok: work.ok, code: work.code, timingOnly: work.timingOnly }, { ok: false, code: 'generation_failed', timingOnly: true });
  assert.match((await queue.get(job.jobId)).lastError, /chart failed sanity: .*notes end at .*audio ends at/);
  assert.equal(calls.selected, 0);
  assert.deepEqual(calls.complete, []);
  assert.deepEqual(await catalog.listByMap(ref.provider, ref.mapId), []);
  assert.deepEqual(await convertedFiles(root), []);
});

test('reconversion holds the same late note before annotation and storage', async t => {
  const end = await fixtureEnd(t);
  const { pipeline, calls, catalog, blobs, deps, root } = await harness(t);
  const { record } = await pipeline.generate(ref, recipe);
  // The stored raw manifest now says the audio ends 1 s before the last note.
  const raw = unzipSync(await blobs.get(record.rawChartsKey));
  const manifest = JSON.parse(new TextDecoder().decode(raw[MANIFEST_ENTRY]));
  manifest.sourceDurationSeconds = end - 1 - (manifest.edits?.leadSeconds ?? 0);
  raw[MANIFEST_ENTRY] = strToU8(JSON.stringify(manifest));
  await blobs.put(record.rawChartsKey, zipSync(raw));
  const before = { records: (await catalog.listByMap(ref.provider, ref.mapId)).length, files: await convertedFiles(root), selected: calls.selected };
  const next = createPipeline({ ...deps, converter: { converterVersion: 'fixture-v2', profileHash: 'p' } });
  await assert.rejects(next.generate(ref, recipe), e => /chart failed sanity: .*notes end at/.test(e.message) && e.details?.timingOnly === true);
  assert.deepEqual({ records: (await catalog.listByMap(ref.provider, ref.mapId)).length, files: await convertedFiles(root), selected: calls.selected }, before);
  assert.equal(calls.model, 1);
});
