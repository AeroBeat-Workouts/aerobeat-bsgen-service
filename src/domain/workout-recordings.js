// Private, whole-playlist recording control. No pose measurements are fabricated.
import { randomUUID, createHash } from "node:crypto";
import { ServiceError } from "./errors.js";

// LOCAL TEST defaults only: production must explicitly choose playable playlist caps.
// In particular128MiB cannot represent a typical30-minute two-camera workout.
export const RECORDING_DEFAULTS = Object.freeze({ maxChunkBytes: 8 * 1024 ** 2, maxSessionBytes: 128 * 1024 ** 2,
  maxChunks: 2048, maxDurationMs: 3_600_000, heartbeatMs: 15_000, uploadWindowMs: 86_400_000, startDelayMs: 3000, finalizationGraceMs: 600_000 });
const bad = (message) => { throw new ServiceError("invalid_request", message); };
const conflict = (message) => { throw new ServiceError("input_stale", message); };
const missing = () => { throw new ServiceError("provider_not_found", "Recording not found"); };
const text = (v, n = 200) => typeof v === "string" && v.length > 0 && v.length <= n;
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const digest = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const integer = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;

/** store.transact serializes and atomically publishes one athlete snapshot.
 * media must assemble ONE ordered container, validate silent video and revoke issued
 * capabilities on delete. Local implementations are reference runtime, not AWS wiring.
 */
export function createWorkoutRecordings({ store, media, settings, now = Date.now }) {
  if (!store || !media || ["read", "transact"].some((m) => typeof store[m] !== "function") || ["presignPut", "presignGet", "assemble", "revoke", "delete"].some((m) => typeof media[m] !== "function")) throw new Error("Recording storage adapter is incomplete");
  const limits = async () => {
    const config = settings ? await settings.all() : {};
    return Object.fromEntries(Object.entries(RECORDING_DEFAULTS).map(([k, fallback]) => {
      const value = config[`recordings.${k}`];
      return [k, integer(value, 1, Number.MAX_SAFE_INTEGER) ? value : fallback];
    }));
  };
  const pro = (tier) => { if (tier !== "paid" && tier !== "admin") throw new ServiceError("forbidden_tier", "Recording creation requires Pro"); };
  const session = (state, id) => { const s = Object.hasOwn(state.sessions, id) && state.sessions[id]; if (!s || s.deleted || s.replaced) missing(); return s; };
  const device = (s, id) => { const d = Object.hasOwn(s.devices, id) && s.devices[id]; if (!d || d.removed) missing(); return d; };
  const camera = (s, id) => { const d = device(s, id); if (d.role === "player") bad("Camera required"); return d; };
  const command = (s, extra = {}) => ({ sessionId: s.id, recordingId: s.id, limits: s.limits, state: s.state, version: s.version, serverTimeMs: now(),
    ...(s.startAtMs ? { startAtMs: s.startAtMs } : {}), ...(s.endAtMs ? { stopAtMs: s.endAtMs, reason: s.reason } : {}),
    replacesId: s.replacesId ?? null, reservedSlot: s.reservedSlot ?? null,
    cameras: Object.values(s.devices).filter((d) => d.role !== "player" && !d.removed).map((d) => ({ deviceId: d.id, role: d.role, ready: d.ready && now() - d.seenAt <= s.limits.heartbeatMs })), ...extra });
  const allKeys = (s) => Object.values(s.devices).flatMap((d) => [...Object.values(d.chunks ?? {}).map((c) => c.key), ...(d.videoKey ? [d.videoKey] : [])]);
  const discard = (state, s) => {
    const keys = allKeys(s); const id = s.id, version = s.version + 1;
    for (const key of keys) media.revoke(key);
    for (const field of Object.keys(s)) delete s[field];
    Object.assign(s, { id, version, deleted: true, state: "ended", devices: {} });
    state.slots = state.slots.filter((slot) => slot !== id); state.cleanup.push(...keys);
  };
  const commitIfComplete = (state, s) => {
    if (s.committed || s.state !== "ended" || !s.expectedDevices?.every((id) => s.devices[id].finalized || s.devices[id].removed) || !s.expectedDevices.some((id) => s.devices[id].finalized)) return;
    const old = s.replacesId && state.sessions[s.replacesId];
    if (old && !old.deleted && !old.replaced) { discard(state, old); old.replaced = true; }
    state.slots = state.slots.filter((id) => id !== s.replacesId); state.slots.push(s.id);
    s.committed = true; s.feedbackState = "partial"; // Saved media; no analysis worker configured.
    state.cleanup.push(...Object.values(s.devices).flatMap((d) => Object.values(d.chunks).map((c) => c.key)));
  };
  async function clean(a) {
    await store.transact(a, async (state) => {
      for (const s of Object.values(state.sessions)) {
        if (s.deleted || s.replaced || s.committed) continue;
        if (s.state === "ended" && now() - s.endAtMs > s.limits.finalizationGraceMs) {
          for (const id of s.expectedDevices ?? []) {
            const d = s.devices[id];
            if (!d.finalized && !d.removed && now() - Math.max(d.seenAt, d.lastUploadAt ?? 0) > s.limits.finalizationGraceMs) { d.removed = true; d.ready = false; s.version++; }
          }
          commitIfComplete(state, s);
        }
        if (!s.committed && now() > s.expiresAt) discard(state, s);
      }
      const remaining = [];
      for (const key of new Set(state.cleanup)) { try { await media.delete(key); } catch { remaining.push(key); } }
      state.cleanup = remaining;
    });
  }
  function retry(s, operation, body, fn) {
    if (!text(body?.requestId, 128)) bad("requestId required");
    const prior = s.requests[`${operation}:${body.requestId}`];
    if (prior) { if (prior.hash !== digest(body)) conflict("requestId payload changed"); return command(s); }
    fn(); s.requests[`${operation}:${body.requestId}`] = { hash: digest(body) }; return command(s);
  }
  const feedback = (s) => ({ id: s.id, sessionId: s.id, recordingId: s.id, limits: s.limits, state: s.feedbackState ?? "uploading", createdAt: s.createdAt,
    durationSec: Math.max(0, ...Object.values(s.devices).map((d) => (d.durationMs ?? 0) / 1000)),
    cameraCount: Object.values(s.devices).filter((d) => d.videoKey).length,
    views: Object.values(s.devices).filter((d) => d.role !== "player").map((d) => ({ view: d.role, state: d.finalized ? (d.partial ? "partial" : "complete") : d.removed ? "missing" : "uploading", offsetMs: d.offsetMs ?? null, alignment: d.alignment ?? "unknown" })),
    analysis: { status: "unavailable", reason: "analysis_worker_not_configured", version: null, observations: [], pointer: null }, comparisons: [],
    retryable: !s.committed && now() < s.expiresAt });

  return {
    limits,
    async list(a) {
      await clean(a); const state = await store.read(a);
      const active = Object.values(state.sessions).find((s) => !s.deleted && !s.replaced && !s.committed);
      return { limit: 3, slots: state.slots.map((id) => feedback(state.sessions[id])), reservation: active ? command(active) : null, limits: await limits() };
    },
    async create(a, tier, body) {
      pro(tier); if (!text(body?.requestId, 128)) bad("requestId required"); await clean(a);
      const caps = await limits();
      return store.transact(a, async (state) => {
        const previous = state.requests[`create:${body.requestId}`];
        if (previous) return command(session(state, previous));
        let s = Object.values(state.sessions).find((v) => !v.deleted && !v.replaced && !v.committed);
        if (!s) {
          const id = randomUUID();
          s = { id, createdAt: new Date(now()).toISOString(), expiresAt: now() + caps.uploadWindowMs, limits: caps, devices: {}, requests: {}, state: "ready", version: 0 };
          state.sessions[id] = s;
        }
        state.requests[`create:${body.requestId}`] = s.id;
        return command(s);
      });
    },
    async register(a, tier, id, body) {
      pro(tier);
      return store.transact(a, async (state) => {
        const s = session(state, id);
        if (s.state !== "ready" || now() > s.expiresAt) conflict("Setup is no longer open");
        if (!["front", "side", "player"].includes(body?.role) || body.consentVersion !== 1) bad("Explicit recording consentVersion 1 and role required");
        if (Object.keys(s.devices).length >= 8) bad("Device limit reached");
        if (body.role !== "player" && Object.values(s.devices).some((d) => !d.removed && d.role === body.role)) conflict("Camera role already registered");
        const d = { id: randomUUID(), role: body.role, consentVersion: 1, ready: body.ready === true, seenAt: now(), chunks: {} };
        s.devices[d.id] = d; s.version++;
        return command(s, { deviceId: d.id });
      });
    },
    async heartbeat(a, id, deviceId, body) {
      return store.transact(a, async (state) => {
        const s = session(state, id), d = device(s, deviceId);
        if (body && Object.hasOwn(body, "paused")) {
          if (typeof body.paused !== "boolean") bad("paused must be boolean");
          if (s.controllerId !== deviceId) conflict("Controlling player required for pause");
          if (!s.startAtMs || now() < s.startAtMs || !["scheduled", "recording", "paused"].includes(s.state)) conflict("Session cannot change pause state");
          const next = body.paused ? "paused" : "recording";
          if (s.state !== next) { s.state = next; s.version++; }
        }
        d.seenAt = now(); if (d.ready !== (body?.ready === true)) { d.ready = body?.ready === true; s.version++; }
        return command(s, { deviceId });
      });
    },
    async removeDevice(a, id, deviceId) {
      const result = await store.transact(a, async (state) => {
        const s = session(state, id), d = Object.hasOwn(s.devices, deviceId) && s.devices[deviceId]; if (!d) missing();
        d.removed = true; d.ready = false; s.version++; commitIfComplete(state, s); return command(s);
      });
      await clean(a); return result;
    },
    async start(a, tier, id, body) {
      pro(tier);
      return store.transact(a, async (state) => {
        const s = session(state, id);
        return retry(s, "start", body, () => {
          const d = device(s, body.deviceId);
          if (s.state !== "ready" || now() > s.expiresAt) conflict("Session cannot start");
          if (body.fullPlaylist !== true || !text(body.playlistId) || !Array.isArray(body.queue) || !body.queue.length || body.queue.length > 200) bad("Whole playlist required");
          const views = Object.values(s.devices).filter((v) => !v.removed && v.role !== "player");
          if (!views.length || views.some((v) => !v.ready || now() - v.seenAt > s.limits.heartbeatMs)) conflict("All registered cameras must be ready");
          s.expectedDevices = views.map((v) => v.id); s.controllerId = d.id; s.playlistId = body.playlistId;
          s.replacesId = state.slots.length === 3 ? state.slots[0] : null;
          s.reservedSlot = s.replacesId ?? s.id; s.state = "scheduled"; s.startAtMs = now() + s.limits.startDelayMs; s.version++;
        });
      });
    },
    async end(a, id, body) {
      return store.transact(a, async (state) => {
        const s = session(state, id);
        return retry(s, "end", body, () => {
          if (s.controllerId !== body.deviceId) conflict("Controlling player required");
          if (s.state === "ended") conflict("Session already ended");
          if (!s.startAtMs) conflict("Session has not started");
          if (!["complete", "early_end", "camera_failure"].includes(body.reason)) bad("Invalid end reason");
          if (body.markers !== undefined && (!Array.isArray(body.markers) || body.markers.length > 2048 || body.markers.some((m) => !m || !["song", "pause", "resume", "end"].includes(m.type) || !finite(m.atMs)))) bad("Invalid timeline markers");
          s.markers = body.markers ?? []; s.state = "ended"; s.endAtMs = now(); s.reason = body.reason; s.version++;
        });
      });
    },
    async declare(a, id, deviceId, body) {
      return store.transact(a, async (state) => {
        const s = session(state, id), d = camera(s, deviceId);
        if (!s.expectedDevices?.includes(deviceId) || s.committed || d.finalized || now() > s.expiresAt) conflict("Upload is closed");
        if (!integer(body?.index, 0, s.limits.maxChunks - 1) || !integer(body.byteSize, 1, s.limits.maxChunkBytes) || !finite(body.elapsedMs) || body.elapsedMs < 0 || body.elapsedMs > s.limits.maxDurationMs || !/^video\/(webm|mp4)(;codecs=[a-zA-Z0-9., -]+)?$/.test(body.mimeType)) bad("Invalid chunk declaration");
        const payload = { index: body.index, byteSize: body.byteSize, mimeType: body.mimeType, elapsedMs: body.elapsedMs };
        let c = d.chunks[body.index];
        if (c && c.hash !== digest(payload)) conflict("Chunk sequence payload changed");
        if (!c) {
          const total = Object.values(s.devices).flatMap((v) => Object.values(v.chunks)).reduce((n, v) => n + v.byteSize, 0);
          if (total + body.byteSize > s.limits.maxSessionBytes) throw new ServiceError("quota_exhausted", "Recording byte limit reached");
          c = { ...payload, hash: digest(payload), key: `workout-recordings/${s.id}/${deviceId}/${body.index}`, objectRef: randomUUID() }; d.chunks[body.index] = c;
        }
        d.lastUploadAt = now();
        const signed = await media.presignPut(c.key, c.byteSize, c.mimeType);
        return { ...signed, objectRef: c.objectRef, index: c.index, limits: s.limits };
      });
    },
    async finalize(a, id, deviceId, body) {
      const result = await store.transact(a, async (state) => {
        const s = session(state, id), d = camera(s, deviceId);
        if (d.finalized) { if (d.finalizeHash !== digest(body)) conflict("Finalization payload changed"); return feedback(s); }
        if (s.state !== "ended" || s.committed || !s.expectedDevices?.includes(deviceId) || now() > s.expiresAt) conflict("Session cannot finalize");
        if (!Array.isArray(body?.chunks) || !body.chunks.length || body.chunks.length > s.limits.maxChunks || body.chunks.length !== Object.keys(d.chunks).length) bad("Complete ordered chunk manifest required");
        for (let i = 0; i < body.chunks.length; i++) {
          const c = body.chunks[i], declared = d.chunks[i];
          if (!c || !declared || c.index !== i || c.objectRef !== declared.objectRef || c.byteSize !== declared.byteSize || c.elapsedMs !== declared.elapsedMs || (i && c.elapsedMs < body.chunks[i - 1].elapsedMs)) bad("Invalid ordered chunk manifest");
        }
        if (!finite(body.actualStartMs) || !finite(body.actualEndMs) || body.actualEndMs <= body.actualStartMs || body.actualEndMs - body.actualStartMs > s.limits.maxDurationMs || !finite(body.clockUncertaintyMs) || body.clockUncertaintyMs < 0 || !finite(body.elapsedMs) || body.elapsedMs <= 0 || body.elapsedMs > s.limits.maxDurationMs) bad("Invalid media timing");
        if (!Array.isArray(body.pauses ?? []) || (body.pauses ?? []).length > 2048 || (body.pauses ?? []).some((p) => !p || !finite(p.startMs) || !finite(p.endMs) || p.startMs < body.actualStartMs || p.endMs > body.actualEndMs || p.endMs < p.startMs)) bad("Invalid pauses");
        const chunks = Object.values(d.chunks).sort((x, y) => x.index - y.index);
        if (chunks.some((c) => c.mimeType !== chunks[0].mimeType) || body.mimeType !== chunks[0].mimeType) bad("MIME changed within stream");
        const key = `workout-recordings/${s.id}/${deviceId}/video`;
        // Keep cleanup intent on any later failure; old slot remains untouched.
        const assembled = await media.assemble({ keys: chunks.map((c) => c.key), key, mimeType: body.mimeType, maxDurationMs: s.limits.maxDurationMs });
        d.videoKey = key; d.mimeType = body.mimeType; d.durationMs = assembled.durationMs; d.partial = body.partial === true;
        d.offsetMs = body.actualStartMs - s.startAtMs; d.alignment = body.clockUncertaintyMs <= 100 ? "approximate" : "independent_only";
        d.timing = { actualStartMs: body.actualStartMs, actualEndMs: body.actualEndMs, clockUncertaintyMs: body.clockUncertaintyMs, pauses: body.pauses ?? [] };
        d.finalized = true; d.finalizeHash = digest(body); s.version++;
        commitIfComplete(state, s);
        return feedback(s);
      });
      await clean(a); return result;
    },
    async get(a, id) { await clean(a); const state = await store.read(a); return feedback(session(state, id)); },
    async playback(a, id, view) {
      if (!["front", "side"].includes(view)) bad("Invalid view");
      return store.transact(a, async (state) => {
        const s = session(state, id); const d = Object.values(s.devices).find((v) => v.role === view && v.finalized);
        if (!d) missing();
        return { ...(await media.presignGet(d.videoKey, d.mimeType)), sessionId: s.id, recordingId: s.id, limits: s.limits, view, mimeType: d.mimeType, offsetMs: d.offsetMs, alignment: d.alignment };
      });
    },
    async delete(a, id) {
      const caps = await store.transact(a, async (state) => {
        const s = Object.hasOwn(state.sessions, id) && state.sessions[id]; const frozen = s?.limits;
        if (s && !s.deleted) discard(state, s); return frozen;
      });
      await clean(a); return { deleted: true, state: "deleted", limits: caps ?? await limits() };
    },
    async forget(a) { await store.transact(a, async (state) => { for (const s of Object.values(state.sessions)) if (!s.deleted) discard(state, s); }); await clean(a); },
    sweep: clean,
  };
}
