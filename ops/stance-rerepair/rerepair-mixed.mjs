#!/usr/bin/env node
// Re-repair already converted Mixed selections with the current stance fix
// (t7443, GH #2288). Offline and CPU only: rebake one selection from its stored
// base, compare it with the published package, and publish only when the sole
// change is dropped stance switches and their restored notes.
//
// Dry run (default; reads only, writes only to --out-dir):
//   node ops/stance-rerepair/rerepair-mixed.mjs --archive <copy of archive dir or .ready folder> [--archive ...]
//     [--blob-dir <read-only base blob copy>] --out-dir <dir>
//   node ops/stance-rerepair/rerepair-mixed.mjs --input rows.jsonl (--stores stores.mjs | --local-root dir) --out-dir <dir>
// Publish and rollback (live stores only, never from archive copies):
//   ... --input rows.jsonl --stores stores.mjs --publish --rollback-file out.jsonl --max-per-hour N [--pause-file path]
//   ... --stores stores.mjs --rollback out.jsonl
//
// Each input row: { pin: <prepareStoredFamily pin>, selection: <selected-v1 Mixed>,
//   published: { chartKey, packageBlobKey, packageSha256, variantHeuristicVersion } }.
// --archive builds those rows from archived spool folders instead (archive-source.mjs).
// --stores names a module whose default export resolves { catalog, blobs, takedowns };
// --publish requires takedowns. The operator wires those stores; this tool
// handles no credentials. Run it under systemd-run with its own MemoryMax.
//
// --out-dir receives results.jsonl (every row), held.jsonl (held rows only),
// ready.jsonl (ready rows as publish --input), samples.jsonl (5 ready diffs: stance before/after and restored notes) and
// summary.json (counts and reasons by published heuristic version group).
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { bsIntermediateKey, canonicalJson, chartKey as finalKey } from '../../src/domain/identity.js';
import { normalizeSelectedMusicalProfile } from '../../src/domain/selected-musical-profile.js';
import { bakeVariantBundle, loadStoredBase, variantHeuristicVersion } from '../../src/pipeline/bake-stored-variant.js';
import { selectedMusicalConfiguration } from '../../src/pipeline/selected-musical-baker.js';
import { selectedPresentationSpan } from '../../src/pipeline/selected-musical-windows.js';
import { selectedMetadata } from '../../src/pipeline/variant-metadata.js';
import { assertPublicPin } from '../../src/pipeline/stored-family.js';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const same = (a, b) => canonicalJson(a) === canonicalJson(b);
const omit = (value, keys) => Object.fromEntries(Object.entries(value ?? {}).filter(([key]) => !keys.includes(key)));
const tags = ['variantHeuristicVersion'];
const metadataKeys = ['selectedMusicalProfile', 'kneeStrikesAvailable', 'modeSwitchesAvailable', 'laneChangesAvailable', 'message'];
const internal = Symbol('ready payload');
const editReason = 'selected-v1 derived song-modifier choreography';
const planName = { mixed: 'mode plan', 'lane-turns': 'lane plan' };

/** Classify one row as skip, held (with reason) or ready. Never writes. */
export async function evaluateRow(row, { catalog, blobs }) {
  const started = performance.now();
  const out = { mapId: row?.pin?.mapId, chartKey: row?.published?.chartKey, selection: row?.selection };
  const done = (outcome, fields) => ({ ...out, outcome, ...fields, ms: Math.round(performance.now() - started) });
  const held = reason => done('held', { reason });
  try {
    const { pin, published: claimed } = row;
    assertPublicPin(pin);
    const selection = normalizeSelectedMusicalProfile(row.selection);
    if (selection.mode !== 'mixed') return held('not a Mixed selection');
    // Same base checks as repairStoredFamily. The deployed key formula may be
    // older than this code, so the record must reproduce its own stored key.
    // A CPU-made archive that never carried its base blob cannot be rebaked.
    const stored = await catalog.getChart(pin.chartKey);
    if (stored?.packageBlobKey && await blobs.get(stored.packageBlobKey) === null) return held('no base');
    const { base, recipe, bundle } = await loadStoredBase({ catalog, blobs, pin, storedIdentity: true });
    const record = await catalog.getChart(claimed.chartKey);
    if (!record || record.chartKey !== claimed.chartKey || record.packageSha256 !== claimed.packageSha256 ||
        record.packageBlobKey !== claimed.packageBlobKey || record.variantHeuristicVersion !== claimed.variantHeuristicVersion)
      return held('published record changed');
    const target = { ...recipe, musicalVariants: selection };
    if (record.mapId !== pin.mapId || record.baseChartKey !== base.chartKey || record.basePackageSha256 !== base.packageSha256 ||
        !same(record.selectedMusicalProfile, selection))
      return held('published record is not this base selection');
    // (d) The key comes from recipe, source and converter fingerprint only. The
    // heuristic version is not an input, so the rebake keeps the same catalog key.
    const intermediateKey = bsIntermediateKey(target, base, base.inputDigest);
    if (record.intermediateKey !== intermediateKey || finalKey(intermediateKey, record.converterFingerprint) !== record.chartKey)
      return held('catalog key does not derive from this base and selection');
    if (record.variantHeuristicVersion === variantHeuristicVersion) return done('skip', { reason: 'already current' });
    const bytes = await blobs.get(record.packageBlobKey);
    if (!bytes || sha256(bytes) !== record.packageSha256) return held('published package digest mismatch');
    const old = JSON.parse(gunzipSync(bytes));
    // The same bake stageVariant uploads, from the unmodified stored base.
    const output = await bakeVariantBundle(bundle, target);
    const next = bundle;

    // (a) Only whole switches may go. Kept ones keep id and time; only the
    // stance side may re-alternate.
    const before = old.musicalVariants?.stanceActions ?? [], after = next.musicalVariants?.stanceActions ?? [];
    if (same(before, after)) return done('skip', { reason: 'no stance change' });
    const fixed = action => omit(action, ['targetStance']);
    const dropped = [];
    let kept = 0;
    for (const action of before) {
      if (kept < after.length && same(fixed(action), fixed(after[kept]))) kept++;
      else dropped.push(action);
    }
    if (kept !== after.length || !dropped.length) return held('stance actions are not the published list minus dropped switches');

    // (c) Everything else in the annotations is unchanged. Package hashes
    // necessarily change with restored notes.
    const annotation = value => ({ ...omit(value, ['stanceActions', 'chartBindings', 'plans']),
      chartBindings: value?.chartBindings?.map(binding => omit(binding, ['packageHash'])) });
    const plans = value => value?.plans ?? [];
    if (plans(old.musicalVariants).length !== plans(next.musicalVariants).length) return held('annotation plans differ');
    for (const [index, plan] of plans(old.musicalVariants).entries()) {
      if (!same(plan, plans(next.musicalVariants)[index])) return held(`annotation ${planName[plan.variant] ?? `${plan.variant} plan`} differs`);
    }
    const a = annotation(old.musicalVariants), b = annotation(next.musicalVariants);
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!same(a[key], b[key])) return held(`annotation ${key} differs`);
    }
    if (!same(omit(old, [...tags, 'packages', 'musicalVariants']), omit(next, [...tags, 'packages', 'musicalVariants'])))
      return held('bundle fields differ');

    // (b) Every published note survives exactly. A new note is allowed only
    // where a dropped switch's window had removed it from a Boxing chart.
    const configuration = selectedMusicalConfiguration(selection);
    let restoredNotes = 0;
    const restored = [];
    if (old.packages.length !== next.packages.length) return held('package list differs');
    for (const [index, entry] of old.packages.entries()) {
      const fresh = next.packages[index];
      if (entry.packageId !== fresh.packageId || entry.difficulty !== fresh.difficulty) return held('package list differs');
      if (!same(omit(entry, [...tags, 'package', 'packageHash']), omit(fresh, [...tags, 'package', 'packageHash'])) ||
          !same(omit(entry.package, ['charts', 'conversionTrace']), omit(fresh.package, ['charts', 'conversionTrace'])) ||
          !same(omit(entry.package.conversionTrace, ['boxing']), omit(fresh.package.conversionTrace, ['boxing'])))
        return held(`package ${entry.packageId} fields differ`);
      // A Boxing trace may only turn this edit's drops back into emits, one
      // per restored note. Everything else in the trace is unchanged.
      const restoredEvents = new Map();
      const oldTraces = entry.package.conversionTrace?.boxing ?? [], newTraces = fresh.package.conversionTrace?.boxing ?? [];
      if (oldTraces.length !== newTraces.length) return held(`package ${entry.packageId} trace differs`);
      for (const [traceIndex, trace] of oldTraces.entries()) {
        const now = newTraces[traceIndex];
        if (!same(omit(trace, ['events', 'contentHash']), omit(now, ['events', 'contentHash'])) || trace.events.length !== now.events.length)
          return held(`trace ${trace.chartId} differs`);
        let restored = 0;
        for (const [eventIndex, event] of trace.events.entries()) {
          const update = now.events[eventIndex];
          if (same(event, update)) continue;
          if (event.action !== 'drop' || event.reason !== editReason || update.action !== 'emit' || update.start !== event.start ||
              !same(update.sourceEventIds ?? [], event.sourceEventIds ?? [])) return held(`trace ${trace.chartId} event at beat ${event.start} differs`);
          restored++;
        }
        restoredEvents.set(trace.chartId, restored);
      }
      if (!same(entry.package.charts.map(chart => chart.chartId), fresh.package.charts.map(chart => chart.chartId)))
        return held(`package ${entry.packageId} charts differ`);
      for (const [chartIndex, chart] of entry.package.charts.entries()) {
        const now = fresh.package.charts[chartIndex];
        if (!same(omit(chart, ['beats', 'contentHash', 'prototype']), omit(now, ['beats', 'contentHash', 'prototype'])) ||
            !same(omit(chart.prototype, ['contentHash']), omit(now.prototype, ['contentHash'])))
          return held(`chart ${chart.chartId} fields differ`);
        const counts = new Map();
        let added = 0;
        for (const beat of now.beats) counts.set(canonicalJson(beat), (counts.get(canonicalJson(beat)) ?? 0) + 1);
        for (const beat of chart.beats) {
          const key = canonicalJson(beat), count = counts.get(key);
          if (!count) return held(`published ${chart.chartId} ${beat.type} at beat ${beat.start} would be missing`);
          counts.set(key, count - 1);
        }
        for (const [key, count] of counts) {
          if (!count) continue;
          const beat = JSON.parse(key), span = selectedPresentationSpan(beat, fresh.package, configuration);
          if (chart.mode !== 'boxing' || !dropped.some(action => span.startMs <= action.endTimeMs && action.startTimeMs <= span.endMs))
            return held(`new ${chart.chartId} ${beat.type} at beat ${beat.start} is outside a dropped stance window`);
          restoredNotes += count;
          added += count;
          restored.push({ difficulty: entry.difficulty, chartId: chart.chartId, type: beat.type, beat: beat.start,
            timeMs: Math.round(createAuthoredBeatToTimelineMs(fresh.package.song.timing)(beat.start)), count });
        }
        if (chart.mode === 'boxing' && (restoredEvents.get(chart.chartId) ?? 0) !== added)
          return held(`trace ${chart.chartId} restores ${restoredEvents.get(chart.chartId) ?? 0} events for ${added} notes`);
      }
    }
    const metadata = selectedMetadata(next, target);
    for (const key of metadataKeys) if (!same(record[key], metadata[key])) return held(`record ${key} would change`);
    return done('ready', { dropped: dropped.map(action => action.id), restoredNotes, packageSha256: sha256(output),
      previousSha256: record.packageSha256, [internal]: { output, record, sample: { stanceBefore: before, stanceAfter: after, restored } } });
  } catch (error) {
    return held(error.message);
  }
}

function appendLine(file, value) {
  const fd = openSync(file, 'a');
  try { writeSync(fd, `${JSON.stringify(value)}\n`); fsyncSync(fd); } finally { closeSync(fd); }
}

/** Upload, read back, save the rollback line, then swap the catalog pointer. */
async function publishReady(result, row, { catalog, blobs, takedowns }, rollbackFile) {
  const { output, record } = result[internal];
  const packageBlobKey = `converted/${record.chartKey}/${result.packageSha256}.json.gz`;
  const stored = await blobs.put(packageBlobKey, output);
  if (stored.sha256 !== result.packageSha256) throw new Error('Variant upload digest mismatch');
  const body = await blobs.get(packageBlobKey);
  if (!body || sha256(body) !== result.packageSha256) throw new Error('Variant readback mismatch');
  const held = reason => ({ ...result, outcome: 'held', reason });
  if (await takedowns.get('beatsaver', row.pin.mapId)) return held('taken down');
  const base = await catalog.getChart(row.pin.chartKey);
  if (base?.packageSha256 !== row.pin.packageSha256 || base.sourceVersionHash !== row.pin.sourceVersionHash) return held('base changed during run');
  const previous = await catalog.getChart(record.chartKey);
  if (!same(previous, record)) return held('published record changed during run');
  const next = { ...previous, packageBlobKey, manifestBlobKey: packageBlobKey, packageSha256: result.packageSha256,
    createdAt: new Date().toISOString(), variantHeuristicVersion };
  // The rollback line is durable before the pointer moves.
  appendLine(rollbackFile, { chartKey: record.chartKey, previous, next: { packageBlobKey, packageSha256: result.packageSha256 } });
  await catalog.putChart(next);
  if ((await catalog.getChart(record.chartKey))?.packageSha256 !== result.packageSha256) throw new Error('Catalog swap readback mismatch');
  return { ...result, outcome: 'published' };
}

/** Dry-run or publish every row in order. Publishing stops on a write error. */
export async function runRows(rows, stores, { publish = false, rollbackFile, maxPerHour, pauseFile, log = () => {}, sampleLimit = 5,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), now = () => Date.now() } = {}) {
  if (publish && (!rollbackFile || !(maxPerHour > 0))) throw new Error('--publish needs --rollback-file and --max-per-hour');
  if (publish && typeof stores.takedowns?.get !== 'function') throw new Error('--publish needs a takedowns store');
  const paused = async () => { while (pauseFile && existsSync(pauseFile)) await sleep(5000); };
  const results = [];
  let lastPublish = -Infinity, samples = 0;
  for (const row of rows) {
    await paused();
    let result = await evaluateRow(row, stores);
    if (publish && result.outcome === 'ready') {
      const wait = lastPublish + 3_600_000 / maxPerHour - now();
      if (wait > 0) await sleep(wait);
      // An operator may pause during the wait. publishReady rechecks the records.
      await paused();
      result = await publishReady(result, row, stores, rollbackFile);
      if (result.outcome === 'published') lastPublish = now();
    }
    // Keep only the first few samples; never hold every rebaked package in memory.
    if (result[internal]) result[internal] = samples < sampleLimit ? (samples++, { sample: result[internal].sample }) : undefined;
    results.push(result);
    log(result);
  }
  return results;
}

/** Restore saved records, newest first. Never overwrites a record changed since. */
export async function rollback(file, { catalog }, { log = () => {} } = {}) {
  const entries = readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)).reverse();
  const results = [];
  for (const { chartKey, previous, next } of entries) {
    const current = await catalog.getChart(chartKey);
    let outcome;
    if (current?.packageSha256 === next.packageSha256 && current.packageBlobKey === next.packageBlobKey) {
      await catalog.putChart(previous);
      if ((await catalog.getChart(chartKey))?.packageSha256 !== previous.packageSha256) throw new Error('Rollback readback mismatch');
      outcome = 'restored';
    } else outcome = current?.packageSha256 === previous.packageSha256 ? 'already restored' : 'held: changed since publish';
    const result = { chartKey, outcome, packageSha256: previous.packageSha256 };
    results.push(result);
    log(result);
  }
  return results;
}

// Published heuristic groups fcb asked for: pre-1.2.12 cases go to review.
export function versionGroup(version) {
  const [major, minor, patch] = String(version).split('.').map(Number);
  if (major !== 1 || minor !== 2 || !Number.isInteger(patch)) return `other ${version}`;
  return patch >= 12 ? '1.2.12+' : patch >= 7 ? '1.2.7-1.2.11' : '<1.2.7';
}

// Group reasons by kind, not by chart, package, blob or beat.
export const reasonKind = result => `${result.outcome}: ${result.reason.replace(/ab-chart-\S+/g, '<chart>').replace(/ab-songpkg-\S+/g, '<package>')
  .replace(/(converted|raw|playlist-covers)\/\S+/g, '<blob>').replace(/beat -?[\d.]+/g, 'beat <n>').replace(/\d+ events for \d+/g, '<n> events for <m>')}`;

/** Counts and reasons per published version group, plus up to five ready diffs. */
export function summarize(results, rows, { samples = 5 } = {}) {
  const groups = {}, picked = [];
  for (const [index, result] of results.entries()) {
    const version = rows[index].published?.variantHeuristicVersion;
    const group = groups[versionGroup(version)] ??= { rows: 0, ready: 0, skip: 0, held: 0, published: 0, versions: {}, reasons: {} };
    group.rows++;
    group[result.outcome] = (group[result.outcome] ?? 0) + 1;
    group.versions[version] = (group.versions[version] ?? 0) + 1;
    if (result.reason) {
      const kind = reasonKind(result);
      group.reasons[kind] = (group.reasons[kind] ?? 0) + 1;
    }
    if (result[internal]?.sample && picked.length < samples) {
      const { stanceBefore, stanceAfter, restored } = result[internal].sample;
      const times = [...new Set(restored.map(note => note.timeMs))].sort((a, b) => a - b);
      picked.push({ mapId: result.mapId, chartKey: result.chartKey, selection: result.selection, publishedVersion: version,
        dropped: result.dropped, stanceBefore, stanceAfter, restoredNotes: result.restoredNotes,
        restoredSpanMs: times.length ? [times[0], times.at(-1)] : [], restoredTimesMs: times, restored });
    }
  }
  return { groups, samples: picked };
}

function writeReport(outDir, rows, results, extra) {
  mkdirSync(outDir, { recursive: true });
  const lines = values => values.map(value => `${JSON.stringify(value)}\n`).join('');
  const { groups, samples } = summarize(results, rows);
  const clean = results.map(({ [internal]: _, ...result }, index) => ({ ...result, publishedVersion: rows[index].published?.variantHeuristicVersion,
    ...(rows[index].folder ? { folder: rows[index].folder } : {}) }));
  writeFileSync(join(outDir, 'results.jsonl'), lines(clean));
  writeFileSync(join(outDir, 'held.jsonl'), lines(clean.filter(result => result.outcome === 'held')));
  // The publish step's --input: the same row shape, for ready rows only. Its
  // own evaluation reruns every gate against the live record before a swap.
  writeFileSync(join(outDir, 'ready.jsonl'), lines(results.flatMap((result, index) => result.outcome !== 'ready' ? [] : [{
    pin: rows[index].pin, selection: rows[index].selection, published: rows[index].published,
    dryRun: { packageSha256: result.packageSha256, dropped: result.dropped, restoredNotes: result.restoredNotes } }])));
  writeFileSync(join(outDir, 'samples.jsonl'), lines(samples));
  const summary = { heuristic: variantHeuristicVersion, rows: results.length, groups, ...extra };
  writeFileSync(join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  return summary;
}

async function main(argv) {
  const args = { archive: [] };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--dry-run' || flag === '--publish') args[flag.slice(2)] = true;
    else if (flag === '--archive') args.archive.push(argv[++i]);
    else if (['--input', '--stores', '--local-root', '--rollback-file', '--max-per-hour', '--pause-file', '--rollback',
      '--blob-dir', '--out-dir'].includes(flag)) args[flag.slice(2)] = argv[++i];
    else throw new Error(`Unknown argument ${flag}`);
  }
  if (args['dry-run'] && args.publish) throw new Error('Choose --dry-run or --publish');
  const log = result => console.log(JSON.stringify((({ [internal]: _, ...rest }) => rest)(result)));
  let stores, rows, problems = [];
  if (args.archive.length) {
    // Archive copies are dry-run input only; a publish needs the live records.
    if (args.publish || args.rollback || args.input || args.stores || args['local-root']) throw new Error('--archive is dry-run only and takes no other source');
    const out = args['out-dir'] && resolve(args['out-dir']);
    const inside = path => { const rel = relative(resolve(path), out); return rel === '' || !(rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)); };
    if (out && [...args.archive, ...(args['blob-dir'] ? [args['blob-dir']] : [])].some(inside)) throw new Error('--out-dir must be outside the archive and blob copies');
    const { archiveSource } = await import('./archive-source.mjs');
    ({ rows, problems, stores } = archiveSource(args.archive, { blobDir: args['blob-dir'] }));
  } else {
    if (args.stores) stores = await (await import(pathToFileURL(resolve(args.stores)).href)).default();
    else if (args['local-root']) {
      const { createLocalCatalogStore } = await import('../../src/local/catalog-store.js');
      const { createLocalBlobStore } = await import('../../src/local/blob-store.js');
      const { createLocalTakedownStore } = await import('../../src/local/takedown-store.js');
      stores = { catalog: createLocalCatalogStore({ root: join(args['local-root'], 'catalog') }),
        blobs: createLocalBlobStore({ root: join(args['local-root'], 'blobs') }),
        takedowns: createLocalTakedownStore({ root: join(args['local-root'], 'takedowns') }) };
    } else throw new Error('Pass --archive <dir>, --stores <module> or --local-root <dir>');
    if (args.rollback) return rollback(args.rollback, stores, { log });
    if (!args.input) throw new Error('Pass --input rows.jsonl');
    rows = readFileSync(args.input, 'utf8').split('\n').filter(line => line.trim()).map(line => JSON.parse(line));
  }
  if (!args.publish && !args['out-dir']) throw new Error('A dry run needs --out-dir for its report');
  const results = await runRows(rows, stores, { publish: args.publish === true, rollbackFile: args['rollback-file'],
    maxPerHour: Number(args['max-per-hour']), pauseFile: args['pause-file'], log });
  const counts = {};
  for (const { outcome } of results) counts[outcome] = (counts[outcome] ?? 0) + 1;
  const extra = { mode: args.publish ? 'publish' : 'dry-run', ...counts, ...(problems.length ? { folderProblems: problems } : {}) };
  const summary = args['out-dir'] ? writeReport(resolve(args['out-dir']), rows, results, extra) : { heuristic: variantHeuristicVersion, rows: results.length, ...extra };
  console.error(JSON.stringify({ ...summary, groups: undefined, folderProblems: problems.length || undefined }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
