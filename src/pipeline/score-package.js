import { gunzipSync, gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { validateAuthoredPackage } from '@aerobeat/web-content-authoring';
import { annotateMusicalVariants } from './musical-variants.js';
import { songScoreMetadata } from './song-score.js';

const forward = { mode: 'flow', lane: 'off', knees: false };

// Keep the original charts for the denominator: turns and knees can remove notes.
// Scores live on the transport wrapper, never in the hashed authored package.
export async function annotateScorePackage(bundle, input) {
  // Bind the delivered upload, not bsgen's audio or the reconversion placeholder.
  // Musical variants must see the final hash when constructing chart bindings.
  if (bundle.audioManifest?.source?.provider === 'upload') {
    const digest = bundle.audioManifest.verify?.sha256;
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new TypeError('Missing upload audio digest');
    for (const entry of bundle.packages) {
      entry.package.song.audio = { filePath: bundle.songFilename, contentHash: `sha256:${digest}` };
      const checked = await validateAuthoredPackage(entry.package);
      if (!checked.valid) throw new TypeError('Invalid upload audio binding');
      entry.packageHash = checked.packageHash;
    }
  }
  const base = input ? { packages: structuredClone(bundle.packages) } : bundle;
  await annotateMusicalVariants(bundle, input);
  attachScores(bundle, packageScores(base, bundle, input));
}

// A base package can be played as either Flow or Boxing without a new request.
export function packageScores(base, bundle, input) {
  const selected = input?.profile === 'selected-v1';
  const scores = songScoreMetadata(base, bundle, selected ? input : forward);
  if (!selected) {
    const boxing = songScoreMetadata(base, bundle, { ...forward, mode: 'boxing' });
    for (const level of Object.keys(scores)) scores[level].boxing = boxing[level];
  }
  return scores;
}

// Flow and Boxing can share identical chart bytes but score different targets.
export function scoreKey(sha, selection, baseSha) {
  if (!selection) return `song-scores/v1/${sha}.json.gz`;
  if (selection.profile !== 'selected-v1' || (baseSha != null && !/^[a-f0-9]{64}$/.test(baseSha))) return null;
  const { mode, lane, knees } = selection;
  // Legacy files are written only after offline raw chart and timing matching.
  return `song-scores/v1/${sha}/${baseSha ?? 'legacy'}-${mode}-${lane}-${knees}.json.gz`;
}

// Older chart bundles stay immutable. A missing backfill must not stop playback.
export async function cachedScores(blobs, sha, selection, baseSha) {
  const key = scoreKey(sha, selection, baseSha);
  if (!key) return null;
  try {
    const bytes = await blobs.get(key);
    return bytes ? JSON.parse(gunzipSync(bytes)) : null;
  } catch {
    return null;
  }
}

export function attachScores(bundle, scores) {
  for (const entry of bundle.packages) entry.scoreMetadata = scores[entry.difficulty];
}

// he4qe: most stored packages predate their score file. On the first play, compute the score
// from the stored bytes (the same packageScores the publishers and backfills use) and keep it
// with a create-only write. One compute per key at a time; a failure is remembered for ten
// minutes; a time limit holds the package at most timeoutMs: on any problem, play unscored.
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

export function scoreOnPlay({ blobs, catalog, log = console, timeoutMs = 3000, retryMs = 10 * 60 * 1000, memory = 200 }) {
  const attempts = new Map();
  async function compute(key, record, readBundle, selection) {
    const bundle = readBundle();
    let base = bundle;
    if (selection) {
      if (!record.baseChartKey || !/^[a-f0-9]{64}$/.test(record.basePackageSha256 ?? '')) return { scores: null };
      const row = await catalog.getChart(record.baseChartKey);
      if (!row?.packageBlobKey || row.packageSha256 !== record.basePackageSha256) return { scores: null };
      const bytes = await blobs.get(row.packageBlobKey);
      if (!bytes || sha(bytes) !== record.basePackageSha256) return { scores: null };
      base = JSON.parse(gunzipSync(bytes).toString());
    }
    const scores = packageScores(base, bundle, selection);
    if (bundle.packages.some(p => !scores[p.difficulty]?.xr || !scores[p.difficulty]?.camera)) return { scores: null };
    try {
      await blobs.put(key, new Uint8Array(gzipSync(JSON.stringify(scores))), { ifAbsent: true, contentType: 'application/gzip' });
      return { scores, bundle, stored: true };
    } catch (e) {
      log.warn?.(`score write-through skipped for ${key}: ${e?.message ?? e}`);
      return { scores, bundle, stored: false };
    }
  }
  /** readBundle() parses the package lazily (only when a compute starts). Resolves to
   *  { scores, bundle } or null within timeoutMs; never throws. */
  return function scoresFor(record, readBundle, selection) {
    if (selection && selection.profile !== 'selected-v1') return Promise.resolve(null);
    const key = scoreKey(record.packageSha256, selection, selection ? record.basePackageSha256 : undefined);
    if (!key || (selection && !record.basePackageSha256)) return Promise.resolve(null);
    const seen = attempts.get(key);
    // A pending entry expires too, so a request that never settles (frozen instance) can't pin the key.
    if (seen && Date.now() < seen.until) return seen.pending ?? Promise.resolve(seen.scores ? { scores: seen.scores } : null);
    const entry = { until: Date.now() + retryMs, scores: null };
    attempts.set(key, entry);
    if (attempts.size > memory) attempts.delete(attempts.keys().next().value);
    const work = compute(key, record, readBundle, selection).catch(e => {
      log.warn?.(`score compute failed for ${key}: ${e?.message ?? e}`); return { scores: null };
    }).then(r => {
      // Stored: later plays read the file. Otherwise keep the outcome briefly (scores only if computed).
      if (r.stored) { if (attempts.get(key) === entry) attempts.delete(key); }
      else Object.assign(entry, { pending: undefined, scores: r.scores, until: Date.now() + retryMs });
      return r.scores ? { scores: r.scores, bundle: r.bundle } : null;
    });
    let timer;
    const limit = new Promise(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); });
    entry.pending = Promise.race([work, limit]).finally(() => clearTimeout(timer));
    return entry.pending;
  };
}
