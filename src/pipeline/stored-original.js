import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { cachedScores } from './score-package.js';

// Published only after the private conversion batch verifies each object.
const prefix = 'beatsaver-original/4e37959e4ead';
const levels = ['', '', 'Normal', 'Hard', 'Expert', 'ExpertPlus'];

export function storedOriginals(blobs) {
  let index, until = 0;
  async function entry(id) {
    if (Date.now() >= until) {
      index = blobs.get(`${prefix}/index.json`).then(bytes => bytes ? JSON.parse(Buffer.from(bytes).toString()) : {});
      until = Date.now() + 30000;
    }
    const row = (await index)[id];
    return /^[a-f0-9]{64}$/.test(row?.archiveSha256) ? row : null;
  }
  return {
    async difficulties(id, hash) {
      const row = await entry(id);
      return row?.hash === hash ? row.difficulties : [];
    },
    async package(id, difficulty) {
      const row = await entry(id);
      if (!row?.difficulties.includes(difficulty)) return null;
      const bytes = await blobs.get(`${prefix}/${id}/${row.hash}.json.gz`);
      if (!bytes || createHash('sha256').update(bytes).digest('hex') !== row.sha) return null;
      const bundle = JSON.parse(gunzipSync(bytes).toString());
      const selected = bundle.packages.find(p => p.difficulty === levels[difficulty]);
      const source = selected?.package.source;
      if (source?.provider !== 'beatsaver' || source.sourceId !== id || source.sourceVersionHash !== row.hash ||
          !/^sha256:[a-f0-9]{64}$/.test(bundle.audioContentHash)) return null;
      const scores = await cachedScores(blobs, row.sha);
      if (scores?.[selected.difficulty]) selected.scoreMetadata = scores[selected.difficulty];
      const { songFilename } = bundle;
      const audioManifest = {
        schema: 'aerobeat/generated-audio-manifest', version: 1,
        source: { provider: 'beatsaver', mapId: id, archiveSha256: row.archiveSha256, entry: songFilename,
          sourceVersionHash: row.hash, sourceDownloadUrl: row.url, serverDelivered: false },
        verify: { kind: 'sha256', sha256: bundle.audioContentHash.slice(7) },
        edits: { leadSeconds: 0, gainDb: 0 }, encode: { codec: 'vorbis', quality: 6, container: 'ogg' },
        songFilename, sourceDurationSeconds: null
      };
      return Buffer.from(JSON.stringify({ schema: bundle.schema, version: bundle.version, songFilename,
        packages: [selected], audioManifest, chartOrigin: 'beatsaver', chartFallback: false }));
    }
  };
}
