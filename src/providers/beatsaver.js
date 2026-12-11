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
 * @param {{fetchImpl?: typeof fetch, timeoutMs?: number, attempts?: number, resolveTimeoutMs?: number, now?: () => number, archiveVerificationMaxAgeMs?: number}} [options]
 */
export function createBeatSaverProvider({ fetchImpl = fetch, timeoutMs = 30_000, attempts = 3, resolveTimeoutMs,
  now = Date.now, archiveVerificationMaxAgeMs = 30 * 60_000 } = {}) {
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

  return {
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
      let digest, sourceVersionVerifiedAt;
      if (known) {
        digest = (known.inputDigest ?? known.archiveDigest).toLowerCase();
        sourceVersionVerifiedAt = known.sourceVersionVerifiedAt;
      } else {
        const bytes = new Uint8Array(await get(downloadURL, (res) => res.arrayBuffer(), resolveSignal));
        digest = createHash("sha256").update(bytes).digest("hex");
        sourceVersionVerifiedAt = new Date(now()).toISOString();
      }

      const md = detail.metadata ?? {};
      return {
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
    },

    /** @param {SongRef} ref @returns {Promise<AudioHandle>} */
    async audio(ref) {
      const detail = await get(`${API}/maps/id/${encodeURIComponent(ref.mapId)}`, (res) => res.json());
      const url = detail?.versions?.[0]?.downloadURL;
      if (typeof url !== "string") {
        throw Object.assign(new Error(`map ${ref.mapId} has no downloadable archive`), {
          code: "provider_payload",
        });
      }

      const dir = join(tmpdir(), "aerobeat-bsgen-audio", ref.mapId);
      await mkdir(dir, { recursive: true });
      const zipPath = join(dir, "archive.zip");

      const bytes = new Uint8Array(await get(url, (res) => res.arrayBuffer()));
      await writeFile(zipPath, bytes);

      // audio is the song file inside the archive; the pipeline extracts it.
      return {
        path: zipPath,
        sha256: createHash("sha256").update(bytes).digest("hex"),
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