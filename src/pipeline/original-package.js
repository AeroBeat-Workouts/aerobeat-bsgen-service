import { convertOriginalDifficulty } from './convert.js';
import { alignMusicalAnalysis } from './musical-analysis.js';
import { annotateMusicalVariants } from './musical-variants.js';

// Only the request-local archive from this cache lookup is eligible. Never fetch,
// submit, modify the cached family or reuse its note-bound annotations here.
export async function originalPackage(cached, meta, difficulty, selection) {
  const fallback = () => ({ ...cached, chartOrigin: 'aerobeat', chartFallback: true });
  const manifest = cached.audioManifest;
  if (!meta?.archiveBytes || manifest?.source?.archiveSha256 !== meta.archiveDigest) return fallback();
  try {
    const converted = await convertOriginalDifficulty(meta.archiveBytes, {
      ...meta.ref, sourceVersionHash: meta.sourceVersionHash || meta.archiveDigest.slice(0, 40),
      converterVersion: meta.converterVersion,
    }, difficulty);
    if (!converted) return fallback();
    const { audioContentHash, ...bundle } = converted;
    if (audioContentHash !== `sha256:${manifest.verify?.sha256}`) return fallback();
    const { musicalAnalysis, ...audio } = manifest;
    audio.edits = { leadSeconds: 0, gainDb: 0 };
    bundle.songFilename = audio.songFilename;
    bundle.audioManifest = audio;
    if (selection) {
      if (!musicalAnalysis?.timing) return fallback();
      // The cached sourceSeconds precede generated audio padding. Map them back
      // onto the original song, then bind this selection to the mapper notes.
      const timing = { ...musicalAnalysis.timing, audioLeadInSeconds: 0 };
      audio.musicalAnalysis = alignMusicalAnalysis({ ...musicalAnalysis, timing }, audio.edits);
      await annotateMusicalVariants(bundle, selection);
    }
    return { ...bundle, chartOrigin: 'beatsaver', chartFallback: false };
  } catch {
    // Unsupported mapper formats or annotations never displace playable charts.
    return fallback();
  }
}
