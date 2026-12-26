// @ts-check
// BeatSaver delivery is charts plus immutable source instructions, never hosted audio.
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { unzipSync } from 'fflate';
import { canonicalMapId } from '../domain/identity.js';
import { ServiceError } from '../domain/errors.js';
import { validateManifest } from './manifest.js';

const hex = (value, length) => typeof value === 'string' && new RegExp(`^[0-9a-f]{${length}}$`, 'i').test(value);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const text = bytes => new TextDecoder().decode(bytes);

function sourceManifestReady(manifest, record) {
  const s = manifest?.source;
  return s?.provider === 'beatsaver' && s.serverDelivered === false &&
    s.mapId === canonicalMapId('beatsaver', record.mapId) && s.archiveSha256 === record.inputDigest &&
    hex(s.archiveSha256, 64) && hex(s.sourceVersionHash, 40) &&
    typeof s.sourceDownloadUrl === 'string' && s.sourceDownloadUrl.startsWith('https://') &&
    typeof s.entry === 'string' && s.entry.length > 0 && !s.entry.startsWith('/') &&
    manifest.verify?.kind === 'sha256' && hex(manifest.verify.sha256, 64) &&
    record.sourceVersionHash === s.sourceVersionHash && record.sourceDownloadUrl === s.sourceDownloadUrl &&
    Number.isFinite(Date.parse(record.sourceVersionVerifiedAt));
}

/** Preserve accepted chart/native identities; only delivery bytes and metadata change. */
export function createBeatSaverSourceDelivery({ blobs, catalog, providers }) {
  const pending = new Map();
  async function upgrade(input, suppliedBundle) {
    if (input.provider !== 'beatsaver') return input;
    const record = { ...(await catalog.getChart(input.chartKey) ?? input) };
    let bundle = suppliedBundle && input.packageBlobKey === record.packageBlobKey && input.packageSha256 === record.packageSha256
      ? suppliedBundle : null;
    if (!bundle) {
      const bytes = await blobs.get(record.packageBlobKey);
      if (!bytes) throw new ServiceError('internal', 'stored converted charts are missing');
      bundle = JSON.parse(text(record.packageBlobKey.endsWith('.gz') ? gunzipSync(bytes) : bytes));
    }
    if (bundle.schema !== 'aerobeat/generated-converted-charts' || bundle.version !== 1) {
      throw new ServiceError('unsupported_format', 'source delivery requires converted charts');
    }
    let manifest = bundle.audioManifest;
    let association;
    if (!sourceManifestReady(manifest, record)) {
      // The delivered server-final manifest has zero edits and the wrong audio SHA.
      // Recover the original, never infer it from those final-delivery fields.
      const raw = record.rawChartsKey ? await blobs.get(record.rawChartsKey) : null;
      const original = raw ? unzipSync(raw)['aerobeat-generation.json'] : null;
      if (!original) throw new ServiceError('audio_unavailable', 'the original source manifest is unavailable');
      manifest = validateManifest(JSON.parse(text(original)));
      if (manifest.source?.provider !== 'beatsaver' ||
          canonicalMapId('beatsaver', manifest.source.mapId) !== canonicalMapId('beatsaver', record.mapId) ||
          !hex(record.inputDigest, 64) || manifest.source.archiveSha256 !== record.inputDigest ||
          manifest.verify?.kind !== 'sha256' || !hex(manifest.verify.sha256, 64)) {
        throw new ServiceError('provider_payload', 'the original source manifest does not match the accepted generation');
      }
      const provider = providers.beatsaver;
      if (!provider?.resolveSource) throw new ServiceError('provider_payload', 'verified BeatSaver source recovery is unavailable');
      association = await provider.resolveSource({ provider: 'beatsaver', mapId: canonicalMapId('beatsaver', record.mapId) }, {
        archiveSha256: record.inputDigest, entry: manifest.source.entry,
        audioSha256: manifest.verify.sha256, knownArchives: [record],
      });
      if (!hex(association.sourceVersionHash, 40) || typeof association.sourceDownloadUrl !== 'string' ||
          !association.sourceDownloadUrl.startsWith('https://') || !association.entry ||
          !Number.isFinite(Date.parse(association.sourceVersionVerifiedAt))) {
        throw new ServiceError('provider_payload', 'verified source association is incomplete');
      }
      manifest = { ...manifest, source: { ...manifest.source, provider: 'beatsaver',
        mapId: canonicalMapId('beatsaver', record.mapId), archiveSha256: record.inputDigest,
        sourceVersionHash: association.sourceVersionHash, sourceDownloadUrl: association.sourceDownloadUrl,
        entry: association.entry, serverDelivered: false } };
      bundle = { ...bundle, audioManifest: manifest };
      // Content-address the changed delivery. Old immutable objects/hashes survive.
      const bytes = new Uint8Array(gzipSync(Buffer.from(JSON.stringify(bundle)), { level: 9 }));
      const packageBlobKey = `converted/${record.chartKey}.${sha(bytes)}.json.gz`;
      const stored = await blobs.put(packageBlobKey, bytes);
      record.packageBlobKey = packageBlobKey;
      record.manifestBlobKey = packageBlobKey;
      record.packageSha256 = stored.sha256;
    }
    if (!association && !record.audioBlobKey && !record.audioExpiresAt) return record;
    const updated = { ...record, ...(association ? {
      sourceVersionHash: association.sourceVersionHash, sourceDownloadUrl: association.sourceDownloadUrl,
      sourceVersionVerifiedAt: association.sourceVersionVerifiedAt,
    } : {}) };
    delete updated.audioBlobKey;
    delete updated.audioExpiresAt;
    await catalog.putChart(updated);
    return updated;
  }
  return {
    ensure(record, bundle) {
      if (record.provider !== 'beatsaver') return Promise.resolve(record);
      const existing = pending.get(record.chartKey);
      if (existing) return existing;
      const work = upgrade(record, bundle).finally(() => pending.delete(record.chartKey));
      pending.set(record.chartKey, work);
      return work;
    },
  };
}
