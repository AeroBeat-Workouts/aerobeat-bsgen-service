// Private, whole-playlist recording control. No pose measurements are fabricated.
import { randomUUID, createHash } from "node:crypto";
import { ServiceError } from "./errors.js";
import { compareWorkoutVideoAnalyses } from "./workout-video-analysis.js";

// LOCAL TEST defaults only: production must explicitly choose playable playlist caps.
// In particular128MiB cannot represent a typical30-minute two-camera workout.
export const RECORDING_DEFAULTS = Object.freeze({ maxChunkBytes: 8 * 1024 ** 2, maxSessionBytes: 128 * 1024 ** 2,
  maxChunks: 2048, maxDurationMs: 3_600_000, captureTailAllowanceMs: 15_000, heartbeatMs: 15_000, uploadWindowMs: 86_400_000, startDelayMs: 3000, finalizationGraceMs: 600_000 });
// Logical workout time is capped separately from bounded encoder-start/stop tail.
// The tail is a protocol constant, never an operator/client setting.
const effectiveLimits = (frozen = {}) => ({ ...RECORDING_DEFAULTS, ...frozen,
  maxDurationMs: Math.min(frozen.maxDurationMs ?? RECORDING_DEFAULTS.maxDurationMs, RECORDING_DEFAULTS.maxDurationMs),
  captureTailAllowanceMs: RECORDING_DEFAULTS.captureTailAllowanceMs });
const rawDurationLimit = (caps) => caps.maxDurationMs + caps.captureTailAllowanceMs;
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
export function createWorkoutRecordings({ store, media, settings, enqueueFinalization, previewAnalysis, now = Date.now }) {
  if (!store || !media || ["read", "transact"].some((m) => typeof store[m] !== "function") || ["presignPut", "presignGet", "assemble", "revoke", "delete"].some((m) => typeof media[m] !== "function")) throw new Error("Recording storage adapter is incomplete");
  const limits = async () => {
    const config = settings ? await settings.all() : {};
    return effectiveLimits(Object.fromEntries(Object.entries(RECORDING_DEFAULTS).map(([k, fallback]) => {
      const value = config[`recordings.${k}`];
      return [k, integer(value, 1, Number.MAX_SAFE_INTEGER) ? value : fallback];
    })));
  };
  const pro = (tier) => { if (tier !== "paid" && tier !== "admin") throw new ServiceError("forbidden_tier", "Recording creation requires Pro"); };
  const session = (state, id) => { const s = Object.hasOwn(state.sessions, id) && state.sessions[id]; if (!s || s.deleted || s.replaced) missing(); s.limits = effectiveLimits(s.limits); return s; };
  const device = (s, id) => { const d = Object.hasOwn(s.devices, id) && s.devices[id]; if (!d || d.removed) missing(); return d; };
  const camera = (s, id) => { const d = device(s, id); if (d.role === "player") bad("Camera required"); return d; };
  const command = (s, extra = {}) => ({ sessionId: s.id, recordingId: s.id, limits: effectiveLimits(s.limits), state: s.state, version: s.version, serverTimeMs: now(),
    ...(s.startAtMs ? { startAtMs: s.startAtMs } : {}), ...(s.endAtMs ? { stopAtMs: s.endAtMs, reason: s.reason } : {}),
    replacesId: s.replacesId ?? null, reservedSlot: s.reservedSlot ?? null,
    cameras: Object.values(s.devices).filter((d) => d.role !== "player" && !d.removed).map((d) => ({ deviceId: d.id, kind: d.kind, role: d.role, ready: d.ready && now() - d.seenAt <= s.limits.heartbeatMs })), ...extra });
  function queueCleanup(state, s, includeVideo = false) {
    for (const d of Object.values(s.devices)) {
      for (const c of Object.values(d.chunks ?? {})) {
        state.cleanup.push(c.key);
        if (c.putExpiresAt > now()) {
          state.cleanupTiming ??= {};
          const timing = state.cleanupTiming[c.key] ??= { putExpiresAt: 0, retryAfter: 0 };
          timing.putExpiresAt = Math.max(timing.putExpiresAt, c.putExpiresAt + 1000);
        }
      }
      if (includeVideo && d.videoKey) state.cleanup.push(d.videoKey);
    }
  }
  const discard = (state, s) => {
    queueCleanup(state, s, true); const id = s.id, version = s.version + 1;
    for (const field of Object.keys(s)) delete s[field];
    Object.assign(s, { id, version, deleted: true, state: "ended", devices: {} });
    state.slots = state.slots.filter((slot) => slot !== id);
  };
  const commitIfComplete = (state, s) => {
    if (s.committed || s.state !== "ended" || !s.expectedDevices?.every((id) => s.devices[id].finalized || s.devices[id].removed) || !s.expectedDevices.some((id) => s.devices[id].finalized)) return;
    const old = s.replacesId && state.sessions[s.replacesId];
    if (old && !old.deleted && !old.replaced) { discard(state, old); old.replaced = true; }
    state.slots = state.slots.filter((id) => id !== s.replacesId); state.slots.push(s.id);
    s.committed = true; s.feedbackState = "partial"; // Saved media; no analysis worker configured.
    queueCleanup(state, s);
  };
  async function clean(a) {
    await store.transact(a, async (state) => {
      for (const s of Object.values(state.sessions)) {
        if (s.deleted || s.replaced || s.committed) continue;
        if (s.state === "ended" && now() - s.endAtMs > s.limits.finalizationGraceMs) {
          for (const id of s.expectedDevices ?? []) {
            const d = s.devices[id];
            if (!d.finalized && !d.removed && !d.pendingFinalization && now() - Math.max(d.seenAt, d.lastUploadAt ?? 0) > s.limits.finalizationGraceMs) { d.removed = true; d.ready = false; s.version++; }
          }
          commitIfComplete(state, s);
        }
        if (!s.committed && now() > s.expiresAt) discard(state, s);
      }
      return [...new Set(state.cleanup)].filter(key => !(state.cleanupTiming?.[key]?.retryAfter > now()));
    }).then(async (keys) => {
      // Remote side effects must not run inside a retried S3 CAS callback.
      const removed = new Set(); let revocationFailed = false;
      for (const key of keys) {
        try { await media.revoke(key); }
        catch { revocationFailed = true; continue; }
        try { await media.delete(key); removed.add(key); } catch { /* Retain cleanup intent. */ }
      }
      if (removed.size) await store.transact(a, async (state) => {
        state.cleanup = state.cleanup.filter(key => {
          if (!removed.has(key)) return true;
          const timing = state.cleanupTiming?.[key];
          if (timing?.putExpiresAt > now()) { timing.retryAfter = timing.putExpiresAt; return true; }
          if (state.cleanupTiming) delete state.cleanupTiming[key];
          return false;
        });
      });
      if (revocationFailed) throw new ServiceError("compute_unavailable", "Private recording access revocation needs retry");
    });
  }
  function retry(s, operation, body, fn) {
    if (!text(body?.requestId, 128)) bad("requestId required");
    const prior = s.requests[`${operation}:${body.requestId}`];
    if (prior) { if (prior.hash !== digest(body)) conflict("requestId payload changed"); return command(s); }
    fn(); s.requests[`${operation}:${body.requestId}`] = { hash: digest(body) }; return command(s);
  }
  const unavailableAnalysis = (reason = "analysis_worker_not_configured") => ({ status: "unavailable", reason, version: null, observations: [], pointer: null });
  async function previewCommand(result) {
    if (previewAnalysis === undefined) return result;
    // Advisory read only, after the athlete mutation commits. Availability is not
    // model readiness; no warning is persisted, and preview cannot block capture.
    try {
      const decision = await previewAnalysis();
      if (decision?.status !== "refused") return result;
      const reason = ["monthly_compute_budget", "analysis_busy", "analysis_configuration", "analysis_cost_overrun"].includes(decision.reason)
        ? decision.reason : "analysis_preview_unavailable";
      return { ...result, analysis: { ...unavailableAnalysis(reason),
        ...(reason === "monthly_compute_budget" ? { message: "Analysis is paused this month.",
          ...(Number.isSafeInteger(decision.nextMonthAtMs) && decision.nextMonthAtMs > 0 ? { nextMonthAtMs: decision.nextMonthAtMs } : {}) } : {}) } };
    } catch {
      return { ...result, analysis: unavailableAnalysis("analysis_preview_unavailable") };
    }
  }
  const eventsAvailable = (s, d) => Array.isArray(s.scoredHitTimesMs) && Array.isArray(d.timing?.pauses);
  function finishDevice(state, s, d, body, assembled) {
    // Keep the actual raw timing/duration; logical analysis gets a separate cutoff.
    d.mimeType = body.mimeType; d.durationMs = assembled.durationMs; d.partial = body.partial === true;
    d.offsetMs = body.actualStartMs - s.startAtMs; d.alignment = body.clockUncertaintyMs <= 100 ? "approximate" : "independent_only";
    d.timing = { actualStartMs: body.actualStartMs, actualEndMs: body.actualEndMs, clockUncertaintyMs: body.clockUncertaintyMs,
      ...(body.pauses === undefined ? {} : { pauses: structuredClone(body.pauses) }) };
    d.finalized = true; d.finalizeHash = digest(body);
    d.analysis = { ...unavailableAnalysis(), scoredHitEventsAvailable: eventsAvailable(s, d) };
    delete d.pendingFinalization; delete d.processingId; delete d.processingUntil;
    s.version++; commitIfComplete(state, s);
  }
  function updateComparisons(state, s, d) {
    s.comparisons = (s.comparisons ?? []).filter(v => v.view !== d.role);
    // Owner-selected context only; scalar changes never imply improvement.
    if (!s.comparisonContext) return;
    for (const previousId of [...state.slots].reverse()) {
      const previous = state.sessions[previousId];
      if (!previous || previous.deleted || previous.replaced || previousId === s.id || digest(previous.comparisonContext ?? null) !== digest(s.comparisonContext)) continue;
      const priorView = Object.values(previous.devices).find(v => !v.removed && v.role === d.role && v.analysis);
      const comparison = compareWorkoutVideoAnalyses(d.analysis, priorView?.analysis, { sameOwner: true, sameSetup: true, sameMode: true });
      if (comparison.comparable && Object.keys(comparison.deltas).length) {
        s.comparisons.push({ ...comparison, previousRecordingId: previousId, contextSource: "owner_selected" });
        break;
      }
    }
  }
  function analysisTiming(s, d) {
    const caps = effectiveLimits(s.limits);
    // Legacy sessions without elapsed may use their persisted end timestamp; no
    // known end means no safe analysis window, not permission to analyze raw tail.
    const endedElapsedMs = finite(s.elapsedMs) ? s.elapsedMs : finite(s.endAtMs) ? s.endAtMs - s.startAtMs : 0;
    const logicalElapsedMs = Math.max(0, Math.min(endedElapsedMs, caps.maxDurationMs));
    const logicalEndAtMs = s.startAtMs + logicalElapsedMs;
    const pauses = d.timing.pauses;
    const available = eventsAvailable(s, d);
    const completedPauseMs = (epoch) => (pauses ?? []).reduce((sum, p) => sum + (p.endMs <= epoch ? p.endMs - p.startMs : 0), 0);
    // Cutoff projection includes even a partial encoder pause at the logical end.
    // Hit mapping below still subtracts COMPLETED pauses only, exactly once.
    const pausedBeforeEndMs = (pauses ?? []).reduce((sum, p) => sum + Math.max(0, Math.min(p.endMs, logicalEndAtMs) - p.startMs), 0);
    const projectedEndMs = logicalElapsedMs - (d.timing.actualStartMs - s.startAtMs) - pausedBeforeEndMs;
    const unknownClockEndMs = Array.isArray(pauses) ? Infinity
      : Math.max(0, d.durationMs - Math.max(0, d.timing.actualEndMs - logicalEndAtMs));
    const analysisEndMs = Math.max(0, Math.min(RECORDING_DEFAULTS.maxDurationMs, projectedEndMs, unknownClockEndMs));
    const scoredHitTimesMs = available ? s.scoredHitTimesMs.flatMap(hit => {
      const epoch = s.startAtMs + hit;
      if (hit < 0 || hit > logicalElapsedMs || pauses.some(p => epoch >= p.startMs && epoch < p.endMs)) return [];
      const videoHit = epoch - d.timing.actualStartMs - completedPauseMs(epoch);
      return finite(videoHit) && videoHit >= 0 && videoHit <= d.durationMs && videoHit <= analysisEndMs ? [videoHit] : [];
    }) : [];
    return { scoredHitTimesMs, scoredHitEventsAvailable: available, analysisEndMs };
  }
  function combinedAnalysis(s) {
    const views = Object.values(s.devices).filter((d) => !d.removed && d.analysis).map((d) => {
      const { scoredHitTimesMs: privateHits, ...analysis } = d.analysis;
      return { ...analysis, scoredHitEventsAvailable: eventsAvailable(s, d), view: d.role };
    });
    const scoredHitEventsAvailable = views.length > 0 && views.every(v => v.scoredHitEventsAvailable);
    if (!views.length) return { ...unavailableAnalysis(), scoredHitEventsAvailable };
    const monthly = views.find(v => v.reason === "monthly_compute_budget");
    const status = views.some((v) => v.status === "processing") ? "processing" : views.some((v) => v.status === "queued") ? "queued" : views.some((v) => ["ready", "partial"].includes(v.status)) ? "partial" : views.some((v) => v.status === "insufficient_visibility") ? "insufficient_visibility" : "unavailable";
    return { status, reason: monthly?.reason ?? views.find((v) => v.reason)?.reason ?? null,
      ...(monthly ? { message: "Analysis is paused this month.", ...(Number.isSafeInteger(monthly.nextMonthAtMs) && monthly.nextMonthAtMs > 0 ? { nextMonthAtMs: monthly.nextMonthAtMs } : {}) } : {}),
      version: views.find((v) => v.metricVersion)?.metricVersion ?? null,
      observations: views.flatMap((v) => (v.observations ?? []).map((o) => ({ ...o, view: v.view }))), pointer: views.find((v) => v.pointer)?.pointer ?? null, views, scoredHitEventsAvailable };
  }
  const feedback = (s) => ({ id: s.id, sessionId: s.id, recordingId: s.id, limits: effectiveLimits(s.limits), state: s.feedbackState ?? "uploading", createdAt: s.createdAt,
    durationSec: Math.max(0, ...Object.values(s.devices).map((d) => (d.durationMs ?? 0) / 1000)),
    cameraCount: Object.values(s.devices).filter((d) => d.finalized && d.videoKey).length,
    views: Object.values(s.devices).filter((d) => d.role !== "player").map((d) => ({ view: d.role, state: d.finalized ? (d.partial ? "partial" : "complete") : d.removed ? "missing" : "uploading", offsetMs: d.offsetMs ?? null, alignment: d.alignment ?? "unknown" })),
    analysis: combinedAnalysis(s), comparisons: s.comparisons ?? [], comparisonContext: s.comparisonContext ?? null,
    retryable: !s.committed && now() < s.expiresAt });

  return {
    limits,
    // Account rights read the same owner-bound snapshot as private playback. Do not
    // sweep first: that would delete still-owned source chunks during an export.
    async export(a) {
      const state = await store.read(a), sessions = [], files = [];
      for (const s of Object.values(state.sessions)) {
        if (s.deleted || s.replaced) continue;
        sessions.push(structuredClone(s));
        for (const [deviceId, d] of Object.entries(s.devices)) {
          const prefix = `workout-recordings/${s.id}/${deviceId}/`;
          const candidates = Object.entries(d.chunks ?? {}).map(([index, c]) => ({ key: c.key, expected: `${prefix}${index}`, mimeType: c.mimeType, kind: "recording-chunk" }));
          if (d.videoKey) candidates.push({ key: d.videoKey, expected: `${prefix}video`, mimeType: d.mimeType, kind: "recording-video" });
          for (const file of candidates) {
            if (file.key !== file.expected) throw new Error("Invalid owned recording reference");
            if (!await media.has(file.key)) continue;
            const grant = await media.presignGet(file.key, file.mimeType, { sourceChunk: file.kind === "recording-chunk" });
            files.push({ kind: file.kind, sessionId: s.id, deviceId, key: file.key, downloadUrl: grant.url, expiresAt: grant.expiresAt, expiresIn: 300 });
          }
        }
      }
      return { sessions, files };
    },
    async list(a) {
      await clean(a); const state = await store.read(a);
      const active = Object.values(state.sessions).find((s) => !s.deleted && !s.replaced && !s.committed);
      return { limit: 3, slots: state.slots.map((id) => feedback(state.sessions[id])), reservation: active ? command(active) : null, limits: await limits() };
    },
    async create(a, tier, body) {
      pro(tier); if (!text(body?.requestId, 128)) bad("requestId required"); await clean(a);
      const caps = await limits();
      const result = await store.transact(a, async (state) => {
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
      return previewCommand(result);
    },
    async register(a, tier, id, body) {
      pro(tier);
      return store.transact(a, async (state) => {
        const s = session(state, id);
        if (s.state !== "ready" || now() > s.expiresAt) conflict("Setup is no longer open");
        if (!["front", "side", "player"].includes(body?.role) || body.consentVersion !== 1) bad("Explicit recording consentVersion 1 and role required");
        const kind = body.kind === undefined ? (body.role === "player" ? "player" : "camera") : body.kind;
        if (!["player", "camera"].includes(kind) || (kind === "camera" && body.role === "player")) bad("Valid participant kind and camera role required");
        if (Object.keys(s.devices).length >= 8) bad("Device limit reached");
        if (body.role !== "player" && Object.values(s.devices).some((d) => !d.removed && d.role === body.role)) conflict("Camera role already registered");
        const d = { id: randomUUID(), kind, role: body.role, consentVersion: 1, ready: body.ready === true, seenAt: now(), chunks: {} };
        s.devices[d.id] = d; s.version++;
        return command(s, { deviceId: d.id, kind: d.kind });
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
      const result = await store.transact(a, async (state) => {
        const s = session(state, id);
        return retry(s, "start", body, () => {
          const d = device(s, body.deviceId);
          if (d.kind !== "player") conflict("Registered player required to start");
          if (s.state !== "ready" || now() > s.expiresAt) conflict("Session cannot start");
          if (body.fullPlaylist !== true || !text(body.playlistId) || !Array.isArray(body.queue) || !body.queue.length || body.queue.length > 200) bad("Whole playlist required");
          if (body.comparisonContext !== undefined) {
            if (!text(body.comparisonContext?.setupId, 128) || !text(body.comparisonContext?.mode, 64)) bad("Invalid comparison context");
            s.comparisonContext = { setupId: body.comparisonContext.setupId, mode: body.comparisonContext.mode };
          }
          const views = Object.values(s.devices).filter((v) => !v.removed && v.role !== "player");
          if (!views.length || views.some((v) => !v.ready || now() - v.seenAt > s.limits.heartbeatMs)) conflict("All registered cameras must be ready");
          s.expectedDevices = views.map((v) => v.id); s.controllerId = d.id; s.playlistId = body.playlistId;
          s.replacesId = state.slots.length === 3 ? state.slots[0] : null;
          s.reservedSlot = s.replacesId ?? s.id; s.state = "scheduled"; s.startAtMs = now() + s.limits.startDelayMs; s.version++;
        });
      });
      return previewCommand(result);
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
          const suppliedElapsedMs = body.elapsedMs === undefined ? Math.max(0, now() - s.startAtMs) : body.elapsedMs;
          if (!finite(suppliedElapsedMs) || suppliedElapsedMs < 0 || (body.elapsedMs !== undefined && suppliedElapsedMs > rawDurationLimit(s.limits))) bad("Invalid elapsed recording duration");
          const elapsedMs = Math.min(suppliedElapsedMs, s.limits.maxDurationMs);
          if (body.scoredHitTimesMs !== undefined && (!Array.isArray(body.scoredHitTimesMs) || body.scoredHitTimesMs.some(time => !finite(time) || time < 0 || time > elapsedMs))) bad("Invalid scored hit times");
          // Actual game wall-time hits, not authored notes or a pause-subtracted clock.
          // Presence distinguishes known no hits ([]) from legacy unavailable data.
          if (body.scoredHitTimesMs !== undefined) s.scoredHitTimesMs = [...new Set(body.scoredHitTimesMs)].sort((a, b) => a - b);
          else delete s.scoredHitTimesMs;
          s.elapsedMs = elapsedMs;
          s.markers = body.markers ?? []; s.state = "ended"; s.endAtMs = Math.min(now(), s.startAtMs + s.limits.maxDurationMs); s.reason = body.reason; s.version++;
        });
      });
    },
    async declare(a, id, deviceId, body) {
      return store.transact(a, async (state) => {
        const s = session(state, id), d = camera(s, deviceId);
        if (!s.expectedDevices?.includes(deviceId) || s.committed || d.finalized || now() > s.expiresAt) conflict("Upload is closed");
        if (!integer(body?.index, 0, s.limits.maxChunks - 1) || !integer(body.byteSize, 1, s.limits.maxChunkBytes) || !finite(body.elapsedMs) || body.elapsedMs < 0 || body.elapsedMs > rawDurationLimit(s.limits) || !/^video\/(webm|mp4)(;codecs=[a-zA-Z0-9., -]+)?$/.test(body.mimeType)) bad("Invalid chunk declaration");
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
        if (media.revokesOutstandingPuts !== true) c.putExpiresAt = Math.max(c.putExpiresAt ?? 0, signed.expiresAt);
        return { ...signed, objectRef: c.objectRef, index: c.index, limits: effectiveLimits(s.limits) };
      });
    },
    async finalize(a, id, deviceId, body) {
      if (!body || typeof body !== "object") bad("Finalization body required");
      let shouldDispatch = false;
      let result = await store.transact(a, async (state) => {
        shouldDispatch = false;
        const s = session(state, id), d = camera(s, deviceId);
        if (d.pendingFinalization && d.pendingFinalization.hash !== digest(body)) conflict("Finalization payload changed");
        if (d.finalized) { if (d.finalizeHash !== digest(body)) conflict("Finalization payload changed"); return feedback(s); }
        if (s.state !== "ended" || s.committed || !s.expectedDevices?.includes(deviceId) || now() > s.expiresAt) conflict("Session cannot finalize");
        if (!Array.isArray(body?.chunks) || !body.chunks.length || body.chunks.length > s.limits.maxChunks || body.chunks.length !== Object.keys(d.chunks).length) bad("Complete ordered chunk manifest required");
        for (let i = 0; i < body.chunks.length; i++) {
          const c = body.chunks[i], declared = d.chunks[i];
          if (!c || !declared || c.index !== i || c.objectRef !== declared.objectRef || c.byteSize !== declared.byteSize || !finite(c.elapsedMs) || c.elapsedMs < 0 || c.elapsedMs > rawDurationLimit(s.limits) || c.elapsedMs !== declared.elapsedMs || (i && c.elapsedMs < body.chunks[i - 1].elapsedMs)) bad("Invalid ordered chunk manifest");
        }
        const capAtMs = s.startAtMs + s.limits.maxDurationMs;
        if (!finite(body.actualStartMs) || !finite(body.actualEndMs) || body.actualStartMs < s.startAtMs - s.limits.captureTailAllowanceMs || body.actualStartMs >= capAtMs || body.actualEndMs <= s.startAtMs || body.actualEndMs > capAtMs + s.limits.captureTailAllowanceMs || body.actualEndMs <= body.actualStartMs || body.actualEndMs - body.actualStartMs > rawDurationLimit(s.limits) || !finite(body.clockUncertaintyMs) || body.clockUncertaintyMs < 0 || !finite(body.elapsedMs) || body.elapsedMs <= 0 || body.elapsedMs > rawDurationLimit(s.limits)) bad("Invalid media timing");
        if (body.pauses !== undefined && (!Array.isArray(body.pauses) || body.pauses.length > 2048 || body.pauses.some((p, index) => !p || !finite(p.startMs) || !finite(p.endMs) || p.startMs < body.actualStartMs || p.endMs > body.actualEndMs || p.endMs <= p.startMs || (index > 0 && p.startMs < body.pauses[index - 1].endMs)))) bad("Invalid pauses");
        const chunks = Object.values(d.chunks).sort((x, y) => x.index - y.index);
        if (chunks.some((c) => c.mimeType !== chunks[0].mimeType) || body.mimeType !== chunks[0].mimeType) bad("MIME changed within stream");
        const key = `workout-recordings/${s.id}/${deviceId}/video`;
        if (enqueueFinalization) {
          // Only a deployment with a real consumer supplies this dispatch seam.
          // Persist before dispatch; retrying the same manifest can resend safely.
          d.videoKey = key; d.pendingFinalization = { hash: digest(body), body: structuredClone(body) };
          if (!d.processingId) d.analysis = unavailableAnalysis("analysis_video_pending");
          shouldDispatch = !d.processingId; return feedback(s);
        }
        const assembled = await media.assemble({ keys: chunks.map((c) => c.key), key, mimeType: body.mimeType, maxDurationMs: rawDurationLimit(s.limits), maxBytes: s.limits.maxSessionBytes });
        d.videoKey = key; finishDevice(state, s, d, body, assembled);
        return feedback(s);
      });
      if (shouldDispatch) {
        try {
          // This is cheap media finalization dispatch, never CPU admission. Its
          // acknowledgment/refusal payload cannot grant or deny analysis here.
          await enqueueFinalization({ athleteId: a, sessionId: id, deviceId });
          result = await store.transact(a, async (state) => feedback(session(state, id)));
        }
        catch {
          await store.transact(a, async (state) => {
            const s = state.sessions[id], d = s?.devices?.[deviceId];
            if (d?.pendingFinalization && !d.processingId) d.analysis = unavailableAnalysis("analysis_video_pending");
          });
          throw new ServiceError("compute_unavailable", "Recording processing dispatch failed; retry finalization");
        }
      }
      await clean(a); return result;
    },
    /** Cheap media worker only. No analyzer, model configuration or quota gate. */
    async processFinalization(a, id, deviceId) {
      const job = await store.transact(a, async (state) => {
        const s = state.sessions[id], d = s?.devices?.[deviceId];
        if (!s || s.deleted || s.replaced || !d || d.removed || d.finalized || !d.pendingFinalization) return null;
        if (d.processingUntil > now()) conflict("Recording is already processing");
        d.processingId = randomUUID(); d.processingUntil = now() + 15 * 60_000;
        return { claim: d.processingId, key: d.videoKey, body: structuredClone(d.pendingFinalization.body),
          hash: d.pendingFinalization.hash, keys: Object.values(d.chunks).sort((x, y) => x.index - y.index).map((c) => c.key), limits: effectiveLimits(s.limits) };
      });
      if (!job) { await clean(a); return { processed: false }; }
      let assembled, published = false;
      try {
        assembled = await media.assemble({ keys: job.keys, key: job.key, mimeType: job.body.mimeType, maxDurationMs: rawDurationLimit(job.limits), maxBytes: job.limits.maxSessionBytes });
        published = await store.transact(a, async (state) => {
          const s = state.sessions[id], d = s?.devices?.[deviceId];
          if (!s || s.deleted || s.replaced || !d || d.removed || d.processingId !== job.claim || d.pendingFinalization?.hash !== job.hash) return false;
          finishDevice(state, s, d, job.body, assembled); return true;
        });
        await clean(a);
        return { processed: published };
      } catch (error) {
        await store.transact(a, async (state) => {
          const d = state.sessions[id]?.devices?.[deviceId];
          if (d?.processingId === job.claim) { delete d.processingId; delete d.processingUntil; }
        });
        throw error;
      } finally {
        // Deletion/failed metadata publication must not leave an unretained video.
        if (assembled && !published) await media.delete(job.key);
      }
    },
    /** Model worker only, after durable media publication and external admission. */
    async processAnalysis(a, id, deviceId, analyzeVideo) {
      if (typeof analyzeVideo !== "function") throw new TypeError("Recording analysis requires a video analyzer");
      const job = await store.transact(a, async (state) => {
        const s = state.sessions[id], d = s?.devices?.[deviceId];
        if (!s || s.deleted || s.replaced || !d || d.removed || !d.finalized || !d.videoKey || d.analysisCompleted) return null;
        // Model runs can outlast media assembly. Never steal a live analysis claim;
        // failures release it below; a process crash needs trusted reconciliation.
        if (d.analysisProcessingId) conflict("Recording analysis is already processing");
        d.analysisProcessingId = randomUUID();
        d.analysis = { status: "processing", reason: null, observations: [], pointer: null };
        s.version++;
        return { claim: d.analysisProcessingId, key: d.videoKey, hash: d.finalizeHash, view: d.role,
          maxBytes: effectiveLimits(s.limits).maxSessionBytes, ...analysisTiming(s, d) };
      });
      if (!job) { await clean(a); return { processed: false }; }
      try {
        const measured = await analyzeVideo({ key: job.key, view: job.view, maxBytes: job.maxBytes,
          scoredHitTimesMs: job.scoredHitTimesMs, analysisEndMs: job.analysisEndMs });
        const { scoredHitTimesMs: privateHits, ...analysis } = measured ?? unavailableAnalysis();
        const published = await store.transact(a, async (state) => {
          const s = state.sessions[id], d = s?.devices?.[deviceId];
          if (!s || s.deleted || s.replaced || !d || d.removed || !d.finalized || d.analysisProcessingId !== job.claim || d.videoKey !== job.key || d.finalizeHash !== job.hash) return false;
          d.analysis = { ...analysis, scoredHitEventsAvailable: job.scoredHitEventsAvailable };
          d.analysisCompleted = true; delete d.analysisProcessingId;
          updateComparisons(state, s, d); s.version++; return true;
        });
        await clean(a); return { processed: published };
      } catch (error) {
        await store.transact(a, async (state) => {
          const d = state.sessions[id]?.devices?.[deviceId];
          if (d?.analysisProcessingId === job.claim) { delete d.analysisProcessingId; d.analysis = unavailableAnalysis("analysis_worker_failed"); }
        });
        // Analysis failure never discards or reassembles a retained private video.
        throw error;
      }
    },
    async get(a, id) { await clean(a); const state = await store.read(a); return feedback(session(state, id)); },
    async playback(a, id, view) {
      if (!["front", "side"].includes(view)) bad("Invalid view");
      return store.transact(a, async (state) => {
        const s = session(state, id); const d = Object.values(s.devices).find((v) => v.role === view && v.finalized);
        if (!d) missing();
        return { ...(await media.presignGet(d.videoKey, d.mimeType)), sessionId: s.id, recordingId: s.id, limits: effectiveLimits(s.limits), view, mimeType: d.mimeType, offsetMs: d.offsetMs, alignment: d.alignment };
      });
    },
    async delete(a, id) {
      const caps = await store.transact(a, async (state) => {
        const s = Object.hasOwn(state.sessions, id) && state.sessions[id]; const frozen = s?.limits;
        if (s && !s.deleted) discard(state, s); return frozen;
      });
      await clean(a); return { deleted: true, state: "deleted", limits: caps ? effectiveLimits(caps) : await limits() };
    },
    async forget(a) { await store.transact(a, async (state) => { for (const s of Object.values(state.sessions)) if (!s.deleted) discard(state, s); }); await clean(a); },
    sweep: clean,
  };
}
