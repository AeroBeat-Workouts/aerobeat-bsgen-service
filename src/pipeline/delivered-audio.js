// @ts-check
// Lazy final-audio delivery. Raw manifests remain the source for chart planning;
// only the delivered bundle, its audio binding and its catalog digest change.
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { validateAuthoredPackage, validateMusicalVariantAnnotations } from '@aerobeat/web-content-authoring';
import { renderFinalAudio } from './final-audio.js';
import { extractAudio } from './extract-audio.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const isFinal = m => m?.source?.serverDelivered === true && m.verify?.kind === 'sha256' && m.edits?.leadSeconds === 0 && m.edits?.gainDb === 0;

/** Preserve charts/identities and update only the final audio and necessary hashes. */
export async function bindDeliveredAudio(bundle, manifest) {
  const next = structuredClone(bundle);
  const annotation = next.musicalVariants ? validateMusicalVariantAnnotations(next.musicalVariants) : null;
  if (annotation && annotation.chartBindings.length !== next.packages.length) throw new TypeError('Incomplete selected audio bindings');
  for (const entry of next.packages) {
    const before = await validateAuthoredPackage(entry.package);
    if (!before.valid || before.packageHash !== entry.packageHash || entry.packageId !== entry.package.packageId) throw new TypeError('Invalid original audio package binding');
    const binding = annotation?.chartBindings.find(b => b.packageId === entry.packageId);
    if (annotation && (!binding || binding.packageHash !== entry.packageHash || JSON.stringify([...binding.chartIds].sort()) !== JSON.stringify(entry.package.charts.map(c => c.chartId).sort()))) throw new TypeError('Stale selected audio binding');
    entry.package.song.audio = { filePath: next.songFilename, contentHash: `sha256:${manifest.verify.sha256}` };
    const after = await validateAuthoredPackage(entry.package);
    if (!after.valid || !after.packageHash) throw new TypeError('Final audio package failed native validation');
    entry.packageHash = after.packageHash;
    if (binding) binding.packageHash = after.packageHash;
  }
  next.audioManifest = manifest;
  if (annotation) next.musicalVariants = validateMusicalVariantAnnotations(annotation);
  return next;
}

/** One in-process upgrade per chart; content-addressed files survive read races. */
export function createFinalAudioDelivery({ blobs, catalog, providers, workDir, retentionMs, render = renderFinalAudio }) {
  const pending = new Map();
  async function readBundle(record) {
    const bytes = await blobs.get(record.packageBlobKey);
    if (!bytes) throw new Error('Stored package is missing during audio finalization');
    return JSON.parse(Buffer.from(record.packageBlobKey.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('utf8'));
  }
  async function ready(record, bundle) {
    const manifest = bundle.audioManifest;
    if (!isFinal(manifest) || !record.audioBlobKey || Date.parse(record.audioExpiresAt) <= Date.now()) return null;
    const bytes = await blobs.get(record.audioBlobKey);
    if (!bytes || hash(bytes) !== manifest.verify.sha256) return null;
    if (!bundle.packages.every(entry => entry.package.song.audio?.contentHash === `sha256:${manifest.verify.sha256}`)) return null;
    return { bytes, manifest };
  }
  async function upgrade(inputRecord, suppliedBundle, sourceAudioPath) {
    // This P0 fixes ordinary public BeatSaver/daily/selected delivery. Private
    // library/upload and YouTube ownership/copy/redirect contracts are unchanged.
    if (inputRecord.provider !== 'beatsaver') return inputRecord;
    const record = await catalog.getChart(inputRecord.chartKey) ?? inputRecord;
    const bundle = suppliedBundle && record === inputRecord ? suppliedBundle : await readBundle(record);
    if (bundle.schema !== 'aerobeat/generated-converted-charts' || bundle.version !== 1) return record;
    if (await ready(record, bundle)) return record;
    let delivered = null;
    // All converter/selected siblings of this exact generation share its immutable
    // original audio preparation. Reuse a valid final rendition, not the source.
    for (const sibling of await catalog.listByIntermediate(record.intermediateKey)) {
      if (sibling.chartKey === record.chartKey || !sibling.audioBlobKey || Date.parse(sibling.audioExpiresAt) <= Date.now()) continue;
      const siblingBundle = await readBundle(sibling);
      const candidate = await ready(sibling, siblingBundle);
      if (candidate) {
        delivered = { bytes: candidate.bytes, manifest: { ...bundle.audioManifest, source: { ...bundle.audioManifest.source, serverDelivered: true }, verify: candidate.manifest.verify, edits: { leadSeconds: 0, gainDb: 0 }, sourceDurationSeconds: candidate.manifest.sourceDurationSeconds } };
        break;
      }
    }
    let dir, audio;
    try {
      if (!delivered) {
        await mkdir(workDir, { recursive: true });
        dir = await mkdtemp(join(workDir, 'final-audio-'));
        let path = sourceAudioPath;
        if (!path) {
          audio = await providers[record.provider].audio({ provider: record.provider, mapId: record.mapId });
          path = audio.kind === 'audio' ? audio.path : await extractAudio(audio.path, dir);
        }
        // A final manifest may outlive its 24h audio. Its raw source manifest is
        // authoritative for replay, never apply zero edits to the original song.
        let manifest = bundle.audioManifest;
        if (isFinal(manifest)) {
          const { unzipSync } = await import('fflate');
          const raw = await blobs.get(record.rawChartsKey);
          if (!raw) throw new Error('Original audio manifest is missing');
          manifest = JSON.parse(new TextDecoder().decode(unzipSync(raw)['aerobeat-generation.json']));
        }
        delivered = await render({ manifest, sourceAudioPath: path, workDir: dir });
      }
      const finalBundle = await bindDeliveredAudio(bundle, delivered.manifest);
      const finalHash = delivered.manifest.verify.sha256;
      const audioBlobKey = `transient-audio/${record.chartKey}/${finalHash}.ogg`;
      await blobs.put(audioBlobKey, delivered.bytes);
      const bytes = new Uint8Array(gzipSync(Buffer.from(JSON.stringify(finalBundle)), { level: 9 }));
      const packageBlobKey = `converted/${record.chartKey}.${hash(bytes)}.json.gz`;
      const stored = await blobs.put(packageBlobKey, bytes);
      const updated = { ...record, packageBlobKey, manifestBlobKey: packageBlobKey, packageSha256: stored.sha256, audioBlobKey, audioExpiresAt: new Date(Date.now() + retentionMs).toISOString() };
      await catalog.putChart(updated);
      return updated;
    } finally {
      if (audio) await audio.dispose();
      if (dir) await rm(dir, { recursive: true, force: true });
    }
  }
  return {
    ensure(record, bundle, sourceAudioPath) {
      const existing = pending.get(record.chartKey);
      if (existing) return existing;
      const operation = upgrade(record, bundle, sourceAudioPath).finally(() => pending.delete(record.chartKey));
      pending.set(record.chartKey, operation);
      return operation;
    },
  };
}
