// @ts-check
import { createHash, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ServiceError } from "../domain/errors.js";

const run = promisify(execFile);
const PREFIX = "/local-workout-media/";
const TTL_MS = 5 * 60_000;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const invalid = () => new ServiceError("invalid_request", "Invalid recording media.");

/**
 * Local-only private media adapter. The authenticated parent caps chunk bytes,
 * total bytes, chunk count and concurrent assemblies BEFORE calling this seam.
 * BlobStore is a whole-byte interface: assembly uses O(total capped bytes) RAM
 * (chunks plus their concatenation), not an unbounded streaming upload service.
 * No server is started here, and capability URLs/keys/media must never be logged.
 * @param {{blobs: ReturnType<typeof import('./blob-store.js').createLocalBlobStore>, origin: string, now?: () => number, ffprobe?: string}} options
 */
export function createLocalWorkoutRecordingMedia({ blobs, origin, now = Date.now, ffprobe = "ffprobe" }) {
  const base = new URL(origin);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password) throw invalid();
  /** @type {Map<string, {key: string, method: string, mimeType: string, bytes?: number, expiresAt: number}>} */
  const capabilities = new Map();
  // Serialize writes/deletion so simultaneous retries cannot overwrite other bytes,
  // and deletion cannot race an already admitted PUT into resurrecting a blob.
  let pending = Promise.resolve();
  function mutate(fn) {
    const result = pending.then(fn);
    pending = result.catch(() => {});
    return result;
  }
  function issue(key, method, mimeType, bytes = undefined) {
    if (typeof key !== "string" || !key || typeof mimeType !== "string" || !mimeType || /[\r\n]/.test(mimeType)) throw invalid();
    const at = now();
    for (const [token, cap] of capabilities) if (cap.expiresAt <= at) capabilities.delete(token);
    const token = randomBytes(32).toString("base64url");
    const expiresAt = at + TTL_MS;
    capabilities.set(token, { key, method, mimeType, bytes, expiresAt });
    return { url: `${base.origin}${PREFIX}${token}`, expiresAt };
  }
  const failure = (status, code, message) => ({ status, body: { error: { code, message } }, headers: { "cache-control": "no-store" } });
  // Synchronous admission revocation, independent of storage availability/queue.
  function revoke(key) {
    for (const [token, cap] of capabilities) if (cap.key === key) capabilities.delete(token);
  }

  return {
    revokesOutstandingPuts: true,
    revoke,
    has: key => blobs.has(key),
    async presignPut(key, bytes, mimeType) {
      if (!Number.isSafeInteger(bytes) || bytes <= 0) throw invalid();
      const { url, expiresAt } = issue(key, "PUT", mimeType, bytes);
      return { uploadUrl: url, expiresAt };
    },
    async presignGet(key, mimeType) {
      return issue(key, "GET", mimeType);
    },
    async delete(key) {
      revoke(key);
      return mutate(() => blobs.delete(key));
    },
    /** @param {import('../api/handler.js').ApiRequest} request */
    async handle(request) {
      if (!request.path.startsWith(PREFIX) && request.path !== PREFIX.slice(0, -1)) return null;
      return mutate(async () => {
        const token = request.path.slice(PREFIX.length);
        const cap = capabilities.get(token);
        if (!cap || cap.expiresAt <= now()) {
          capabilities.delete(token);
          return failure(403, "expired_token", "Media access is unavailable or expired.");
        }
        if (request.method !== cap.method) return failure(405, "invalid_request", "Method not allowed.");
        try {
          if (cap.method === "GET") {
            // Never cache the body in the capability: deletion revokes old read URLs.
            const body = await blobs.get(cap.key);
            if (capabilities.get(token) !== cap || cap.expiresAt <= now()) return failure(403, "expired_token", "Media access is unavailable or expired.");
            if (!body) return failure(404, "provider_not_found", "Media is unavailable.");
            return { status: 200, body, headers: { "content-type": cap.mimeType, "content-length": String(body.byteLength), "cache-control": "no-store", "x-content-type-options": "nosniff" } };
          }
          const contentType = Object.entries(request.headers ?? {}).find(([name]) => name.toLowerCase() === "content-type")?.[1];
          if (!(request.body instanceof Uint8Array) || request.body.byteLength !== cap.bytes || contentType !== cap.mimeType) {
            return failure(400, "invalid_request", "Media size or content type does not match.");
          }
          // Copy before awaiting storage so caller mutation cannot change admitted bytes.
          const body = new Uint8Array(request.body);
          const old = await blobs.get(cap.key);
          if (capabilities.get(token) !== cap || cap.expiresAt <= now()) return failure(403, "expired_token", "Media access is unavailable or expired.");
          if (old && hash(old) !== hash(body)) return failure(409, "input_stale", "Media bytes do not match the previous upload.");
          if (!old) await blobs.put(cap.key, body);
          return { status: 204, body: null, headers: { "cache-control": "no-store" } };
        } catch {
          // Filesystem errors may contain private object keys. Do not expose them.
          return failure(500, "internal", "Media storage is unavailable.");
        }
      });
    },
    async assemble({ keys, key, mimeType, maxDurationMs }) {
      if (!Array.isArray(keys) || !keys.length || !Number.isFinite(maxDurationMs) || maxDurationMs <= 0 || typeof key !== "string" || !key || typeof mimeType !== "string" || !mimeType.startsWith("video/")) throw invalid();
      return mutate(async () => {
        const chunks = [];
        for (const part of keys) {
          const bytes = await blobs.get(part);
          if (!bytes?.byteLength) throw invalid();
          chunks.push(bytes);
        }
        // MediaRecorder chunks are fragments of ONE container, not separate videos.
        const body = Buffer.concat(chunks);
        const dir = await mkdtemp(join(tmpdir(), "aerobeat-workout-media-"));
        try {
          const input = join(dir, "recording");
          await writeFile(input, body, { mode: 0o600 });
          let probe;
          try {
            const { stdout } = await run(ffprobe, ["-v", "error", "-show_entries", "stream=codec_type,duration:format=duration:packet=pts_time,duration_time", "-of", "json", input], { timeout: 30_000, maxBuffer: 32 * 1024 * 1024, encoding: "utf8" });
            probe = JSON.parse(stdout);
          } catch {
            throw new ServiceError("unsupported_format", "Recording media could not be inspected.");
          }
          const streams = probe.streams ?? [];
          if (!streams.some((s) => s.codec_type === "video") || streams.some((s) => s.codec_type === "audio")) throw invalid();
          // Browser WebM often lacks a duration header. Packet timestamps measure
          // the continuous stream even then; no per-chunk decoding is attempted.
          let first = Infinity;
          let last = -Infinity;
          for (const packet of probe.packets ?? []) {
            const pts = Number(packet.pts_time);
            const duration = Number(packet.duration_time);
            if (Number.isFinite(pts)) {
              first = Math.min(first, pts);
              last = Math.max(last, pts + (Number.isFinite(duration) && duration > 0 ? duration : 0));
            }
          }
          const durations = [probe.format?.duration, ...streams.map((s) => s.duration)].map(Number).filter(Number.isFinite);
          if (Number.isFinite(first) && Number.isFinite(last)) durations.push(last - first);
          const durationMs = Math.max(0, ...durations) * 1000;
          if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > maxDurationMs) throw invalid();
          await blobs.put(key, body);
          return { bytes: body.byteLength, durationMs };
        } finally {
          await rm(dir, { recursive: true, force: true });
        }
      });
    },
  };
}
