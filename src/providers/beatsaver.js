// @ts-check
// BeatSaver provider.
//
// Behaviour worth noting:
// - The API is unauthenticated and exposes no rate-limit headers, so politeness is
//   our responsibility: bounded concurrency and backoff on 5xx/429.
// - `downloadURL` archives need no auth either. The archive is fetched, used, and
//   discarded; only its digest and the derived chart survive.
// - Identity is the map key. Two mappers covering one song are two different maps
//   and must never collapse.

import { createHash } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { canonicalSongRef } from "../domain/identity.js";
import { unzipSync } from "fflate";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const isSha256 = (value) => typeof value === "string" && /^[0-9a-f]{64}$/i.test(value);
const published = (v) => v?.state === "Published" && typeof v.hash === "string"
  && /^[0-9a-f]{40}$/i.test(v.hash) && typeof v.downloadURL === "string" && v.downloadURL.trim().length > 0;
const stale = (message) => Object.assign(new Error(message), { code: "input_stale" });

// Read only declared audio, never an extension-based guess. Count matching ZIP
// headers as well: unzipSync's object would otherwise hide duplicate entries.
function originalAudio(bytes, expectedEntry, expectedSha256) {
  try {
    let infoCount = 0;
    const headers = unzipSync(bytes, { filter: f => {
      if (f.name !== "Info.dat" && f.name !== "info.dat") return false;
      infoCount++;
      return f.originalSize <= 8 * 1024 * 1024;
    } });
    if (infoCount !== 1) throw stale("source archive has missing or ambiguous Info.dat");
    const info = JSON.parse(new TextDecoder().decode(headers["Info.dat"] ?? headers["info.dat"]));
    const entry = info._songFilename ?? info.songFilename ?? info.audio?.songFilename;
    if (typeof entry !== "string" || !entry || entry.startsWith("/") || entry.includes("\\")
      || entry.split("/").some(part => !part || part === "." || part === "..")) {
      throw stale("source Info.dat declares no valid original audio path");
    }
    if (expectedEntry && expectedEntry !== entry
      && (expectedEntry.includes("/") || expectedEntry !== entry.split("/").at(-1))) {
      throw stale("source Info.dat audio path changed");
    }
    let count = 0;
    const audio = unzipSync(bytes, { filter: f => { if (f.name !== entry) return false; count++; return true; } })[entry];
    if (count !== 1 || !audio?.length) throw stale("source declared audio is missing or ambiguous");
    const audioSha256 = sha256(audio);
    if (expectedSha256 && audioSha256 !== expectedSha256.toLowerCase()) throw stale("source audio SHA256 changed");
    return { entry, audioSha256 };
  } catch (error) {
    if (error?.code === "input_stale") throw error;
    throw stale("source archive or Info.dat is invalid");
  }
}

const API = "https://api.beatsaver.com";

/**
 * @typedef {import("../seams/provider.js").SongRef} SongRef
 * @typedef {import("../seams/provider.js").SongMetadata} SongMetadata
 * @typedef {import("../seams/provider.js").AudioHandle} AudioHandle
 */

/**
 * @typedef {{provider: string, mapId: string, inputDigest?: string, archiveDigest?: string, sourceVersionHash?: string, sourceDownloadUrl?: string, sourceVersionVerifiedAt?: string}} KnownArchive
 */

/**
 * archiveVerificationMaxAgeMs bounds time since a full zip verification; zero
 * disables association reuse. A fresh metadata read never extends this window.
 * readVerifiedMirror must verify the exact Published map/version/URL binding
 * before returning ZIP bytes. Return null on a miss; verification errors propagate.
 * @param {{fetchImpl?: typeof fetch, timeoutMs?: number, attempts?: number, resolveTimeoutMs?: number, now?: () => number, archiveVerificationMaxAgeMs?: number, readVerifiedMirror?: (request: {mapId: string, sourceVersionHash: string, sourceDownloadUrl: string, signal?: AbortSignal}) => Promise<Uint8Array|null>}} [options]
 */
export function createBeatSaverProvider({ fetchImpl = fetch, timeoutMs = 30_000, attempts = 3, resolveTimeoutMs,
  now = Date.now, archiveVerificationMaxAgeMs = 30 * 60_000, readVerifiedMirror } = {}) {
  // Only the exact resolve result can redeem its ZIP, once. No bytes in
  // serialized metadata, no map-key cache, and no retention after the job.
  const resolved = new WeakMap();

  async function readArchive(mapId, version, signal) {
    if (readVerifiedMirror && published(version)) {
      const bytes = await readVerifiedMirror({ mapId, sourceVersionHash: version.hash.toLowerCase(),
        sourceDownloadUrl: version.downloadURL, signal });
      if (bytes != null) return new Uint8Array(bytes);
    }
    return new Uint8Array(await get(version.downloadURL, res => res.arrayBuffer(), signal));
  }

  if (!Number.isInteger(attempts) || attempts < 1) throw new RangeError("attempts must be a positive integer");
  if (!Number.isFinite(archiveVerificationMaxAgeMs) || archiveVerificationMaxAgeMs < 0) {
    throw new RangeError("archiveVerificationMaxAgeMs must be finite and nonnegative");
  }
  /**
   * Consume the body inside the attempt: its download shares the fetch deadline,
   * and body errors follow the same retry policy as connection errors.
   * @template T
   * @param {string} url
   * @param {(response: Response) => Promise<T>} read
   * @param {AbortSignal} [resolveSignal]
   */
  async function get(url, read, resolveSignal) {
    /** @type {Error | undefined} */
    let last;
    for (let i = 0; i < attempts; i += 1) {
      if (resolveSignal?.aborted) { last = resolveSignal.reason; break; }
      try {
        const attemptSignal = AbortSignal.timeout(timeoutMs);
        const res = await fetchImpl(url, {
          redirect: "follow",
          signal: resolveSignal ? AbortSignal.any([attemptSignal, resolveSignal]) : attemptSignal,
        });
        if (res.ok) return await read(res);
        await res.body?.cancel();
        if (res.status === 404) {
          throw Object.assign(new Error(`map not found: ${url}`), { code: "provider_not_found" });
        }
        last = new Error(`${url} returned ${res.status}`);
        // 4xx other than 429 will not improve with retry.
        if (res.status < 500 && res.status !== 429) {
          throw Object.assign(new Error(`provider rejected the request: ${res.status}`), {
            code: res.status === 422 ? "provider_payload" : "provider_not_found",
          });
        }
      } catch (error) {
        const code = /** @type {{code?: string}} */ (error).code;
        if (code === "provider_not_found" || code === "provider_payload") throw error;
        last = /** @type {Error} */ (error);
      }
      if (i + 1 < attempts) {
        try { await delay(500 * 2 ** i, undefined, { signal: resolveSignal }); }
        catch { last = resolveSignal?.reason; break; }
      }
    }
    // Native fetch timeouts can be DOMExceptions with a read-only `code`.
    throw Object.assign(new Error(last?.message ?? "provider unavailable", { cause: last }), { code: "provider_unavailable" });
  }

  // Each lookup has one shared deadline and at most twenty Published archives.
  // knownArchives is trusted internal catalog data, never public request input.
  /** @param {{mapId: string, version: {hash: string, downloadURL: string, state: string}, digest: string, bytes?: Uint8Array, sourceVersionVerifiedAt: string}} [snapshot] */
  async function acquireSource(ref, options = {}, needBytes = false, snapshot) {
    if (ref.provider !== "beatsaver") throw Object.assign(new Error("not a BeatSaver ref"), { code: "invalid_request" });
    ref = canonicalSongRef(ref);
    const { archiveSha256, entry, audioSha256, knownArchives = [], sourceVersionHash, sourceDownloadUrl } = options;
    if ((archiveSha256 !== undefined && !isSha256(archiveSha256))
      || (audioSha256 !== undefined && !isSha256(audioSha256))) throw stale("invalid source SHA256");
    const signal = resolveTimeoutMs === undefined ? undefined : AbortSignal.timeout(resolveTimeoutMs);
    if (snapshot && (snapshot.mapId !== ref.mapId || snapshot.digest !== archiveSha256
      || snapshot.version.hash.toLowerCase() !== sourceVersionHash || snapshot.version.downloadURL !== sourceDownloadUrl)) {
      throw stale("resolved source identity changed");
    }
    const detail = snapshot ? { versions: [snapshot.version] }
      : await get(`${API}/maps/id/${encodeURIComponent(ref.mapId)}`, res => res.json(), signal);
    let versions = (Array.isArray(detail?.versions) ? detail.versions : []).filter(published);
    if (sourceVersionHash) versions = versions.filter(v => v.hash.toLowerCase() === sourceVersionHash.toLowerCase());
    if (sourceDownloadUrl) versions = versions.filter(v => v.downloadURL === sourceDownloadUrl);
    if (!versions.length) throw stale("source has no matching Published version");
    const known = Array.isArray(knownArchives) ? knownArchives : [];
    // Try an existing archive association before unrelated newer versions. This
    // only orders candidates; all proof and freshness checks still apply below.
    const associated = v => known.some(candidate => {
      const source = candidate?.audioManifest?.source ?? candidate?.source ?? candidate;
      const digest = candidate?.inputDigest ?? candidate?.archiveDigest ?? source?.archiveSha256;
      return archiveSha256 && typeof digest === "string" && digest.toLowerCase() === archiveSha256.toLowerCase()
        && source?.sourceVersionHash === v.hash.toLowerCase() && source?.sourceDownloadUrl === v.downloadURL;
    });
    versions.sort((a, b) => Number(associated(b)) - Number(associated(a)));
    for (const version of versions.slice(0, 20)) {
      const hash = version.hash.toLowerCase(), url = version.downloadURL;
      const association = known.find(candidate => {
        const source = candidate?.audioManifest?.source ?? candidate?.source ?? candidate;
        const digest = candidate?.inputDigest ?? candidate?.archiveDigest ?? source?.archiveSha256;
        const audioHash = candidate?.audioManifest?.verify?.sha256 ?? candidate?.verify?.sha256 ?? source?.audioSha256;
        const at = Date.parse(source?.sourceVersionVerifiedAt ?? candidate?.sourceVersionVerifiedAt);
        return source?.provider === ref.provider && canonicalSongRef(source).mapId === ref.mapId
          && source?.sourceVersionHash?.toLowerCase() === hash && source.sourceDownloadUrl === url
          && isSha256(digest) && archiveSha256 && digest.toLowerCase() === archiveSha256.toLowerCase()
          && typeof source.entry === "string" && source.entry.includes("/") && source.entry === entry
          && isSha256(audioHash) && audioSha256 && audioHash.toLowerCase() === audioSha256.toLowerCase()
          && Number.isFinite(at) && at <= now() && now() - at < archiveVerificationMaxAgeMs;
      });
      if (association && !needBytes) {
        const source = association.audioManifest?.source ?? association.source ?? association;
        return { sourceVersionHash: hash, sourceDownloadUrl: url,
          sourceVersionVerifiedAt: source.sourceVersionVerifiedAt ?? association.sourceVersionVerifiedAt, entry };
      }
      let bytes;
      try { bytes = snapshot?.bytes ?? await readArchive(ref.mapId, version, signal); }
      catch (error) { if (error?.code === "provider_not_found") continue; throw error; }
      const digest = sha256(bytes);
      if (archiveSha256 && digest !== archiveSha256.toLowerCase()) continue;
      const original = originalAudio(bytes, entry, audioSha256);
      return { sourceVersionHash: hash, sourceDownloadUrl: url,
        sourceVersionVerifiedAt: snapshot?.bytes ? snapshot.sourceVersionVerifiedAt : new Date(now()).toISOString(),
        ...original, archiveSha256: digest, ...(needBytes ? { bytes } : {}) };
    }
    throw stale("matching source archive is missing or changed");
  }

  return {
    /**
     * Resolve an immutable original source, including legacy basename recovery.
     * Full-entry reuse requires both trusted audio proof and a fresh ZIP association.
     */
    async resolveSource(ref, options) {
      if (!isSha256(options?.archiveSha256) || !isSha256(options?.audioSha256)
        || typeof options?.entry !== "string" || !options.entry) throw stale("source proof is incomplete");
      const result = await acquireSource(ref, options);
      return { sourceVersionHash: result.sourceVersionHash, sourceDownloadUrl: result.sourceDownloadUrl,
        sourceVersionVerifiedAt: result.sourceVersionVerifiedAt, entry: result.entry };
    },

    /**
     * Associations are trusted catalog/provider metadata, never caller-supplied
     * archive hashes from a public request. Metadata is always fetched fresh.
     * @param {SongRef} ref
     * @param {{knownArchives?: KnownArchive[]}} [options]
     * @returns {Promise<SongMetadata & {sourceVersionHash: string|null, sourceDownloadUrl: string, sourceVersionVerifiedAt: string}>}
     */
    async resolve(ref, { knownArchives = [] } = {}) {
      if (ref.provider !== "beatsaver") {
        throw Object.assign(new Error(`not a BeatSaver ref: ${ref.provider}`), { code: "invalid_request" });
      }
      ref = canonicalSongRef(ref);
      // One deadline per lookup, not per attempt or per provider instance.
      const resolveSignal = resolveTimeoutMs === undefined ? undefined : AbortSignal.timeout(resolveTimeoutMs);
      const detail = await get(`${API}/maps/id/${encodeURIComponent(ref.mapId)}`, (res) => res.json(), resolveSignal);

      const versions = Array.isArray(detail?.versions) ? detail.versions : [];
      const downloadable = (v) => typeof v?.downloadURL === "string" && v.downloadURL.trim().length > 0;
      // Never choose an unpublished version just because it is first. Old local
      // fixtures omitted both state and hash; keep their full-download behavior.
      const version = versions.find((v) => v?.state === "Published" && downloadable(v))
        ?? versions.find((v) => v?.state == null && v?.hash == null && downloadable(v));
      if (!version) {
        throw Object.assign(new Error(`map ${ref.mapId} has no published downloadable archive`), {
          code: "provider_payload",
        });
      }
      const downloadURL = version.downloadURL;
      // BeatSaver's version hash is NOT the zip's SHA256. Only a full fetch can
      // establish that association, and metadata-only hits must not renew its age.
      const sourceVersionHash = typeof version.hash === "string" && /^[0-9a-f]{40}$/i.test(version.hash)
        ? version.hash.toLowerCase() : null;
      const checkedAt = now();
      const known = sourceVersionHash && version.state === "Published" && Array.isArray(knownArchives)
        ? knownArchives.find((candidate) => {
          if (!candidate || candidate.provider !== ref.provider || canonicalSongRef(candidate).mapId !== ref.mapId) return false;
          const digest = candidate.inputDigest ?? candidate.archiveDigest;
          const verifiedAt = typeof candidate.sourceVersionVerifiedAt === "string" ? Date.parse(candidate.sourceVersionVerifiedAt) : NaN;
          return typeof candidate.sourceVersionHash === "string" && candidate.sourceVersionHash.toLowerCase() === sourceVersionHash
            && candidate.sourceDownloadUrl === downloadURL && typeof digest === "string" && /^[0-9a-f]{64}$/i.test(digest)
            && Number.isFinite(verifiedAt) && verifiedAt <= checkedAt && checkedAt - verifiedAt < archiveVerificationMaxAgeMs;
        }) : undefined;
      let digest, sourceVersionVerifiedAt, bytes;
      if (known) {
        digest = (known.inputDigest ?? known.archiveDigest).toLowerCase();
        sourceVersionVerifiedAt = known.sourceVersionVerifiedAt;
      } else {
        bytes = await readArchive(ref.mapId, version, resolveSignal);
        digest = sha256(bytes);
        sourceVersionVerifiedAt = new Date(now()).toISOString();
      }

      const md = detail.metadata ?? {};
      const metadata = {
        ref,
        title: String(md.songName ?? "unknown"),
        artist: String(md.songAuthorName ?? "unknown"),
        bpm: typeof md.bpm === "number" ? md.bpm : null,
        durationSeconds: typeof md.duration === "number" ? md.duration : null,
        difficulties: Array.isArray(version.diffs)
          ? version.diffs.map((d) => String(d.difficulty ?? d.characteristic ?? "unknown"))
          : [],
        archiveDigest: digest,
        sourceVersionHash,
        sourceDownloadUrl: downloadURL,
        sourceVersionVerifiedAt,
      };
      if (published(version)) resolved.set(metadata, { mapId: ref.mapId, version, digest, bytes, sourceVersionVerifiedAt });
      return metadata;
    },

    /** @param {SongRef} ref @param {object} [metadata] @returns {Promise<AudioHandle>} */
    async audio(ref, metadata = {}) {
      // Parent supplies resolve metadata so generation cannot drift to versions[0].
      const snapshot = resolved.get(metadata);
      resolved.delete(metadata);
      const source = metadata.source ?? metadata;
      const result = await acquireSource(ref, { ...source,
        archiveSha256: source.archiveSha256 ?? metadata.archiveDigest ?? metadata.inputDigest,
        audioSha256: metadata.verify?.sha256 ?? source.audioSha256 }, true, snapshot);
      const dir = join(tmpdir(), "aerobeat-bsgen-audio", canonicalSongRef(ref).mapId);
      await mkdir(dir, { recursive: true });
      const zipPath = join(dir, "archive.zip");
      await writeFile(zipPath, result.bytes);

      // sha256 remains the archive digest, NOT the audio or Published version hash.
      return {
        path: zipPath,
        sha256: result.archiveSha256,
        entry: result.entry,
        audioSha256: result.audioSha256,
        sourceVersionHash: result.sourceVersionHash,
        sourceDownloadUrl: result.sourceDownloadUrl,
        sourceVersionVerifiedAt: result.sourceVersionVerifiedAt,
        async dispose() {
          // Best effort. A failed unlink must not fail the job, but leaving the audio
          // behind is exactly what this design tries to avoid, so it is attempted.
          try {
            await unlink(zipPath);
          } catch {
            /* already gone */
          }
        },
      };
    },
  };
}