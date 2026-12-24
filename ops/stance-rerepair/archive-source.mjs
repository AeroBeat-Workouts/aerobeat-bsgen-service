// Read-only dry-run source: copies of archived spool folders (<mapId>.ready with
// a hashed manifest and <index>.bin objects). It only reads files. Folders are
// never edited, because their manifests are hashed.
//
// A GPU folder carries its base record and base blob (baseBlobKey) among its
// objects. A CPU batch folder carries only the pin; its base blob must come
// from a read-only blob copy (--blob-dir, laid out by blob key).
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import { hashValue } from '../../src/domain/identity.js';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const variantOnly = ['selectedMusicalProfile', 'variantHeuristicVersion', 'baseChartKey', 'basePackageSha256',
  'kneeStrikesAvailable', 'modeSwitchesAvailable', 'laneChangesAvailable', 'message'];

/** Every <mapId>.ready folder at or anywhere under each path. */
export function archiveFolders(paths) {
  const found = [];
  const walk = dir => {
    if (basename(dir).endsWith('.ready')) return found.push(dir);
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)))
      if (entry.isDirectory()) walk(join(dir, entry.name));
  };
  for (const path of paths) walk(resolve(path));
  return found;
}

/** Parse and verify one manifest. Objects are read and checked on demand. */
export function readFolder(dir) {
  const bytes = readFileSync(join(dir, 'manifest')), json = bytes.subarray(65);
  if (bytes[64] !== 10 || sha256(json) !== bytes.toString('utf8', 0, 64)) throw new Error('Archive manifest checksum mismatch');
  const family = JSON.parse(json);
  if (`${family.pin?.mapId}.ready` !== basename(dir)) throw new Error('Archive folder is not its manifest song');
  const index = new Map(family.objects.map((object, i) => [object.key, { file: join(dir, `${i}.bin`), sha256: object.sha256 }]));
  return { dir, family, index };
}

// The deployed base key formula (no Flow chord postprocess version).
const deployedBaseFingerprint = converterVersion => hashValue({ converterVersion, profileHash: 'default', modes: [] });

/** Rows plus read-only catalog/blob views over the given archive copies. */
export function archiveSource(paths, { blobDir } = {}) {
  const charts = new Map(), blobKeys = new Map(), rows = [], problems = [], latest = new Map();
  // A song archived more than once is judged by its newest folder only.
  for (const dir of archiveFolders(paths)) {
    let folder;
    try { folder = readFolder(dir); } catch (error) { problems.push({ folder: dir, reason: error.message }); continue; }
    folder.createdAt = folder.family.records.map(record => record.createdAt ?? '').sort().at(-1);
    const other = latest.get(folder.family.pin.mapId);
    if (other?.dir === dir) continue;
    if (other && other.createdAt === folder.createdAt) problems.push({ folder: dir, reason: `same age as ${other.dir}; kept the first` });
    if (other && other.createdAt >= folder.createdAt) { if (other.createdAt !== folder.createdAt) problems.push({ folder: dir, reason: `superseded by ${other.dir}` }); continue; }
    if (other) problems.push({ folder: other.dir, reason: `superseded by ${dir}` });
    latest.set(folder.family.pin.mapId, folder);
  }
  for (const { dir, family, index } of latest.values()) {
    const mixed = family.records.filter(record => record.selectedMusicalProfile?.mode === 'mixed');
    const first = family.records.find(record => record.selectedMusicalProfile);
    if (!first) { problems.push({ folder: dir, reason: 'no selected records' }); continue; }
    let base = family.records.find(record => !record.selectedMusicalProfile && record.chartKey === first.baseChartKey);
    if (!base) {
      // CPU batch folders hold no base record. Rebuild it from a variant; the
      // loader's own key check then proves it against the pin.
      const { musicalVariants, ...recipe } = first.recipe;
      base = { ...Object.fromEntries(Object.entries(first).filter(([key]) => !variantOnly.includes(key))), recipe,
        chartKey: first.baseChartKey, packageSha256: first.basePackageSha256,
        packageBlobKey: family.baseBlobKey, manifestBlobKey: family.baseBlobKey,
        // Selected recipes share the base intermediate and generator identity.
        intermediateKey: first.intermediateKey, generatorFingerprint: first.generatorFingerprint,
        converterFingerprint: deployedBaseFingerprint(first.converterVersion) };
    }
    if (base.packageBlobKey !== family.baseBlobKey) { problems.push({ folder: dir, reason: 'base record is not baseBlobKey' }); continue; }
    // A GPU folder's own pin must describe the base it carries.
    if (!family.pin.chartKey && ['inputDigest', 'intermediateKey', 'sourceVersionHash'].some(key => family.pin[key] !== base[key]))
      { problems.push({ folder: dir, reason: 'manifest pin is not the base' }); continue; }
    const pin = { provider: 'beatsaver', mapId: base.mapId, sourceVersionHash: base.sourceVersionHash,
      chartKey: base.chartKey, packageSha256: base.packageSha256, checkOnly: true };
    if (family.pin.chartKey && (family.pin.chartKey !== pin.chartKey || family.pin.packageSha256 !== pin.packageSha256))
      { problems.push({ folder: dir, reason: 'manifest pin is not the base' }); continue; }
    // Only checked folders become visible, and only the records a row reads.
    for (const [key, entry] of index) if (key === family.baseBlobKey || mixed.some(record => record.packageBlobKey === key)) blobKeys.set(key, entry);
    for (const record of [base, ...mixed]) charts.set(record.chartKey, record);
    for (const record of mixed) rows.push({ pin, selection: record.selectedMusicalProfile, folder: dir,
      published: { chartKey: record.chartKey, packageBlobKey: record.packageBlobKey, packageSha256: record.packageSha256,
        variantHeuristicVersion: record.variantHeuristicVersion } });
  }
  const root = blobDir && resolve(blobDir);
  const catalog = {
    async getChart(key) { return structuredClone(charts.get(key) ?? null); },
    async putChart() { throw new Error('Archive source is read-only'); },
  };
  const blobs = {
    async get(key) {
      const entry = blobKeys.get(key);
      if (entry) {
        const bytes = readFileSync(entry.file);
        if (sha256(bytes) !== entry.sha256) throw new Error(`Archive object checksum mismatch: ${key}`);
        return bytes;
      }
      if (!root) return null;
      const file = resolve(root, key);
      if (!file.startsWith(root + sep)) throw new Error(`Blob key escapes the copy: ${key}`);
      return existsSync(file) && statSync(file).isFile() ? readFileSync(file) : null;
    },
    async put() { throw new Error('Archive source is read-only'); },
  };
  return { rows, problems, stores: { catalog, blobs } };
}
