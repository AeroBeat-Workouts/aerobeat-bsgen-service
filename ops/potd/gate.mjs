import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { unzipSync } from 'fflate';
import { validateAuthoredPackage, validateGeneratedAudioManifest, validateMusicalVariantAnnotations } from '@aerobeat/web-content-authoring';
import { cells } from './coverage.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function check(value, reason) { if (!value) throw Error(reason); }
const selector = ({ mode, lane, knees }) => JSON.stringify([mode.toLowerCase(), lane, knees]);
const difficulties = ['Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus'];

// The original archive and audio stay in memory. No chart submissions or audio uploads.
export async function loadAudio(manifest) {
  const { source, verify } = manifest;
  const url = new URL(source.sourceDownloadUrl);
  check(url.protocol === 'https:' && url.hostname.endsWith('.beatsaver.com') && url.pathname === `/${source.sourceVersionHash}.zip`, 'unexpected audio source');
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60000) });
  check(response.ok, `archive HTTP ${response.status}`);
  const archive = new Uint8Array(await response.arrayBuffer());
  check(sha(archive) === source.archiveSha256, 'archive hash');
  const audio = unzipSync(archive, { filter: file => file.name === source.entry })[source.entry];
  check(audio && sha(audio) === verify.sha256, 'audio hash');
  const decoded = spawnSync('ffmpeg', ['-v','error','-xerror','-i','pipe:0','-map','0:a:0','-f','null','-'], { input: audio, timeout: 60000 });
  check(decoded.status === 0, decoded.error?.message ?? 'audio decode');
}

export function selectionAnnotations(bundle, cell) {
  // selected-musical-baker omits the field only when no plans are needed.
  const plain = ['Flow','Boxing'].includes(cell.mode) && cell.lane === 'off' && cell.knees === false;
  if (plain && bundle.musicalVariants === undefined) return undefined;
  return validateMusicalVariantAnnotations(bundle.musicalVariants);
}

export async function decodeSelection(bytes, row, cell) {
  check(row.selectedMusicalProfile?.profile === 'selected-v1' && selector(row.selectedMusicalProfile) === selector(cell), 'wrong selection');
  check(sha(bytes) === row.packageSha256, 'compressed package hash');
  const bundle = JSON.parse(gunzipSync(bytes));
  check(bundle.schema === 'aerobeat/generated-converted-charts' && bundle.version === 1, 'bundle format');
  const audio = validateGeneratedAudioManifest(bundle.audioManifest);
  check(audio.source.provider === 'beatsaver' && audio.source.mapId.toLowerCase() === cell.mapId.toLowerCase(), 'wrong audio map');
  const annotations = selectionAnnotations(bundle, cell);
  check(bundle.packages.length === difficulties.length, 'difficulty count');
  for (const difficulty of difficulties) {
    const entry = bundle.packages.find(p => p.difficulty === difficulty);
    check(entry?.package && entry.packageId === entry.package.packageId, `${difficulty}: missing or mismatched package`);
    const valid = await validateAuthoredPackage(entry.package);
    check(valid.valid && valid.packageHash === entry.packageHash, `${difficulty}: invalid package or hash`);
    const binding = annotations?.chartBindings.find(b => b.packageId === entry.packageId);
    if (annotations) check(binding?.packageHash === entry.packageHash, `${difficulty}: wrong chart binding`);
    for (const mode of cell.mode === 'Mixed' ? ['flow','boxing'] : [cell.mode.toLowerCase()]) {
      check(entry.package.charts.some(c => c.mode === mode && c.difficulty === difficulty && c.beats.length && (!annotations || binding.chartIds.includes(c.chartId))), `${difficulty}: no playable ${mode} chart`);
    }
  }
  return audio;
}

// One compressed package contains all five difficulties. Validate it once per selector.
export async function gate(table, { selections, readBytes, audio = loadAudio, onResult = () => {} }) {
  check(table.playlists.length, 'empty schedule');
  const results = [];
  for (const playlist of table.playlists) {
    const required = [...cells(playlist, table)].filter(c => c.difficulty === 'Easy');
    for (const [index, mapId] of playlist.mapIds.entries()) {
      const failures = [];
      let rows = [], sourceKey, audioFailure;
      try { rows = await selections(mapId); } catch (error) { failures.push({ error: error.message }); }
      for (const cell of required.filter(c => c.slot === index + 1)) {
        const { mode, lane, knees } = cell;
        try {
          const matches = rows.filter(r => r.mapId.toLowerCase() === mapId.toLowerCase() && r.selectedMusicalProfile?.profile === 'selected-v1' && selector(r.selectedMusicalProfile) === selector(cell));
          check(matches.length === 1, matches.length ? 'ambiguous selection' : 'missing selection');
          const row = matches[0];
          const manifest = await decodeSelection(await readBytes(row), row, cell);
          const key = JSON.stringify([row.baseChartKey, row.basePackageSha256, manifest.source, manifest.verify]);
          if (!sourceKey) {
            sourceKey = key;
            try { await audio(manifest); } catch (error) { audioFailure = error; }
          }
          check(key === sourceKey, 'inconsistent base or audio');
          if (audioFailure) throw audioFailure;
        } catch (error) { failures.push({ mode, lane, knees, error: error.message }); }
      }
      const result = { date: playlist.date, playlistId: playlist.playlistId, slot: index + 1, mapId, failures, ok: !failures.length };
      results.push(result);
      await onResult(result);
    }
  }
  return results;
}
