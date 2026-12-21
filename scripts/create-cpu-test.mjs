// Run with local models and Python: BSGEN_MODELS=/local/v1.5 PYTHON=/venv/bin/python \
//   NODE_OPTIONS='--preserve-symlinks --preserve-symlinks-main' node scripts/create-cpu-test.mjs
// Test only: production compute deliberately refuses CPU. Never use its cache or queue.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { createApi } from '../src/api/handler.js';
import { createMusic } from '../src/domain/music.js';
import { createLocalBlobStore } from '../src/local/blob-store.js';
import { createLocalQueueStore } from '../src/local/queue-store.js';
import { createLocalCatalogStore } from '../src/local/catalog-store.js';
import { createLocalPrivateFiles } from '../src/local/private-files.js';
import { createLocalComputeRunner } from '../src/local/compute-runner.js';
import { createLocalPickStore, createLocalSettingsStore, createLocalSocialStore } from '../src/local/settings-picks.js';
import { createLibraryUploadProvider } from '../src/providers/library-upload.js';
import { createPipeline } from '../src/pipeline/generate.js';
import { createAeroBeatGate } from '../src/pipeline/beatsaver-gate.js';
import { sha256 } from '../src/pipeline/manifest.js';

const run = promisify(execFile);
const bsgenRoot = resolve(import.meta.dirname, '../../gambit-bsgen');
const vendorRepoPath = resolve(import.meta.dirname, '../node_modules/@aerobeat/web-vendor-beatsaver');
const python = process.env.PYTHON || 'python3';
const weightsDir = process.env.BSGEN_MODELS && resolve(process.env.BSGEN_MODELS);
const compute = createLocalComputeRunner({ bsgenRoot, python, weightsDir, device: 'cpu' });
const stable = { version: await compute.version(), weightsHash: await compute.weightsHash() };
const root = await mkdtemp('/tmp/create-cpu-');
const blobs = createLocalBlobStore({ root: join(root, 'blobs') });
const queue = createLocalQueueStore({ root: join(root, 'queue') });
const origin = () => `http://127.0.0.1:${server.address().port}`;
const files = createLocalPrivateFiles({ blobs, origin });
const server = createServer(files.handle);

// Only the inference entry point differs from the normal pipeline.
async function generate({ audioPath, stars, seed, format, outDir, bpmOverride, offsetMs }) {
  const args = ['-B', 'scripts/generate.py', '--device', 'cpu', '--audio', audioPath,
    '--stars', ...stars.map(String), '--seed', String(seed), '--format', format, '--out', outDir];
  if (bpmOverride != null) args.push('--bpm', String(bpmOverride));
  if (offsetMs) args.push('--offset-ms', String(offsetMs));
  const start = Date.now();
  const { stdout } = await run(python, args, { cwd: bsgenRoot, maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, BSGEN_MODELS: weightsDir, HF_HUB_OFFLINE: '1', CUDA_VISIBLE_DEVICES: '',
      PYTHONPATH: bsgenRoot, XDG_CACHE_HOME: root, NUMBA_CACHE_DIR: root, TMPDIR: root } });
  const zips = (await readdir(outDir)).filter(name => name.endsWith('.zip'));
  assert.equal(zips.length, 1);
  return { packagePath: join(outDir, zips[0]), log: stdout, elapsedMs: Date.now() - start, bsgenVersion: stable.version };
}

try {
  const pipeline = createPipeline({ blobs, queue, catalog: createLocalCatalogStore({ root }),
    providers: { upload: createLibraryUploadProvider({ blobs }) }, compute: { ...compute, run: generate },
    gate: createAeroBeatGate({ vendorRepoPath }), workDir: join(root, 'work'),
    converter: { converterVersion: 'create-cpu-test', profileHash: 'default' }, versions: { stable } });
  const picks = createLocalPickStore({ root }), settings = createLocalSettingsStore({ root });
  const music = createMusic({ blobs, files, pipeline, picks, settings, social: createLocalSocialStore({ root }) });
  const api = createApi({ pipeline, music, picks, settings,
    resolveIdentity: async token => token === 'local' ? { subject: 'local', tier: 'paid', verified: true } : null });
  async function call(method, path, body, expected = 200) {
    const response = await api.handle({ method, path, body, headers: { authorization: 'Bearer local' } });
    if (response.status !== expected) throw Error(`${path}: ${response.status} ${JSON.stringify(response.body)}`);
    return response.body;
  }
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { stdout: audio } = await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
    'aevalsrc=(sin(2*PI*110*t)+sin(2*PI*440*t))*0.4*exp(-10*mod(t\\,0.5)):d=60',
    '-c:a', 'libvorbis', '-f', 'ogg', '-'], { encoding: 'buffer' });
  const sha = sha256(audio);
  const grant = await call('POST', '/v1/music/uploads', { sha256: sha, bytes: audio.length,
    ext: 'ogg', title: 'Synthetic pulse', attest: true }, 201);
  assert.equal(new URL(grant.uploadUrl).origin, origin());
  assert.equal((await fetch(grant.uploadUrl, { method: 'PUT', headers: grant.headers, body: audio, redirect: 'error' })).status, 200);
  assert.equal((await call('POST', `/v1/music/uploads/${sha}/complete`)).state, 'generating');
  // Exercise retry by failing the first local lease before any inference.
  const first = await queue.claim({ leaseMs: 60000 });
  await queue.fail(first.id, first.leaseId, 'local retry test');
  const song = async () => (await call('GET', '/v1/music')).songs[0];
  assert.equal((await song()).state, 'failed');
  assert.equal((await call('POST', `/v1/music/${sha}/retry`)).state, 'generating');
  console.log('Upload and retry queued:', sha);
  const job = await pipeline.processNext({ leaseMs: 60000 });
  if (!job?.ok) throw Error(job ? (await pipeline.jobStatus(job.jobId)).error : 'No retry queued');
  assert.equal((await song()).state, 'ready');
  const path = `/v1/maps/upload/${sha}`;
  const meta = await call('GET', path);
  const bytes = await call('GET', `${path}/package`);
  assert.equal(meta.chartKey, job.record.chartKey);
  // The digest covers the stored gzip, not the decoded, score-annotated response.
  assert.equal(meta.packageSha256, sha256(await blobs.get(job.record.packageBlobKey)));
  const { audioManifest, packages } = JSON.parse(Buffer.from(bytes).toString());
  assert.equal(audioManifest.source.mapId, sha);
  assert.equal(audioManifest.verify.sha256, sha);
  assert.ok(packages.length);
  for (const { scoreMetadata } of packages) {
    for (const mode of [scoreMetadata, scoreMetadata.boxing]) {
      for (const counts of [mode.camera, mode.xr]) {
        assert.ok(counts.forward > 0 && counts.selected > 0);
        assert.equal(counts.forward, counts.forwardMs.length);
        assert.equal(counts.selected, counts.selectedMs.length);
      }
    }
  }
  console.log('CPU package verified:', meta.chartKey, meta.packageSha256, packages.map(p => p.package.packageId));
} finally {
  server.close();
  await rm(root, { recursive: true, force: true });
}
