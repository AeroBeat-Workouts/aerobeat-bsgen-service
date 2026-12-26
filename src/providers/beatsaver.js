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

import { ServiceError } from '../domain/errors.js';

const API = "https://api.beatsaver.com";

/** Fresh metadata only. Never forward client headers, arbitrary filters or URLs.
 * @param {Record<string,string>} query */
export async function searchBeatSaver({ page = '0', q = '', order, tags, pageSize = '20' } = {}) {
  if (!/^(0|[1-9]\d{0,5})$/.test(page) || pageSize !== '20' || q.length > 256 ||
      (order !== undefined && !['Relevance', 'Rating', 'Latest', 'Curated', 'Duration', 'Random'].includes(order)) ||
      (tags && (tags.split(',').length > 16 || tags.split(',').some(tag => !tag || tag.length > 64)))) {
    throw new ServiceError('invalid_request', 'Invalid BeatSaver search parameters');
  }
  const params = new URLSearchParams({ q, pageSize });
  if (order) params.set('order', order);
  if (tags) params.set('tags', tags);
  try {
    const response = await fetch(`${API}/search/text/${page}?${params}`, {
      signal: AbortSignal.timeout(5000), redirect: 'error', cache: 'no-store',
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Search failed');
    }
    const result = await response.json();
    if (!Array.isArray(result?.docs) || result.docs.length > 20) throw new Error('Invalid search page');
    return result;
  } catch {
    throw new ServiceError('provider_unavailable', 'BeatSaver search unavailable');
  }
}

/**
 * @typedef {import("../seams/provider.js").SongRef} SongRef
 * @typedef {import("../seams/provider.js").SongMetadata} SongMetadata
 * @typedef {import("../seams/provider.js").AudioHandle} AudioHandle
 */

/**
 * @param {{fetchImpl?: typeof fetch, timeoutMs?: number, attempts?: number, resolveTimeoutMs?: number}} [options]
 */
export function createBeatSaverProvider({ fetchImpl = fetch, timeoutMs = 30_000, attempts = 3, resolveTimeoutMs } = {}) {
  if (!Number.isInteger(attempts) || attempts < 1) throw new RangeError("attempts must be a positive integer");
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
    /** @param {SongRef} ref @param {{includeArchive?:boolean, readOnly?:boolean}} [options] No source associations are persisted here. @returns {Promise<SongMetadata>} */
    async resolve(ref, { includeArchive = false } = {}) {
      if (ref.provider !== "beatsaver") {
        throw Object.assign(new Error(`not a BeatSaver ref: ${ref.provider}`), { code: "invalid_request" });
      }
      // One deadline per lookup, not per attempt or per provider instance.
      const resolveSignal = resolveTimeoutMs === undefined ? undefined : AbortSignal.timeout(resolveTimeoutMs);
      const detail = await get(`${API}/maps/id/${encodeURIComponent(ref.mapId)}`, (res) => res.json(), resolveSignal);

      const versions = Array.isArray(detail?.versions) ? detail.versions : [];
      const downloadURL = versions[0]?.downloadURL;
      if (typeof downloadURL !== "string") {
        throw Object.assign(new Error(`map ${ref.mapId} has no downloadable archive`), {
          code: "provider_payload",
        });
      }

      // Digest the archive now: it is the cache identity input, and it is the only
      // way to notice a mapper replaced their upload under the same key.
      const bytes = new Uint8Array(await get(downloadURL, (res) => res.arrayBuffer(), resolveSignal));
      const digest = createHash("sha256").update(bytes).digest("hex");

      const md = detail.metadata ?? {};
      return {
        ref,
        title: String(md.songName ?? "unknown"),
        artist: String(md.songAuthorName ?? "unknown"),
        bpm: typeof md.bpm === "number" ? md.bpm : null,
        durationSeconds: typeof md.duration === "number" ? md.duration : null,
        difficulties: Array.isArray(versions[0]?.diffs)
          ? versions[0].diffs.map((d) => String(d.difficulty ?? d.characteristic ?? "unknown"))
          : [],
        archiveDigest: digest,
        sourceVersionHash: versions[0].hash,
        ...(includeArchive ? { archiveBytes: bytes } : {}),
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