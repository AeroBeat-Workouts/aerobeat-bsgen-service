// @ts-check
// Provider seam.
//
// A provider answers three questions and nothing more: what is this thing, hand me
// its audio, and what is that audio's fingerprint. Retry, caching, hashing policy
// and packaging stay in the pipeline.
//
// Providers are NEVER pinned to a storage or repo choice. The BeatSaver adapter
// lives here because BeatSaver is a data source, not a vendor we are betting on.
//
// Audio is transient. `audio()` gives the caller a path and the caller must not
// retain it beyond the job. The service never stores provider audio.

/**
 * @typedef {object} SongRef
 * @property {string} provider
 * @property {string} mapId
 */

/**
 * @typedef {object} SongMetadata
 * @property {SongRef} ref
 * @property {string} title
 * @property {string} artist
 * @property {number | null} bpm
 * @property {number | null} durationSeconds
 * @property {string[]} difficulties
 * @property {string} archiveDigest   sha256 of the provider archive; part of cache identity
 * @property {string|null} [sourceVersionHash]
 * @property {string} [sourceDownloadUrl]
 * @property {string} [sourceVersionVerifiedAt]
 */

/**
 * @typedef {object} AudioHandle
 * @property {string} path            Filesystem path, valid for the duration of the job.
 * @property {"archive" | "audio"} [kind]  "archive" (default): a Beat Saber zip the
 *   pipeline extracts the song from. "audio": a plain audio file, used as-is.
 * @property {boolean} [deliverAudio]  True when the client cannot fetch this audio
 *   itself (YouTube in a browser). The pipeline then keeps the audio, under a 24 h
 *   expiry, so it can be sent once alongside the charts.
 * @property {string} sha256
 * @property {string} [audioSha256]
 * @property {string} [entry]
 * @property {string} [sourceVersionHash]
 * @property {string} [sourceDownloadUrl]
 * @property {string} [sourceVersionVerifiedAt]
 * @property {() => Promise<void>} dispose  Caller must dispose when the job ends.
 */

/**
 * @typedef {SongRef & {inputDigest?:string, archiveDigest?:string, sourceVersionHash?:string, sourceDownloadUrl?:string, sourceVersionVerifiedAt?:string}} KnownArchive
 * @typedef {{archiveSha256:string, audioSha256:string, entry:string, knownArchives?:KnownArchive[], sourceVersionHash?:string, sourceDownloadUrl?:string}} SourceRequest
 * @typedef {{sourceVersionHash:string, sourceDownloadUrl:string, sourceVersionVerifiedAt:string, entry:string}} VerifiedSource
 * @typedef {object} Provider
 * @property {(ref: SongRef, options?: {knownArchives?:KnownArchive[]}) => Promise<SongMetadata>} resolve
 * @property {(ref: SongRef, options: SourceRequest) => Promise<VerifiedSource>} [resolveSource]
 * @property {(ref: SongRef, metadata?: SongMetadata) => Promise<AudioHandle>} audio
 */

/**
 * @param {Record<string, unknown>} impl
 */
export function assertProvider(impl) {
  for (const method of ["resolve", "audio"]) {
    if (typeof impl[method] !== "function") {
      throw new Error(`provider is missing required method: ${method}`);
    }
  }
}