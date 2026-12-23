// Offline only. Adapt the paired service's same-job-variants input to a keyed backfill.
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {strToU8, unzipSync, zipSync} from 'fflate';
import {bsIntermediateKey, normalizeRecipe} from '../service/src/domain/identity.js';
import {createLocalBlobStore} from '../service/src/local/blob-store.js';
import {createPermissiveGate} from '../service/src/pipeline/gate.js';
import {createPipeline} from '../service/src/pipeline/generate.js';
import {writeFakePackage} from '../service/test/helpers/fake-package.js';
import {workerProcessOptions} from '../vendor/src/worker-options.js';

// Pin ZIP timestamps so another process recreates the same queued input after a crash.
const zip = files => zipSync(files, {mtime:new Date(2020, 0, 1)});
function sourceArchive() {
  const pcm = Buffer.alloc(44 + 200 * 8000 * 2);
  pcm.write('RIFF'); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8);
  pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(8000, 24); pcm.writeUInt32LE(16000, 28);
  pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36);
  pcm.writeUInt32LE(pcm.length - 44, 40);
  return zip({
    'Info.dat':strToU8(JSON.stringify({songFilename:'original.wav', coverImageFilename:'art.ppm'})),
    'original.wav':pcm,
    'art.ppm':Buffer.concat([Buffer.from('P6\n32 16\n255\n'), Buffer.alloc(32 * 16 * 3, 120)]),
  });
}

const point = s => ({sourceSeconds:s, chartSeconds:s, beat:null});
async function analyzeAudio() {
  return {schema:'bsgen.musical-analysis', schemaVersion:1, algorithmVersion:'1.0.0',
    timing:{audioLeadInSeconds:0, beatCount:0},
    sections:Array.from({length:19}, (_, i) => ({id:`s${i}`, start:point(10 + i * 10), end:point(20 + i * 10),
      strength:1, confidence:1, reasons:['sustained_rms_increase']})),
    drops:[65,105,145,185].map((s, i) => ({id:`d${i}`, ...point(s), strength:1, confidence:1, reasons:['sustained_energy_release']})),
    energy:{bins:Array.from({length:20}, (_, i) => ({start:point(i * 10), end:point((i + 1) * 10),
      rmsRelative:[0.2,0.55,0.9][Math.max(0, i - 1) % 3], peakRelative:1}))}};
}

async function run({outDir}) {
  const packagePath = await writeFakePackage(outDir, 'selected-source');
  const files = unzipSync(await readFile(packagePath));
  const info = JSON.parse(new TextDecoder().decode(files['Info.dat']));
  const maps = info._difficultyBeatmapSets[0]._difficultyBeatmaps;
  for (const name of ['Hard','Expert','ExpertPlus']) {
    const filename = `${name}Standard.dat`;
    files[filename] = files['NormalStandard.dat'];
    maps.push({...maps[1], _difficulty:name, _difficultyRank:maps.length * 2 + 1, _beatmapFilename:filename});
  }
  files['Info.dat'] = strToU8(JSON.stringify(info));
  await writeFile(packagePath, zip(files));
  return {packagePath, log:'', elapsedMs:1, bsgenVersion:'1.5.3'};
}

export async function fixture(root, mapId='a014') {
  const ref = {provider:'beatsaver', mapId};
  const sourceVersionHash = 'a'.repeat(40);
  const recipe = normalizeRecipe({bsgenVersion:'1.5.3', weightsHash:'a'.repeat(64), musicalAnalysisVersion:'1.0.0'});
  const archive = sourceArchive();
  const inputDigest = createHash('sha256').update(archive).digest('hex');
  const path = join(root, 'source.zip');
  await writeFile(path, archive);
  const row = {status:'eligible', id:'job', mapId:ref.mapId, inputDigest, sourceVersionHash,
    intermediateKey:bsIntermediateKey(recipe, ref, inputDigest)};
  const provider = {
    async resolve() { return {ref, archiveDigest:inputDigest, title:'Fixture', sourceVersionHash,
      sourceDownloadUrl:'https://example.invalid/source.zip', sourceVersionVerifiedAt:'2026-12-10T23:00:00.000Z'}; },
    async audio() { return {path, entry:'original.wav', async dispose() {}}; },
  };
  const deps = {workDir:join(root, 'work'), gate:createPermissiveGate(), compute:{analyzeAudio, run},
    converter:{converterVersion:'fixture-v1', profileHash:'p'},
    versions:{stable:{version:recipe.bsgenVersion, weightsHash:recipe.weightsHash}, preview:null, legacy:null}};
  const catalog = {async getChart(key) {
    const records = JSON.parse(await readFile(join(root, 'catalog.json'), 'utf8'));
    return records.find(record => record.chartKey === key) ?? null;
  }};
  return {row, recipe, options:workerProcessOptions({WORKER_POOL:'spark'}), provider, deps, createPipeline,
    blobs:createLocalBlobStore({root:join(root, 'blobs')}), catalog, takedowns:{async get() { return null; }}};
}
