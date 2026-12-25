// SYNTHETIC offline re-repair of published Mixed selections (t7443). In-memory
// stores; the real converter and selected baker make every package.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { convertDifficulty, deriveBeatSaberSpawnTiming, validateAuthoredPackage } from '@aerobeat/web-content-authoring';
import { bsIntermediateKey, chartKey as finalKey, converterFingerprint, generatorFingerprint, hashValue, normalizeRecipe, recipeConverterFingerprint } from '../src/domain/identity.js';
import { bakeVariantBundle, deployedFingerprint, variantHeuristicVersion } from '../src/pipeline/bake-stored-variant.js';
import { selectedMusicalConfiguration } from '../src/pipeline/selected-musical-baker.js';
import { applySelectedMusicalEdits } from '../src/pipeline/selected-musical-edits.js';
import { selectedPresentationSpan } from '../src/pipeline/selected-musical-windows.js';
import { selectedMetadata } from '../src/pipeline/variant-metadata.js';
import { evaluateRow, rollback, runRows, summarize, versionGroup } from '../ops/stance-rerepair/rerepair-mixed.mjs';
import { archiveSource } from '../ops/stance-rerepair/archive-source.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdirSync, writeFileSync as writeFileNow, readdirSync, statSync } from 'node:fs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const at = seconds => ({ sourceSeconds: seconds, chartSeconds: seconds, beat: null });
const inputDigest = 'd'.repeat(64), sourceVersionHash = 'e'.repeat(40);
const converter = { converterVersion: 'fixture-v1', profileHash: 'default' };
const mixed = { profile: 'selected-v1', mode: 'mixed', lane: 'off', knees: false };
const laneMixed = { ...mixed, lane: '90' };

function memoryStores() {
  const charts = new Map(), bodies = new Map();
  return {
    catalog: { async getChart(key) { return structuredClone(charts.get(key) ?? null); },
      async putChart(record) { charts.set(record.chartKey, structuredClone(record)); } },
    blobs: { async get(key) { return bodies.get(key) ?? null; },
      async put(key, body) { bodies.set(key, Uint8Array.from(body)); return { key, bytes: body.byteLength, sha256: sha256(body) }; } },
    takedowns: { async get() { return null; } },
  };
}

// Cuts at 30 s (Boxing), 60 s (Flow) and 90 s (Boxing). The only first-span
// phrase is 56.5 s, which the current baker drops as a pointless switch.
// A shorter `seconds` keeps only the sections that fit; `step` is beats between
// notes (2 beats = 1 s at 120 BPM).
async function baseBundle(mapId, seconds = 150, step = 2) {
  const packages = [];
  for (const difficulty of ['Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus']) {
    const colorNotes = Array.from({ length: Math.floor(seconds * 2 / step) - 1 }, (_, index) => ({ start: (index + 1) * step, cell: 0, hand: 'left', direction: 1, angleOffset: 0, sourceIndex: index }));
    const converted = await convertDifficulty({ colorNotes, bombNotes: [], obstacles: [], sliders: [], burstSliders: [] }, {
      difficulty, songToken: 'rerepair', songName: 'SYNTHETIC rerepair', bpm: 120, noteJumpMovementSpeed: 10, noteJumpStartBeatOffset: 1,
      spawnTiming: deriveBeatSaberSpawnTiming(120, 10, 1), sourceProvider: 'synthetic', sourceId: 'rerepair', sourceVersionHash: 'test-v1',
      sourceInfoFormat: 'v2', sourceInfoVersion: '2.1.0', sourceInfoHash: `sha256:${'7'.repeat(64)}`, sourceDifficultyPath: `${difficulty}.dat`,
      sourceBeatmapFormat: 'v3', sourceBeatmapVersion: '3.3.0', sourceDifficultyHash: `sha256:${'7'.repeat(64)}`, notePalette: null });
    const pkg = structuredClone(converted.package); pkg.song.durationSec = seconds;
    const checked = await validateAuthoredPackage(pkg);
    packages.push({ difficulty, packageId: pkg.packageId, package: pkg, packageHash: checked.packageHash });
  }
  return { schema: 'aerobeat/generated-converted-charts', version: 1, songFilename: 'song.ogg', packages, rawChartsKey: 'raw/fixture.zip',
    audioManifest: { source: { provider: 'beatsaver', mapId, archiveSha256: inputDigest, sourceVersionHash }, sourceDurationSeconds: seconds, edits: { leadSeconds: 0 },
      musicalAnalysis: { schema: 'bsgen.musical-analysis', schemaVersion: 1, algorithmVersion: '1.0.0', timing: { audioLeadInSeconds: 0, beatCount: 0 },
        sections: [30, 56.5, 60, 90, 100].filter(time => time + 1 < seconds).map((time, index) => ({ id: `section-${index}`, start: at(time), end: at(time + 1), strength: 1, confidence: 1, reasons: ['sustained_spectral_band_change'] })),
        drops: [], energy: { bins: Array.from({ length: Math.ceil(seconds / 10) }, (_, index) => ({ start: at(index * 10), end: at((index + 1) * 10), rmsRelative: [0.2, 0.55, 0.9][Math.max(0, index - 1) % 3], peakRelative: 1 })) } } } };
}

// The pre-fix baker kept the pointless switch and removed the Boxing notes under it.
async function prefix(bundle) {
  const old = structuredClone(bundle), [kept] = old.musicalVariants.stanceActions;
  const dropped = { id: 'stance:113', actionType: 'stance_switch', authoredBeat: 113, targetStance: 'right-front', startTimeMs: 56500, endTimeMs: 57500 };
  old.musicalVariants.stanceActions = [dropped, { ...kept, targetStance: 'left-front' }];
  const configuration = selectedMusicalConfiguration(mixed);
  old.packages = await Promise.all(old.packages.map(entry => applySelectedMusicalEdits(entry,
    entry.package.charts.filter(chart => chart.mode === 'boxing').map(chart => ({ chartId: chart.chartId, startMs: 56500, endMs: 57500 })), [],
    beat => selectedPresentationSpan(beat, entry.package, configuration), () => true)));
  for (const entry of old.packages) entry.variantHeuristicVersion = '1.2.14';
  old.variantHeuristicVersion = '1.2.14';
  return old;
}

async function family(t, { selection = mixed, edit = prefix, stores = memoryStores(), mapId = 'a7443', seconds = 150, step = 2 } = {}) {
  const recipe = normalizeRecipe({ bsgenVersion: '1.5.3', weightsHash: 'a'.repeat(64), musicalAnalysisVersion: '1.0.0' });
  const ref = { provider: 'beatsaver', mapId };
  const intermediateKey = bsIntermediateKey(recipe, ref, inputDigest);
  // Deployed base keys predate the Flow chord postprocess version.
  const fingerprint = hashValue({ converterVersion: converter.converterVersion, profileHash: converter.profileHash, modes: [] });
  const bundle = await baseBundle(mapId, seconds, step), bytes = gzipSync(JSON.stringify(bundle));
  const base = { chartKey: finalKey(intermediateKey, fingerprint), intermediateKey, converterFingerprint: fingerprint, provider: 'beatsaver', mapId,
    inputDigest, sourceVersionHash, generatorFingerprint: generatorFingerprint(recipe), recipe, bsgenVersion: recipe.bsgenVersion, converterVersion: converter.converterVersion,
    stars: recipe.stars, modes: recipe.modes, rawChartsKey: bundle.rawChartsKey, packageBlobKey: `converted/${mapId}-base.json.gz`, packageSha256: sha256(bytes) };
  await stores.blobs.put(base.packageBlobKey, bytes);
  await stores.catalog.putChart(base);
  const target = { ...recipe, musicalVariants: selection };
  const current = structuredClone(bundle);
  await bakeVariantBundle(current, target);
  const old = await edit(current);
  const oldBytes = gzipSync(JSON.stringify(old));
  const variantIntermediate = bsIntermediateKey(target, base, inputDigest), cfp = deployedFingerprint(converter, selection);
  const key = finalKey(variantIntermediate, cfp), packageBlobKey = `converted/${key}/${sha256(oldBytes)}.json.gz`;
  await stores.blobs.put(packageBlobKey, oldBytes);
  const published = { ...base, recipe: target, intermediateKey: variantIntermediate, chartKey: key, converterFingerprint: cfp,
    baseChartKey: base.chartKey, basePackageSha256: base.packageSha256, packageBlobKey, manifestBlobKey: packageBlobKey,
    packageSha256: sha256(oldBytes), createdAt: '2026-12-20T00:00:00.000Z', ...selectedMetadata(old, target), variantHeuristicVersion: '1.2.14' };
  await stores.catalog.putChart(published);
  const pin = { provider: 'beatsaver', mapId, sourceVersionHash, chartKey: base.chartKey, packageSha256: base.packageSha256, checkOnly: true };
  const row = { pin, selection, published: { chartKey: key, packageBlobKey, packageSha256: published.packageSha256, variantHeuristicVersion: '1.2.14' } };
  const dir = await mkdtemp(join(tmpdir(), 'stance-rerepair-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return { stores, row, published, current, dir, base, baseBytes: bytes, oldBytes };
}

test('the catalog key ignores the heuristic version', () => {
  const recipe = normalizeRecipe({ bsgenVersion: '1.5.3', weightsHash: 'a'.repeat(64), musicalVariants: mixed });
  // Neither the deployed nor the current fingerprint takes a heuristic version.
  assert.equal(deployedFingerprint({ ...converter, variantHeuristicVersion: '9' }, mixed), deployedFingerprint(converter, mixed));
  assert.equal(recipeConverterFingerprint({ ...converter, variantHeuristicVersion: '9' }, recipe), recipeConverterFingerprint(converter, recipe));
  assert.equal(converterFingerprint({ ...converter, variantHeuristicVersion: '9' }), converterFingerprint(converter));
});

test('skip when the rebake makes no stance change', async t => {
  const { stores, row } = await family(t, { edit: async bundle => bundle });
  const result = await evaluateRow(row, stores);
  assert.equal(result.outcome, 'skip', result.reason);
  assert.equal(result.reason, 'no stance change');
});

test('ready when a pointless stance is dropped and its notes are restored', async t => {
  const { stores, row, current } = await family(t);
  const result = await evaluateRow(row, stores);
  assert.equal(result.outcome, 'ready', result.reason);
  assert.deepEqual(result.dropped, ['stance:113']);
  assert.ok(result.restoredNotes > 0);
  assert.equal(result.packageSha256, sha256(gzipSync(JSON.stringify(current), { level: 9 })));
});

test('held when a published note would be missing', async t => {
  const { stores, row } = await family(t, { edit: async bundle => {
    const old = await prefix(bundle), chart = old.packages[2].package.charts.find(c => c.mode === 'flow');
    chart.beats = [...chart.beats, { ...chart.beats[0], start: chart.beats[0].start + 0.5 }].sort((a, b) => a.start - b.start);
    return old;
  } });
  const result = await evaluateRow(row, stores);
  assert.equal(result.outcome, 'held');
  assert.match(result.reason, /^published .*flow-hard note at beat .* would be missing$/);
});

test('held when the mode plan differs', async t => {
  const { stores, row } = await family(t, { edit: async bundle => {
    const old = await prefix(bundle);
    old.musicalVariants.plans[0].transitions[1].cutTimeMs += 1;
    return old;
  } });
  const result = await evaluateRow(row, stores);
  assert.deepEqual([result.outcome, result.reason], ['held', 'annotation mode plan differs']);
});

test('held when the published record no longer matches the row', async t => {
  const { stores, row } = await family(t);
  const result = await evaluateRow({ ...row, published: { ...row.published, packageSha256: '0'.repeat(64) } }, stores);
  assert.deepEqual([result.outcome, result.reason], ['held', 'published record changed']);
});

async function heldFor(t, change) {
  const { stores, row } = await family(t, { edit: async bundle => { const old = await prefix(bundle); change(old); return old; } });
  return evaluateRow(row, stores);
}

test('held when a new note is outside a dropped stance window', async t => {
  const result = await heldFor(t, old => {
    const chart = old.packages[1].package.charts.find(c => c.mode === 'boxing');
    chart.beats = chart.beats.filter(beat => beat.start !== chart.beats.at(-1).start);
  });
  assert.equal(result.outcome, 'held');
  assert.match(result.reason, /^new .*boxing.* at beat .* is outside a dropped stance window$/);
});

test('held when a kept switch moves', async t => {
  const result = await heldFor(t, old => { old.musicalVariants.stanceActions[1].startTimeMs += 1; });
  assert.deepEqual([result.outcome, result.reason], ['held', 'stance actions are not the published list minus dropped switches']);
});

test('held when a conversion trace differs outside the restored notes', async t => {
  const flow = await heldFor(t, old => { old.packages[0].package.conversionTrace.flow[0].events[0].start += 0.001; });
  assert.deepEqual([flow.outcome, flow.reason], ['held', `package ${flow.reason.split(' ')[1]} fields differ`]);
  const boxing = await heldFor(t, old => { old.packages[0].package.conversionTrace.boxing[0].events[0].reason = 'changed'; });
  assert.equal(boxing.outcome, 'held');
  assert.match(boxing.reason, /^trace .* event at beat .* differs$/);
});

test('publish writes the rollback line before the catalog swap, and rollback restores it', async t => {
  const { stores, row, published, dir } = await family(t);
  const rollbackFile = join(dir, 'rollback.jsonl'), swaps = [];
  const put = stores.catalog.putChart;
  stores.catalog.putChart = async record => {
    const lines = existsSync(rollbackFile) ? readFileSync(rollbackFile, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
    swaps.push(lines.some(line => line.chartKey === record.chartKey && line.next.packageSha256 === record.packageSha256));
    return put(record);
  };
  const [result] = await runRows([row], stores, { publish: true, rollbackFile, maxPerHour: 60 });
  assert.equal(result.outcome, 'published', result.reason);
  assert.deepEqual(swaps, [true]);
  const live = await stores.catalog.getChart(published.chartKey);
  assert.equal(live.packageSha256, result.packageSha256);
  assert.equal(live.variantHeuristicVersion, variantHeuristicVersion);
  assert.notEqual(live.packageBlobKey, published.packageBlobKey);
  // Readers of the old pointer keep their bytes: the old blob is untouched.
  assert.equal(sha256(await stores.blobs.get(published.packageBlobKey)), published.packageSha256);
  assert.equal(JSON.parse(gunzipSync(await stores.blobs.get(live.packageBlobKey))).variantHeuristicVersion, variantHeuristicVersion);
  // A second publish pass finds the row current and writes nothing.
  assert.equal((await runRows([row], stores, { publish: true, rollbackFile, maxPerHour: 60 }))[0].outcome, 'held');
  assert.equal(swaps.length, 1);
  stores.catalog.putChart = put;
  assert.deepEqual((await rollback(rollbackFile, stores)).map(r => r.outcome), ['restored']);
  assert.deepEqual(await stores.catalog.getChart(published.chartKey), published);
  assert.deepEqual((await rollback(rollbackFile, stores)).map(r => r.outcome), ['already restored']);
  assert.equal(JSON.parse(await readFile(rollbackFile, 'utf8')).previous.packageSha256, published.packageSha256);
});

test('publish spaces swaps by the hourly limit and waits while the pause file exists', async t => {
  const { stores, row, dir } = await family(t);
  const { row: other } = await family(t, { stores, mapId: 'b7443' });
  const pauseFile = join(dir, 'pause'), waits = [];
  let clock = 0;
  const { writeFileSync, unlinkSync } = await import('node:fs');
  writeFileSync(pauseFile, '');
  // The pause file is removed on the first poll and set again during the hourly
  // wait; the swap must wait for one more poll before it goes ahead.
  const sleep = async ms => { waits.push(ms); clock += ms;
    if (existsSync(pauseFile)) unlinkSync(pauseFile); else if (ms > 5000) writeFileSync(pauseFile, ''); };
  const rows = [row, row, other];
  const results = await runRows(rows, stores, { publish: true, rollbackFile: join(dir, 'r.jsonl'), maxPerHour: 2, pauseFile, sleep, now: () => clock });
  assert.deepEqual(results.map(r => r.outcome), ['published', 'held', 'published']);
  // A repeated row sees the record it published and is held, not re-swapped.
  assert.equal(results[1].reason, 'published record changed');
  // One pause poll, then the second swap waits out half an hour since the first.
  assert.deepEqual(waits, [5000, 1_800_000, 5000]);
});

// Real GPU folder pins name the job, not the catalog key.
const gpuPin = base => ({ mapId: base.mapId, id: 'job', status: 'eligible', inputDigest: base.inputDigest,
  intermediateKey: base.intermediateKey, sourceVersionHash: base.sourceVersionHash });
// Same layout as the uploader's spool: "<sha>\n<json>" manifest plus <i>.bin.
function writeFolder(root, { pin, records, baseBlobKey, objects }) {
  const dir = join(root, `${pin.mapId}.ready`);
  mkdirSync(dir, { recursive: true });
  objects.forEach(({ body }, i) => writeFileNow(join(dir, `${i}.bin`), body));
  const json = JSON.stringify({ pin, records, previous: records.map(() => null), covers: [], baseBlobKey,
    objects: objects.map(({ key, body }) => ({ key, args: [], sha256: sha256(body) })) });
  writeFileNow(join(dir, 'manifest'), `${createHash('sha256').update(json).digest('hex')}\n${json}`);
  return dir;
}
const snapshot = dir => readdirSync(dir, { recursive: true }).sort().map(name => {
  const path = join(dir, name);
  return statSync(path).isFile() ? `${name}:${sha256(readFileSync(path))}` : name;
});

test('archive copies feed a read-only dry run with GPU and CPU folder shapes', async t => {
  const gpu = await family(t), cpu = await family(t, { mapId: 'b7443', edit: async bundle => bundle });
  const root = join(gpu.dir, 'archive'), blobDir = join(gpu.dir, 'blobs');
  // GPU folder: base record and base blob travel with the variants.
  writeFolder(root, { pin: gpuPin(gpu.base), records: [gpu.base, gpu.published], baseBlobKey: gpu.base.packageBlobKey,
    objects: [{ key: gpu.base.packageBlobKey, body: gpu.baseBytes }, { key: gpu.published.packageBlobKey, body: gpu.oldBytes }] });
  // CPU batch folder: only the pin; the base blob comes from a separate copy.
  writeFolder(root, { pin: cpu.row.pin, records: [cpu.published], baseBlobKey: cpu.base.packageBlobKey,
    objects: [{ key: cpu.published.packageBlobKey, body: cpu.oldBytes }] });
  mkdirSync(join(blobDir, 'converted'), { recursive: true });
  writeFileNow(join(blobDir, cpu.base.packageBlobKey), cpu.baseBytes);
  const before = snapshot(root);
  const { rows, problems, stores } = archiveSource([root], { blobDir });
  assert.deepEqual(problems, []);
  assert.deepEqual(rows.map(row => row.pin.mapId), ['a7443', 'b7443']);
  await assert.rejects(stores.catalog.putChart(gpu.published), /read-only/);
  await assert.rejects(stores.blobs.put('x', Buffer.from('x')), /read-only/);
  const results = await runRows(rows, stores);
  assert.deepEqual(results.map(r => [r.outcome, r.reason]), [['ready', undefined], ['skip', 'no stance change']]);
  const { groups, samples } = summarize(results, rows);
  assert.deepEqual(Object.keys(groups), ['1.2.12+']);
  assert.deepEqual([groups['1.2.12+'].ready, groups['1.2.12+'].skip], [1, 1]);
  assert.deepEqual(samples[0].dropped, ['stance:113']);
  assert.deepEqual(samples[0].stanceBefore.map(a => a.id), ['stance:113', samples[0].stanceAfter[0].id]);
  assert.equal(samples[0].restored.reduce((n, note) => n + note.count, 0), samples[0].restoredNotes);
  // The CLI writes only its report directory; the archive copy is byte-identical.
  const out = join(gpu.dir, 'report');
  await promisify(execFile)(process.execPath, [new URL('../ops/stance-rerepair/rerepair-mixed.mjs', import.meta.url).pathname,
    '--archive', root, '--blob-dir', blobDir, '--out-dir', out]);
  assert.deepEqual(snapshot(root), before);
  assert.deepEqual(readdirSync(out).sort(), ['held.jsonl', 'ready.jsonl', 'results.jsonl', 'samples.jsonl', 'summary.json']);
  const [ready] = readFileSync(join(out, 'ready.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual([ready.pin, ready.published], [rows[0].pin, rows[0].published]);
  const [sample] = readFileSync(join(out, 'samples.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.ok(sample.restoredTimesMs.every(ms => ms >= 56500 - 3000 && ms <= 57500 + 3000), JSON.stringify(sample.restoredSpanMs));
  const summary = JSON.parse(readFileSync(join(out, 'summary.json'), 'utf8'));
  assert.deepEqual([summary.mode, summary.ready, summary.skip, summary.groups['1.2.12+'].rows], ['dry-run', 1, 1, 2]);
  assert.equal(readFileSync(join(out, 'held.jsonl'), 'utf8'), '');
  await assert.rejects(promisify(execFile)(process.execPath, [new URL('../ops/stance-rerepair/rerepair-mixed.mjs', import.meta.url).pathname,
    '--archive', root, '--publish', '--rollback-file', join(out, 'r.jsonl'), '--max-per-hour', '1']), /dry-run only/);
});

test('a corrupted archive manifest is reported, not used', async t => {
  const gpu = await family(t);
  const root = join(gpu.dir, 'archive');
  const dir = writeFolder(root, { pin: gpuPin(gpu.base), records: [gpu.base, gpu.published], baseBlobKey: gpu.base.packageBlobKey,
    objects: [{ key: gpu.base.packageBlobKey, body: gpu.baseBytes }, { key: gpu.published.packageBlobKey, body: gpu.oldBytes }] });
  const manifest = readFileSync(join(dir, 'manifest'));
  manifest[manifest.length - 2] ^= 1;
  writeFileNow(join(dir, 'manifest'), manifest);
  const { rows, problems } = archiveSource([root]);
  assert.deepEqual([rows.length, problems.map(p => p.reason)], [0, ['Archive manifest checksum mismatch']]);
});

test('held rows and reasons are grouped by published heuristic version', () => {
  assert.deepEqual(['1.2.7', '1.2.11', '1.2.12', '1.2.15', '1.2.5'].map(versionGroup), ['1.2.7-1.2.11', '1.2.7-1.2.11', '1.2.12+', '1.2.12+', '<1.2.7']);
  const rows = [{ published: { variantHeuristicVersion: '1.2.11' } }, { published: { variantHeuristicVersion: '1.2.11' } }, { published: { variantHeuristicVersion: '1.2.13' } }];
  const results = [{ outcome: 'held', reason: 'annotation mode plan differs' },
    { outcome: 'held', reason: 'published ab-chart-x-flow-hard note at beat 12.5 would be missing' }, { outcome: 'skip', reason: 'no stance change' }];
  const { groups } = summarize(results, rows);
  assert.deepEqual(groups['1.2.7-1.2.11'].reasons, { 'held: annotation mode plan differs': 1, 'held: published <chart> note at beat <n> would be missing': 1 });
  assert.deepEqual([groups['1.2.7-1.2.11'].held, groups['1.2.12+'].skip], [2, 1]);
});

test('archive source keeps the newest folder per song and rejects a pin that is not its base', async t => {
  const gpu = await family(t);
  const objects = [{ key: gpu.base.packageBlobKey, body: gpu.baseBytes }, { key: gpu.published.packageBlobKey, body: gpu.oldBytes }];
  const older = join(gpu.dir, 'a'), newer = join(gpu.dir, 'b'), wrong = join(gpu.dir, 'c');
  writeFolder(older, { pin: gpuPin(gpu.base), records: [gpu.base, { ...gpu.published, createdAt: '2026-12-01T00:00:00.000Z' }], baseBlobKey: gpu.base.packageBlobKey, objects });
  writeFolder(newer, { pin: gpuPin(gpu.base), records: [gpu.base, gpu.published], baseBlobKey: gpu.base.packageBlobKey, objects });
  const kept = archiveSource([older, newer]);
  assert.deepEqual([kept.rows.length, kept.rows[0].folder, kept.problems.map(p => p.reason)], [1, join(newer, 'a7443.ready'), [`superseded by ${join(newer, 'a7443.ready')}`]]);
  assert.equal(archiveSource([newer, newer]).problems.length, 0);
  writeFolder(wrong, { pin: { ...gpuPin(gpu.base), inputDigest: 'f'.repeat(64) }, records: [gpu.base, gpu.published], baseBlobKey: gpu.base.packageBlobKey, objects });
  assert.deepEqual(archiveSource([wrong]).problems.map(p => p.reason), ['manifest pin is not the base']);
  const cli = new URL('../ops/stance-rerepair/rerepair-mixed.mjs', import.meta.url).pathname;
  await assert.rejects(promisify(execFile)(process.execPath, [cli, '--archive', newer, '--out-dir', join(newer, '..report')]), /outside the archive/);
});

test('a CPU archive with no base blob copy is held as no base', async t => {
  const cpu = await family(t, { mapId: 'c7443' });
  const root = join(cpu.dir, 'archive');
  writeFolder(root, { pin: cpu.row.pin, records: [cpu.published], baseBlobKey: cpu.base.packageBlobKey,
    objects: [{ key: cpu.published.packageBlobKey, body: cpu.oldBytes }] });
  const { rows, stores } = archiveSource([root]);
  const [result] = await runRows(rows, stores);
  assert.deepEqual([result.outcome, result.reason], ['held', 'no base']);
});

// Lane-on Mixed (cg6at): the published package had the first lane turn 0.5 s
// earlier, and none of the notes the current turn window touches. The gate's lane
// windows run from each transition's cueTimeMs to cutTimeMs + 1000. The 56.5 s and
// 100 s Boxing sections carry the turns; a note every beat keeps the four-target
// lane warning of the cg6at converter satisfied once it lands here too.
const lanePlanOf = bundle => bundle.musicalVariants.plans.find(plan => plan.variant === 'lane-turns');
const laneSpans = bundle => lanePlanOf(bundle).transitions.map(cut => ({ startMs: cut.cueTimeMs, endMs: cut.cutTimeMs + 1000 }));
const meets = (span, windows) => windows.some(window => span.startMs <= window.endMs && window.startMs <= span.endMs);
function moveFirstLaneTurn(old) {
  const configuration = selectedMusicalConfiguration(laneMixed), [window] = laneSpans(old);
  const [cut] = lanePlanOf(old).transitions;
  cut.cueTimeMs -= 500; cut.cutTimeMs -= 500;
  let changed = 0;
  for (const entry of old.packages) {
    for (const chart of entry.package.charts) {
      const beats = chart.beats.filter(beat => !meets(selectedPresentationSpan(beat, entry.package, configuration), [window]));
      changed += chart.beats.length - beats.length;
      chart.beats = beats;
    }
  }
  return changed;
}
const laneFamily = (t, change = () => {}) => family(t, { selection: laneMixed, step: 1, edit: async bundle => {
  const old = structuredClone(bundle);
  assert.ok(moveFirstLaneTurn(old) > 0, 'the moved turn window holds notes');
  change(old);
  return old;
} });

test('ready when only the lane plan moved and notes changed only inside the lane windows', async t => {
  const { stores, row, current, published } = await laneFamily(t);
  assert.equal(lanePlanOf(current).transitions.length >= 2, true);
  const result = await evaluateRow(row, stores);
  assert.equal(result.outcome, 'ready', result.reason);
  assert.equal(result.reason, 'lane plan changed');
  assert.deepEqual(result.dropped, []);
  assert.equal(result.restoredNotes, 0);
  assert.ok(result.laneNotes > 0);
  assert.deepEqual([result.laneTurnsBefore, result.laneTurnsAfter], [lanePlanOf(current).transitions.length, lanePlanOf(current).transitions.length]);
  assert.deepEqual([result.laneChangesAvailableBefore, result.laneChangesAvailableAfter], [published.laneChangesAvailable, true]);
});

test('held when lanes moved but a note outside every lane or stance window changed', async t => {
  const { stores, row } = await laneFamily(t, old => {
    // The first Flow note plays within seconds of the start, before any lane window.
    const chart = old.packages[2].package.charts.find(c => c.mode === 'flow');
    chart.beats = chart.beats.slice(1);
  });
  const result = await evaluateRow(row, stores);
  assert.equal(result.outcome, 'held');
  assert.match(result.reason, /^new .*flow.* at beat .* is outside a dropped stance window$/);
});

test('held when lanes moved and the mode plan also differs', async t => {
  const { stores, row } = await laneFamily(t, old => { old.musicalVariants.plans.find(plan => plan.variant === 'mixed').transitions[1].cutTimeMs += 1; });
  const result = await evaluateRow(row, stores);
  assert.deepEqual([result.outcome, result.reason], ['held', 'annotation mode plan differs']);
});

test('ready when lanes became unavailable, and publish writes laneChangesAvailable=false and the message', async t => {
  // A 20 s song: the current baker marks mode switches and lanes too short. The
  // published package still carried two lane turns.
  const { stores, row, current, published, dir } = await family(t, { selection: laneMixed, seconds: 20, edit: async bundle => {
    const old = structuredClone(bundle);
    lanePlanOf(old).transitions = [5000, 12000].map((cutTimeMs, index) => ({ id: `lane-turns:section:old-${index}`, sourceCandidateId: `old-${index}`,
      sourceCandidateKind: 'section', cueTimeMs: cutTimeMs - 3000, cutTimeMs, authoredBeat: cutTimeMs / 500,
      state: index ? { clockPosition: 12, headingDegrees: 0 } : { clockPosition: 1, headingDegrees: 30 } }));
    return old;
  } });
  assert.deepEqual(lanePlanOf(current).transitions, []);
  assert.equal(published.laneChangesAvailable, true);
  const result = await evaluateRow(row, stores);
  assert.equal(result.outcome, 'ready', result.reason);
  assert.equal(result.reason, 'lane plan changed, lanes unavailable');
  assert.deepEqual([result.laneTurnsBefore, result.laneTurnsAfter, result.laneChangesAvailableBefore, result.laneChangesAvailableAfter], [2, 0, true, false]);
  const [publishedResult] = await runRows([row], stores, { publish: true, rollbackFile: join(dir, 'r.jsonl'), maxPerHour: 60 });
  assert.equal(publishedResult.outcome, 'published', publishedResult.reason);
  const live = await stores.catalog.getChart(published.chartKey);
  const expected = selectedMetadata(current, { musicalVariants: laneMixed });
  assert.equal(live.laneChangesAvailable, false);
  assert.equal(live.message, expected.message);
  assert.match(live.message, /lane changes/);
  assert.notEqual(live.message, published.message);
  assert.deepEqual(omitKeys(live, ['packageBlobKey', 'manifestBlobKey', 'packageSha256', 'createdAt', 'variantHeuristicVersion', 'laneChangesAvailable', 'message']),
    omitKeys(published, ['packageBlobKey', 'manifestBlobKey', 'packageSha256', 'createdAt', 'variantHeuristicVersion', 'laneChangesAvailable', 'message']));
});

const omitKeys = (value, keys) => Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
