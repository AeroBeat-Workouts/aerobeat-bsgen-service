// @ts-check
// Charts-only storage and the audio manifest.
//
// bsgen writes a full package: charts, cover, and a song file it has edited. It pads
// up to 2 s of silence before songs that start at once, and raises quiet songs to a
// target loudness. Every note is timed against that edited audio.
//
// Raw chart archives retain the original source manifest and omit the song.
// BeatSaver additionally keeps only generated chart/manifest data, without covers
// or other media. Private provider stripping and delivery remain unchanged.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { join, basename } from "node:path";
import { unzipSync, zipSync } from "fflate";

const run = promisify(execFile);

export const MANIFEST_SCHEMA = "aerobeat/generated-audio-manifest";
export const MANIFEST_VERSION = 1;

/**
 * @typedef {object} AudioEdits
 * @property {number} leadSeconds   Silence added before the song. 0 when none.
 * @property {number} gainDb        Volume raise applied. 0 when none.
 */

/**
 * @typedef {object} AudioManifest
 * @property {string} schema
 * @property {number} version
 * @property {{provider: string, mapId: string, archiveSha256: string | null, entry: string | null, serverDelivered: boolean, sourceVersionHash?: string, sourceDownloadUrl?: string}} source
 *   Where the original audio comes from. For archive providers, `entry` is the song
 *   file inside the provider archive.
 * @property {{kind: "sha256", sha256: string} | {kind: "duration", seconds: number, toleranceSeconds: number}} verify
 *   How the client confirms it has the same audio the service used.
 * @property {any} [musicalAnalysis] Baked bsgen.musical-analysis v1; sourceSeconds + edits.leadSeconds = chartSeconds.
 * @property {AudioEdits} edits
 * @property {{codec: "vorbis", quality: number, container: "ogg"}} encode
 * @property {string} songFilename  Name the song must have inside the assembled package.
 * @property {number | null} sourceDurationSeconds
 */

/**
 * Read the audio edits from bsgen's log. bsgen prints them to 2 decimals (lead) and
 * 1 decimal (gain); the lead rounding is at most 5 ms, well under what a player can
 * feel, and gain does not affect timing at all.
 *
 * @param {string} log
 * @returns {AudioEdits}
 */
export function parseAudioEdits(log) {
  const lead = /song: starts at [\d.]+ s; ([\d.]+) s of silence put before it/.exec(log);
  const gain = /song: -?[\d.]+ LUFS, quieter than[^;]*; raised (-?[\d.]+) dB/.exec(log);
  return {
    leadSeconds: lead ? Number(lead[1]) : 0,
    gainDb: gain ? Number(gain[1]) : 0,
  };
}

/** @param {Uint8Array} bytes */
export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Info.dat names the song file. v2 uses `_songFilename`; v4 uses `audio.songFilename`.
 * @param {Record<string, any>} info
 * @returns {string | null}
 */
export function declaredSongFilename(info) {
  const name = info?._songFilename ?? info?.audio?.songFilename ?? info?.songFilename;
  return typeof name === "string" && name.length > 0 ? name : null;
}

/**
 * @param {string} zipPath
 * @returns {Promise<{name: string, info: Record<string, any>}>}
 */
export async function readInfo(zipPath) {
  for (const name of ["Info.dat", "info.dat"]) {
    try {
      const { stdout } = await run("unzip", ["-p", zipPath, name], { encoding: "buffer", maxBuffer: 8 * 1024 * 1024 });
      return { name, info: JSON.parse(stdout.toString("utf8")) };
    } catch {
      /* try the other casing */
    }
  }
  throw Object.assign(new Error(`no Info.dat in ${zipPath}`), { code: "provider_payload" });
}

/** @param {string} path */
export async function probeDuration(path) {
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]);
    const value = Number(stdout.trim());
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Split a generated package into a charts-only zip. By default only the declared
 * song is dropped. BeatSaver stripMedia retains .dat/.json chart/manifest data only.
 *
 * @param {string} packagePath
 * @param {string} workDir
 * @param {(songFilename: string) => Promise<Record<string, string>>} [extraFiles]
 *   Files to add at the root, computed once the song name is known.
 * @param {{stripMedia?: boolean}} [options] BeatSaver keeps only .dat/.json data;
 *   generated Info/difficulty bytes are preserved, not inferred or rewritten.
 * @returns {Promise<{chartsZip: Uint8Array, songFilename: string, entries: string[]}>}
 */
export async function stripSong(packagePath, workDir, extraFiles, { stripMedia = false } = {}) {
  const { info } = await readInfo(packagePath);
  const songFilename = declaredSongFilename(info);
  if (!songFilename) {
    throw Object.assign(new Error("generated package declares no song file"), { code: "generation_failed" });
  }
  if (stripMedia) {
    const data = unzipSync(new Uint8Array(await readFile(packagePath)));
    // Keep all chart data, including unrecognized generated difficulty names.
    // Do not use a media-extension denylist: previews/other media must not leak.
    for (const name of Object.keys(data)) {
      if (name === songFilename || !/\.(dat|json)$/i.test(name)) delete data[name];
    }
    if (extraFiles) {
      for (const [name, text] of Object.entries(await extraFiles(songFilename))) {
        data[name] = new TextEncoder().encode(text);
      }
    }
    return { chartsZip: zipSync(data), songFilename, entries: Object.keys(data).sort() };
  }
  const dir = join(workDir, "charts-split");
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  await run("unzip", ["-q", "-o", packagePath, "-d", dir]);
  await rm(join(dir, songFilename), { force: true });
  if (extraFiles) {
    const { writeFile } = await import("node:fs/promises");
    for (const [name, text] of Object.entries(await extraFiles(songFilename))) {
      await writeFile(join(dir, name), text);
    }
  }
  const entries = (await readdir(dir)).filter((name) => name !== songFilename).sort();
  const out = join(workDir, "charts.zip");
  await rm(out, { force: true });
  await run("zip", ["-q", "-X", out, ...entries], { cwd: dir });
  return { chartsZip: new Uint8Array(await readFile(out)), songFilename, entries };
}

/**
 * @param {object} input
 * @param {{provider: string, mapId: string}} input.ref
 * @param {string | null} input.archiveSha256
 * @param {string | null} input.sourceEntry
 * @param {string} [input.sourceVersionHash] Verified Published BeatSaver version.
 * @param {string} [input.sourceDownloadUrl] That version's metadata downloadURL.
 * @param {string} input.sourceAudioPath  The exact file bsgen was given.
 * @param {string} input.songFilename
 * @param {AudioEdits} input.edits
 * @param {boolean} [input.exactAudio]  False only when the client extracts audio itself.
 * @param {boolean} [input.serverDelivered]  True when the service sends the audio.
 * @returns {Promise<AudioManifest>}
 */
export async function buildManifest({ ref, archiveSha256, sourceEntry, sourceVersionHash, sourceDownloadUrl, sourceAudioPath, songFilename, edits, exactAudio, serverDelivered = false }) {
  const audioBytes = new Uint8Array(await readFile(sourceAudioPath));
  const seconds = await probeDuration(sourceAudioPath);
  // Every provider now hands the client byte-identical audio: BeatSaver and uploads by
  // nature, YouTube because the service sends the exact file it used. So an exact hash
  // works. Duration is kept only for a future on-device extractor (`exact: false`).
  const beatsaver = ref.provider === "beatsaver";
  const exact = beatsaver || (exactAudio ?? true);
  return {
    schema: MANIFEST_SCHEMA,
    version: MANIFEST_VERSION,
    source: {
      provider: ref.provider, mapId: ref.mapId, archiveSha256,
      entry: sourceEntry ? (beatsaver ? sourceEntry : basename(sourceEntry)) : null,
      serverDelivered: beatsaver ? false : serverDelivered,
      ...(beatsaver && sourceVersionHash !== undefined ? { sourceVersionHash } : {}),
      ...(beatsaver && sourceDownloadUrl !== undefined ? { sourceDownloadUrl } : {}),
    },
    verify: exact || seconds === null
      ? { kind: "sha256", sha256: sha256(audioBytes) }
      : { kind: "duration", seconds, toleranceSeconds: 0.25 },
    edits,
    encode: { codec: "vorbis", quality: 6, container: "ogg" },
    songFilename,
    sourceDurationSeconds: seconds,
  };
}

/**
 * @param {unknown} value
 * @returns {AudioManifest}
 */
export function validateManifest(value) {
  const m = /** @type {any} */ (value);
  if (!m || m.schema !== MANIFEST_SCHEMA || m.version !== MANIFEST_VERSION) {
    throw Object.assign(new Error("not a supported audio manifest"), { code: "unsupported_format" });
  }
  if (typeof m.songFilename !== "string" || !m.songFilename || m.songFilename.includes("/")) {
    throw Object.assign(new Error("manifest songFilename is invalid"), { code: "invalid_request" });
  }
  const { leadSeconds, gainDb } = m.edits ?? {};
  if (!(leadSeconds >= 0 && leadSeconds <= 10) || !(gainDb >= -30 && gainDb <= 30)) {
    throw Object.assign(new Error("manifest edits are out of range"), { code: "invalid_request" });
  }
  return m;
}
