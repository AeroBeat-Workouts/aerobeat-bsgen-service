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
import { evaluateRow, rollback, runRows } from '../ops/stance-rerepair/rerepair-mixed.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const at = seconds => ({ sourceSeconds: seconds, chartSeconds: seconds, beat: null });
const inputDigest = 'd'.repeat(64), sourceVersionHash = 'e'.repeat(40);
const converter = { converterVersion: 'fixture-v1', profileHash: 'default' };
const mixed = { profile: 'selected-v1', mode: 'mixed', lane: 'off', knees: false };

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
async function baseBundle(mapId) {
  const packages = [];
  for (const difficulty of ['Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus']) {
    const colorNotes = Array.from({ length: 149 }, (_, index) => ({ start: (index + 1) * 2, cell: 0, hand: 'left', direction: 1, angleOffset: 0, sourceIndex: index }));
    const converted = await convertDifficulty({ colorNotes, bombNotes: [], obstacles: [], sliders: [], burstSliders: [] }, {
      difficulty, songToken: 'rerepair', songName: 'SYNTHETIC rerepair', bpm: 120, noteJumpMovementSpeed: 10, noteJumpStartBeatOffset: 1,
      spawnTiming: deriveBeatSaberSpawnTiming(120, 10, 1), sourceProvider: 'synthetic', sourceId: 'rerepair', sourceVersionHash: 'test-v1',
      sourceInfoFormat: 'v2', sourceInfoVersion: '2.1.0', sourceInfoHash: `sha256:${'7'.repeat(64)}`, sourceDifficultyPath: `${difficulty}.dat`,
      sourceBeatmapFormat: 'v3', sourceBeatmapVersion: '3.3.0', sourceDifficultyHash: `sha256:${'7'.repeat(64)}`, notePalette: null });
    const pkg = structuredClone(converted.package); pkg.song.durationSec = 150;
    const checked = await validateAuthoredPackage(pkg);
    packages.push({ difficulty, packageId: pkg.packageId, package: pkg, packageHash: checked.packageHash });
  }
  return { schema: 'aerobeat/generated-converted-charts', version: 1, songFilename: 'song.ogg', packages, rawChartsKey: 'raw/fixture.zip',
    audioManifest: { source: { provider: 'beatsaver', mapId, archiveSha256: inputDigest, sourceVersionHash }, sourceDurationSeconds: 150, edits: { leadSeconds: 0 },
      musicalAnalysis: { schema: 'bsgen.musical-analysis', schemaVersion: 1, algorithmVersion: '1.0.0', timing: { audioLeadInSeconds: 0, beatCount: 0 },
        sections: [30, 56.5, 60, 90, 100].map((seconds, index) => ({ id: `section-${index}`, start: at(seconds), end: at(seconds + 1), strength: 1, confidence: 1, reasons: ['sustained_spectral_band_change'] })),
        drops: [], energy: { bins: Array.from({ length: 15 }, (_, index) => ({ start: at(index * 10), end: at((index + 1) * 10), rmsRelative: [0.2, 0.55, 0.9][Math.max(0, index - 1) % 3], peakRelative: 1 })) } } } };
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

async function family(t, { selection = mixed, edit = prefix, stores = memoryStores(), mapId = 'a7443' } = {}) {
  const recipe = normalizeRecipe({ bsgenVersion: '1.5.3', weightsHash: 'a'.repeat(64), musicalAnalysisVersion: '1.0.0' });
  const ref = { provider: 'beatsaver', mapId };
  const intermediateKey = bsIntermediateKey(recipe, ref, inputDigest);
  // Deployed base keys predate the Flow chord postprocess version.
  const fingerprint = hashValue({ converterVersion: converter.converterVersion, profileHash: converter.profileHash, modes: [] });
  const bundle = await baseBundle(mapId), bytes = gzipSync(JSON.stringify(bundle));
  const base = { chartKey: finalKey(intermediateKey, fingerprint), intermediateKey, converterFingerprint: fingerprint, provider: 'beatsaver', mapId,
    inputDigest, sourceVersionHash, generatorFingerprint: generatorFingerprint(recipe), recipe, bsgenVersion: recipe.bsgenVersion,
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
  return { stores, row, published, current, dir };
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
