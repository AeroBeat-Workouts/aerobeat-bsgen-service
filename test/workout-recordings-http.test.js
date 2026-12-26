// Synthetic media and identities; actual loopback HTTP, handler, domain, file
// stores, capability adapter and ffprobe. This is local API proof, not deployment.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createWorkoutRecordings } from "../src/domain/workout-recordings.js";
import { createFriends } from "../src/domain/friends.js";
import { createLocalWorkoutRecordingStore } from "../src/local/workout-recording-store.js";
import { createLocalWorkoutRecordingMedia } from "../src/local/workout-recording-media.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createLocalSocialStore, createLocalSettingsStore } from "../src/local/settings-picks.js";

const run = promisify(execFile);
const BASE = "/v1/workout-recordings";
const sessionPath = id => `${BASE}/sessions/${id}`;
const devicePath = (id, deviceId) => `${sessionPath(id)}/devices/${deviceId}`;

export async function fixture(fn, configuration = {}, workerOptions = {}) {
  const root = await mkdtemp(join(tmpdir(), "workout-recordings-http-"));
  let server;
  try {
    let clock = Date.parse("2026-12-03T20:00:00Z"), counter = 0;
    const now = () => clock;
    const athletes = createLocalAthleteStore({ root });
    const social = createLocalSocialStore({ root });
    const identities = {};
    for (const token of ["paid", "free", "other", "no-age", "under13"]) {
      const athlete = await athletes.findOrCreateByIdentity(`synthetic-recording-${token}`);
      await athletes.setTier(athlete.athleteId, token === "free" ? "free" : "paid");
      identities[token] = { subject: athlete.athleteId, tier: "paid", verified: true };
      if (token !== "no-age") await social.putProfile(athlete.athleteId, { ageBand: token === "under13" ? "under13" : "adult" });
    }
    const store = createLocalWorkoutRecordingStore({ root });
    const blobs = createLocalBlobStore({ root: join(root, "blobs") });
    let media, api;
    server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url, "http://127.0.0.1");
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        const bytes = Buffer.concat(chunks);
        const isMedia = url.pathname.startsWith("/local-workout-media/");
        const request = { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers,
          body: isMedia ? bytes : bytes.length ? JSON.parse(bytes.toString("utf8")) : undefined };
        const result = await media.handle(request) ?? await api.handle(request);
        res.writeHead(result.status, result.headers ?? {});
        if (result.body instanceof Uint8Array) res.end(result.body);
        else res.end(result.body == null ? undefined : JSON.stringify(result.body));
      } catch { res.writeHead(500); res.end(JSON.stringify({ error: { code: "test_adapter_failure" } })); }
    });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const origin = `http://127.0.0.1:${server.address().port}`;
    media = createLocalWorkoutRecordingMedia({ blobs, origin, now });
    const settings = createLocalSettingsStore({ root });
    await settings.set(configuration);
    const recordings = createWorkoutRecordings({ store, media, settings, now, ...workerOptions });
    const friends = createFriends({ social, now, removeAccount: id => athletes.remove(id) });
    api = createApi({ recordings, resolveIdentity: async token => identities[token] ?? null,
      tiers: { getTier: async id => (await athletes.get(id))?.tier }, friends });
    async function call(method, path, body, token = "paid") {
      const response = await fetch(origin + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const json = await response.json();
      if (response.status === 200 && path.startsWith(BASE)) {
        assert.ok(Number.isSafeInteger(json.limits?.maxSessionBytes), `${method} ${path} exposes effective limits`);
        if (json.sessionId) assert.equal(json.recordingId, json.sessionId, "recordingId is sessionId");
        if (json.id) assert.equal(json.id, json.sessionId, "feedback id is sessionId");
        for (const slot of json.slots ?? []) {
          assert.equal(slot.id, slot.sessionId); assert.equal(slot.recordingId, slot.sessionId);
          assert.ok(Number.isSafeInteger(slot.limits?.maxSessionBytes));
        }
      }
      return { status: response.status, body: json, headers: response.headers };
    }
    async function ok(method, path, body, token) {
      const result = await call(method, path, body, token);
      assert.equal(result.status, 200, `${method} recording control: ${result.body.code ?? result.body.error?.code ?? "unexpected status"}`);
      return result.body;
    }
    async function create() { return ok("POST", BASE + "/sessions", { requestId: `create-${counter++}` }); }
    async function register(id, role = "front", ready = true, kind = role === "side" ? "camera" : "player") { return ok("POST", sessionPath(id) + "/devices", { kind, role, ready, consentVersion: 1 }); }
    function startBody(deviceId) { return { requestId: `start-${counter++}`, deviceId, fullPlaylist: true, playlistId: "synthetic-playlist", queue: [{ songKey: "synthetic:one" }] }; }
    async function begin(withSide = false, comparisonContext, durationMs = 1000, endFields = {}) {
      const setup = await create(), id = setup.sessionId;
      const front = await register(id, "front", true, "camera");
      const side = withSide ? await register(id, "side", true, "camera") : null;
      const player = await register(id, "player");
      const start = { ...startBody(player.deviceId), ...(comparisonContext ? { comparisonContext } : {}) };
      const started = await ok("POST", sessionPath(id) + "/start", start);
      clock = started.startAtMs + durationMs;
      const end = { requestId: `end-${counter++}`, deviceId: player.deviceId, reason: "early_end", markers: [{ type: "end", atMs: clock }], ...endFields };
      await ok("POST", sessionPath(id) + "/end", end);
      return { id, front: front.deviceId, side: side?.deviceId, player: player.deviceId, started, start, end };
    }
    async function video(audio = false, durationSec = 1) {
      const output = join(root, audio ? "with-audio.webm" : "silent.webm");
      await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=64x48:r=10", ...(audio ? ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono"] : []), "-t", String(durationSec), "-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8", ...(audio ? ["-c:a", "libopus"] : ["-an"]), output], { timeout: 30_000 });
      return readFile(output);
    }
    async function upload(recording, bytes, skipPut = false, durationMs = 1000, chunkStepMs = 300) {
      const chunks = [], urls = [];
      const partSize = Math.ceil(bytes.length / 3);
      for (let index = 0, offset = 0; offset < bytes.length; index++, offset += partSize) {
        const part = bytes.subarray(offset, offset + partSize);
        const declaration = { index, byteSize: part.length, mimeType: "video/webm", elapsedMs: index * chunkStepMs };
        const path = devicePath(recording.id, recording.front) + "/chunks";
        const declared = await ok("POST", path, declaration);
        const retried = await ok("POST", path, declaration);
        assert.equal(retried.objectRef, declared.objectRef, "same sequence retains object identity");
        if (!skipPut) {
          const response = await fetch(declared.uploadUrl, { method: "PUT", headers: { "content-type": "video/webm" }, body: part });
          assert.equal(response.status, 204, "raw binary PUT");
        }
        urls.push(declared.uploadUrl);
        chunks.push({ index, objectRef: declared.objectRef, byteSize: part.length, elapsedMs: declaration.elapsedMs });
      }
      return { body: { chunks, mimeType: "video/webm", actualStartMs: recording.started.startAtMs, actualEndMs: recording.started.startAtMs + durationMs, elapsedMs: durationMs, clockUncertaintyMs: 20, pauses: [] }, urls };
    }
    const finalize = (r, body) => call("POST", devicePath(r.id, r.front) + "/finalize", body);
    async function save(bytes, comparisonContext, durationMs = 1000) {
      const recording = await begin(false, comparisonContext, durationMs), uploaded = await upload(recording, bytes, false, durationMs);
      const result = await finalize(recording, uploaded.body);
      assert.equal(result.status, 200, "valid silent video finalized");
      return { ...recording, uploaded, feedback: result.body };
    }
    await fn({ call, ok, create, register, startBody, begin, video, upload, finalize, save, athletes, identities, store, blobs, media, recordings, root, now,
      advance(ms) { clock += ms; } });
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await rm(root, { recursive: true, force: true });
  }
}

suite("private workout recordings HTTP");
test("optional analysis preview warns safely on create and start without blocking capture or playback", async () => {
  const nextMonthAtMs = Date.parse("2027-01-01T00:00:00Z");
  for (const [mode, preview] of [
    ["monthly", { status: "refused", reason: "monthly_compute_budget", nextMonthAtMs, message: "private-adapter-message", reservedMicrousd: 10000000, privateBudgetDetails: "never-public" }],
    ["busy", { status: "refused", reason: "analysis_busy", nextMonthAtMs, message: "not-a-monthly-warning", reservedMicrousd: 10000000 }],
    ["available", { status: "available", nextMonthAtMs, privateBudgetDetails: "never-public" }],
    ["throw", null],
  ]) {
    let previews = 0;
    await fixture(async h => {
      const setup = await h.create(), id = setup.sessionId;
      const front = (await h.register(id)).deviceId, player = (await h.register(id, "player")).deviceId;
      const started = await h.ok("POST", sessionPath(id) + "/start", h.startBody(player));
      for (const command of [setup, started]) {
        if (mode === "available") assert.equal(Object.hasOwn(command, "analysis"), false, "preview is not a reservation or readiness promise");
        else {
          assert.equal(command.analysis.status, "unavailable");
          assert.equal(command.analysis.reason, mode === "monthly" ? "monthly_compute_budget" : mode === "busy" ? "analysis_busy" : "analysis_preview_unavailable");
          assert.deepEqual(command.analysis.observations, []);
          if (mode === "monthly") {
            assert.equal(command.analysis.message, "Analysis is paused this month.");
            assert.equal(command.analysis.nextMonthAtMs, nextMonthAtMs);
          } else {
            assert.equal(Object.hasOwn(command.analysis, "message"), false);
            assert.equal(Object.hasOwn(command.analysis, "nextMonthAtMs"), false);
          }
          assert.deepEqual(command.analysis, {
            status: "unavailable", reason: mode === "monthly" ? "monthly_compute_budget" : mode === "busy" ? "analysis_busy" : "analysis_preview_unavailable",
            version: null, observations: [], pointer: null,
            ...(mode === "monthly" ? { message: "Analysis is paused this month.", nextMonthAtMs } : {}),
          }, "exact safe source warning projection, never adapter cost details");
        }
        assert.equal(JSON.stringify(command).includes("privateBudgetDetails"), false);
        assert.equal(JSON.stringify(command).includes("reservedMicrousd"), false);
        assert.equal(JSON.stringify(command).includes("private-adapter-message"), false);
      }
      assert.equal(previews, 2, "both create and start consult the optional preview");
      h.advance(started.startAtMs - h.now() + 1000);
      await h.ok("POST", sessionPath(id) + "/end", { requestId: "preview-end", deviceId: player, reason: "complete", elapsedMs: 1000 });
      const r = { id, front, started }, bytes = await h.video(), uploaded = await h.upload(r, bytes);
      assert.equal((await h.finalize(r, uploaded.body)).status, 200);
      const playback = await h.ok("GET", `${BASE}/${id}/playback?view=front`);
      assert.deepEqual(Buffer.from(await (await fetch(playback.url)).arrayBuffer()), bytes, "warnings or preview errors never prevent saved capture");
      assert.equal(previews, 2, "media finalization does not initialize admission preview");
    }, {}, { previewAnalysis: async () => { previews++; if (mode === "throw") throw Error("synthetic preview outage"); return preview; } });
  }
});

test("all controls authenticate; ownership, stored Pro tier and age are authoritative", () => fixture(async h => {
  const setup = await h.create(), id = setup.sessionId, d = (await h.register(id)).deviceId;
  const routes = [
    ["GET", BASE], ["POST", BASE + "/sessions", { requestId: "spoof", tier: "paid", paid: true }],
    ["POST", sessionPath(id) + "/devices", { role: "side", consentVersion: 1 }],
    ["POST", devicePath(id, d) + "/heartbeat", { ready: true }], ["DELETE", devicePath(id, d)],
    ["POST", sessionPath(id) + "/start", h.startBody(d)], ["POST", sessionPath(id) + "/end", { requestId: "end", deviceId: d, reason: "early_end" }],
    ["POST", devicePath(id, d) + "/chunks", {}], ["POST", devicePath(id, d) + "/finalize", {}],
    ["GET", `${BASE}/${id}`], ["GET", `${BASE}/${id}/playback?view=front`], ["DELETE", `${BASE}/${id}`],
  ];
  for (const [method, path, body] of routes) assert.equal((await h.call(method, path, body, null)).status, 401, `anonymous ${method} control`);
  for (const [method, path, body] of routes.filter(([, path]) => path.startsWith(sessionPath(id)) || path.includes(`/${id}/playback`))) {
    assert.equal((await h.call(method, path, body, "other")).status, 404, `foreign ${method} control`);
  }
  assert.equal((await h.call("GET", `${BASE}/${id}`, undefined, "other")).status, 404);
  assert.equal((await h.call("DELETE", `${BASE}/${id}`, undefined, "other")).status, 200, "foreign delete is harmless idempotent absence");
  assert.equal((await h.ok("GET", `${BASE}/${id}`)).id, id);
  assert.deepEqual((await h.ok("GET", BASE, undefined, "other")).slots, []);
  assert.equal((await h.call("POST", BASE + "/sessions", { requestId: "free-spoof", paid: true, tier: "paid" }, "free")).status, 403);
  await h.athletes.setTier(h.identities.paid.subject, "free");
  assert.equal((await h.call("POST", sessionPath(id) + "/devices", { role: "side", consentVersion: 1 })).status, 403);
  assert.equal((await h.call("POST", sessionPath(id) + "/start", h.startBody(d))).status, 403);
  assert.equal((await h.call("GET", BASE, undefined, "no-age")).status, 403);
  assert.equal((await h.call("GET", BASE, undefined, "under13")).status, 403);
}));

test("stored player kind alone can Start; legacy kinds, camera spoof denial and VR ready views", () => fixture(async h => {
  const id = (await h.create()).sessionId, path = sessionPath(id);
  const snapshot = () => h.store.read(h.identities.paid.subject);
  for (const kind of [null, "viewer", "", 1]) {
    const before = await snapshot();
    assert.equal((await h.call("POST", path + "/devices", { kind, role: "front", consentVersion: 1 })).status, 400);
    assert.deepEqual(await snapshot(), before);
  }
  assert.equal((await h.call("POST", path + "/devices", { kind: "camera", role: "player", consentVersion: 1 })).status, 400);
  const front = await h.ok("POST", path + "/devices", { role: "front", ready: true, consentVersion: 1 });
  const side = await h.register(id, "side", false, "camera");
  assert.equal(front.kind, "camera", "legacy front infers camera"); assert.equal(side.kind, "camera");
  for (const camera of [front, side]) {
    const before = await snapshot();
    assert.equal(before.sessions[id].devices[camera.deviceId].kind, "camera");
    for (const claims of [{}, { kind: "player", cameraId: camera.deviceId }]) {
      assert.equal((await h.call("POST", path + "/start", { ...h.startBody(camera.deviceId), ...claims })).status, 409);
      assert.deepEqual(await snapshot(), before, "camera Start cannot change state, controller or retry records");
    }
  }
  const player = await h.ok("POST", path + "/devices", { role: "player", ready: true, consentVersion: 1 });
  assert.equal(player.kind, "player", "legacy player role infers persisted player kind");
  assert.equal((await h.call("POST", path + "/start", h.startBody(player.deviceId))).status, 409, "VR still needs every video view ready");
  await h.ok("POST", devicePath(id, side.deviceId) + "/heartbeat", { ready: true });
  const started = await h.ok("POST", path + "/start", h.startBody(player.deviceId));
  assert.equal(started.state, "scheduled"); assert.equal(started.cameras.length, 2);
  assert.deepEqual(started.cameras.map(d => [d.role, d.kind]), [["front", "camera"], ["side", "camera"]]);
  const stored = (await snapshot()).sessions[id];
  assert.equal(stored.controllerId, player.deviceId);
  assert.equal(stored.devices[player.deviceId].kind, "player");
  assert.deepEqual(stored.expectedDevices, [front.deviceId, side.deviceId]);
}));

test("one combined player+front participant starts, uploads, finalizes and saves normal private video", () => fixture(async h => {
  const id = (await h.create()).sessionId, front = await h.register(id);
  assert.equal(front.kind, "player");
  assert.deepEqual(front.cameras.map(d => [d.deviceId, d.role, d.kind]), [[front.deviceId, "front", "player"]]);
  const started = await h.ok("POST", sessionPath(id) + "/start", h.startBody(front.deviceId));
  const state = (await h.store.read(h.identities.paid.subject)).sessions[id];
  assert.equal(Object.keys(state.devices).length, 1, "no second tab or logical participant required");
  assert.equal(state.controllerId, front.deviceId); assert.deepEqual(state.expectedDevices, [front.deviceId]);
  h.advance(started.startAtMs - h.now() + 1000);
  await h.ok("POST", sessionPath(id) + "/end", { requestId: "one-page-end", deviceId: front.deviceId, reason: "complete" });
  const recording = { id, front: front.deviceId, started }, bytes = await h.video();
  const uploaded = await h.upload(recording, bytes), saved = await h.finalize(recording, uploaded.body);
  assert.equal(saved.status, 200); assert.equal(saved.body.cameraCount, 1);
  assert.equal(saved.body.views[0].view, "front"); assert.equal(saved.body.views[0].state, "complete");
  assert.equal((await h.ok("GET", BASE)).slots[0].id, id);
  const playback = await h.ok("GET", `${BASE}/${id}/playback?view=front`), response = await fetch(playback.url);
  assert.equal(response.status, 200); assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
}));

test("explicit consent, front/side roles, ready cameras, single controller, retries and terminal end", () => fixture(async h => {
  const id = (await h.create()).sessionId;
  assert.equal((await h.call("POST", sessionPath(id) + "/devices", { role: "front", ready: true })).status, 400);
  assert.equal((await h.call("POST", sessionPath(id) + "/devices", { role: "front", consentVersion: 2 })).status, 400);
  assert.equal((await h.call("POST", sessionPath(id) + "/devices", { role: "third", consentVersion: 1 })).status, 400);
  const front = await h.register(id, "front", true, "camera"), side = await h.register(id, "side", false, "camera");
  assert.equal((await h.call("POST", sessionPath(id) + "/devices", { role: "front", consentVersion: 1 })).status, 409);
  assert.equal((await h.call("POST", sessionPath(id) + "/devices", { role: "side", consentVersion: 1 })).status, 409);
  const p1 = await h.register(id, "player"), p2 = await h.register(id, "player");
  assert.equal((await h.call("POST", sessionPath(id) + "/start", h.startBody(p1.deviceId))).status, 409, "not-ready camera blocks start");
  await h.ok("POST", devicePath(id, side.deviceId) + "/heartbeat", { ready: true });
  const bodies = [h.startBody(p1.deviceId), h.startBody(p2.deviceId)];
  const results = await Promise.all(bodies.map(body => h.call("POST", sessionPath(id) + "/start", body)));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const winner = results.findIndex(r => r.status === 200), started = results[winner].body;
  assert.equal(started.cameras.length, 2);
  assert.equal((await h.ok("POST", sessionPath(id) + "/start", bodies[winner])).startAtMs, started.startAtMs);
  assert.equal((await h.call("POST", sessionPath(id) + "/end", { requestId: "wrong-controller", deviceId: bodies[1 - winner].deviceId, reason: "early_end" })).status, 409);
  h.advance(4000);
  const end = { requestId: "terminal-end", deviceId: bodies[winner].deviceId, reason: "early_end", markers: [{ type: "end", atMs: h.now() }] };
  const ended = await h.ok("POST", sessionPath(id) + "/end", end);
  assert.equal(ended.state, "ended");
  assert.equal((await h.ok("POST", sessionPath(id) + "/end", end)).version, ended.version);
  assert.equal((await h.call("POST", sessionPath(id) + "/start", h.startBody(front.deviceId))).status, 409);
  assert.equal((await h.ok("POST", sessionPath(id) + "/start", bodies[winner])).state, "ended", "old start retry never restarts recording");
}));

test("end captures normalized private wall-time scored hits including paused time, never public arrays", () => fixture(async h => {
  const id = (await h.create()).sessionId;
  const front = (await h.register(id, "front", true, "camera")).deviceId, player = (await h.register(id, "player")).deviceId;
  const started = await h.ok("POST", sessionPath(id) + "/start", h.startBody(player));
  h.advance(started.startAtMs - h.now() + 1000);
  await h.ok("POST", devicePath(id, player) + "/heartbeat", { ready: true, paused: true });
  h.advance(2000);
  await h.ok("POST", devicePath(id, player) + "/heartbeat", { ready: true, paused: false });
  h.advance(1000);
  const end = { requestId: "scored-wall-end", deviceId: player, reason: "complete", elapsedMs: 4000,
    scoredHitTimesMs: [4000, 3500, 0, 500.25, 3500, 500.25, 500.2501],
    markers: [{ type: "pause", atMs: started.startAtMs + 1000 }, { type: "resume", atMs: started.startAtMs + 3000 }] };
  const ended = await h.ok("POST", sessionPath(id) + "/end", end);
  assert.equal((await h.ok("POST", sessionPath(id) + "/end", end)).version, ended.version);
  assert.equal((await h.call("POST", sessionPath(id) + "/end", { ...end, scoredHitTimesMs: [] })).status, 409, "retry cannot replace authoritative events");
  const snapshot = (await h.store.read(h.identities.paid.subject)).sessions[id];
  assert.deepEqual(snapshot.scoredHitTimesMs, [0, 500.25, 500.2501, 3500, 4000], "post-pause hits keep wall time; exact duplicates only are removed");
  assert.equal(snapshot.elapsedMs, 4000);
  const r = { id, front, started }, uploaded = await h.upload(r, await h.video(), false, 4000);
  const finalized = await h.finalize(r, uploaded.body);
  assert.equal(finalized.status, 200);
  for (const dto of [ended, finalized.body, await h.ok("GET", `${BASE}/${id}`), await h.ok("GET", BASE)]) {
    assert.equal(JSON.stringify(dto).includes('"scoredHitTimesMs"'), false, "public commands, Feedback and list never include raw events");
  }
  assert.equal(finalized.body.analysis.scoredHitEventsAvailable, true);
  await h.ok("DELETE", `${BASE}/${id}`);
  const tombstone = (await h.store.read(h.identities.paid.subject)).sessions[id];
  assert.equal(tombstone.deleted, true);
  assert.equal(Object.hasOwn(tombstone, "scoredHitTimesMs"), false, "deletion clears private events");
}));

test("end rejects malformed or out-of-range events and elapsed duration without ending the session", () => fixture(async h => {
  const id = (await h.create()).sessionId;
  await h.register(id, "front", true, "camera");
  const player = (await h.register(id, "player")).deviceId;
  const started = await h.ok("POST", sessionPath(id) + "/start", h.startBody(player));
  h.advance(started.startAtMs - h.now() + 1000);
  const base = { requestId: "invalid-events", deviceId: player, reason: "complete", elapsedMs: 1000 };
  const invalid = [null, {}, "1", [null], ["1"], [true], [{}], [-0.01], [1000.01], [1e100]];
  for (const scoredHitTimesMs of invalid) {
    const result = await h.call("POST", sessionPath(id) + "/end", { ...base, scoredHitTimesMs });
    assert.equal(result.status, 400, `invalid hit array ${JSON.stringify(scoredHitTimesMs)}`);
  }
  for (const elapsedMs of [null, -1, "1000", 3615001, 1e100]) {
    assert.equal((await h.call("POST", sessionPath(id) + "/end", { ...base, elapsedMs, scoredHitTimesMs: [] })).status, 400);
  }
  const before = (await h.store.read(h.identities.paid.subject)).sessions[id];
  assert.notEqual(before.state, "ended");
  assert.equal(Object.hasOwn(before, "scoredHitTimesMs"), false);
  assert.equal((await h.call("POST", sessionPath(id) + "/end", { ...base, elapsedMs: undefined, scoredHitTimesMs: [1001] })).status, 400, "omitted elapsed uses session-relative server wall duration");
  await h.ok("POST", sessionPath(id) + "/end", { ...base, elapsedMs: undefined, scoredHitTimesMs: [0, 1000] });
  assert.deepEqual((await h.store.read(h.identities.paid.subject)).sessions[id].scoredHitTimesMs, [0, 1000]);
}));

test("administrator duration settings cannot raise the sixty-minute event ceiling or lower-cap protection", async () => {
  for (const [configured, effective] of [[7200000, 3600000], [2000, 2000]]) {
    await fixture(async h => {
      const setup = await h.create(), id = setup.sessionId;
      assert.equal(setup.limits.maxDurationMs, effective);
      await h.register(id, "front", true, "camera");
      const player = (await h.register(id, "player")).deviceId;
      const started = await h.ok("POST", sessionPath(id) + "/start", h.startBody(player));
      h.advance(started.startAtMs - h.now() + 1000);
      const body = { requestId: "duration-ceiling", deviceId: player, reason: "complete", scoredHitTimesMs: [] };
      assert.equal((await h.call("POST", sessionPath(id) + "/end", { ...body, elapsedMs: effective + 15001 })).status, 400);
      assert.equal((await h.call("POST", sessionPath(id) + "/end", { ...body, elapsedMs: effective + 1, scoredHitTimesMs: [effective + 1] })).status, 400, "raw tail never extends logical hit range");
      await h.ok("POST", sessionPath(id) + "/end", { ...body, elapsedMs: effective + 1, scoredHitTimesMs: [effective] });
      const stored = (await h.store.read(h.identities.paid.subject)).sessions[id];
      assert.equal(stored.elapsedMs, effective);
      assert.deepEqual(stored.scoredHitTimesMs, [effective]);
    }, { "recordings.maxDurationMs": configured });
  }
});

test("fixed fifteen-second raw tail accepts real four-second media at a two-second logical cap", () => fixture(async h => {
  const r = await h.begin(false, undefined, 4000, { elapsedMs: 4000, scoredHitTimesMs: [0, 2000] });
  assert.equal(r.started.limits.maxDurationMs, 2000);
  assert.equal(r.started.limits.captureTailAllowanceMs, 15000, "administrator cannot override fixed raw grace");
  const ended = await h.ok("POST", sessionPath(r.id) + "/end", r.end);
  assert.equal(ended.stopAtMs, r.started.startAtMs + 2000, "controller RTT does not extend logical stop");
  const bytes = await h.video(false, 4), uploaded = await h.upload(r, bytes, false, 4000, 8500);
  uploaded.body.elapsedMs = 17000;
  const result = await h.finalize(r, uploaded.body);
  assert.equal(result.status, 200, "chunk timestamps and manifest elapsed may reach logical cap plus tail");
  assert.equal(result.body.durationSec, 4, "actual probed duration is never rewritten to logical cap");
  const stored = (await h.store.read(h.identities.paid.subject)).sessions[r.id];
  assert.equal(stored.elapsedMs, 2000);
  assert.equal(stored.devices[r.front].timing.actualStartMs, r.started.startAtMs);
  assert.equal(stored.devices[r.front].timing.actualEndMs, r.started.startAtMs + 4000);
  const playback = await h.ok("GET", `${BASE}/${r.id}/playback?view=front`);
  assert.deepEqual(Buffer.from(await (await fetch(playback.url)).arrayBuffer()), bytes);
}, { "recordings.maxDurationMs": 2000, "recordings.captureTailAllowanceMs": 999999 }));

test("raw tail has independent span and absolute bounds, strict pause clocks and actual probe enforcement", () => fixture(async h => {
  const r = await h.begin(false, undefined, 4000, { elapsedMs: 4000 });
  const bytes = await h.video(false, 4), uploaded = await h.upload(r, bytes, false, 4000);
  const start = r.started.startAtMs, path = devicePath(r.id, r.front);
  assert.equal((await h.call("POST", path + "/chunks", { index: 3, byteSize: 1, mimeType: "video/webm", elapsedMs: 17001 })).status, 400);
  const invalid = [
    { elapsedMs: 17001 },
    { actualStartMs: start + 1000, actualEndMs: start + 18000, elapsedMs: 17000 }, // span fits; absolute end does not
    { actualStartMs: start - 15000, actualEndMs: start + 2001, elapsedMs: 17000 }, // absolute end fits; span does not
    { actualStartMs: start - 15001, actualEndMs: start + 1000 },
    { actualStartMs: start + 2000, actualEndMs: start + 4000 },
    { actualStartMs: start - 1000, actualEndMs: start },
    { pauses: [{ startMs: start + 1000, endMs: start + 1000 }] },
    { pauses: [{ startMs: start + 1000, endMs: start + 2500 }, { startMs: start + 2000, endMs: start + 3000 }] },
    { pauses: [{ startMs: start + 2000, endMs: start + 3000 }, { startMs: start + 500, endMs: start + 1000 }] },
    { pauses: [{ startMs: start - 1, endMs: start + 1000 }] },
    { pauses: [{ startMs: start + 1000, endMs: start + 4001 }] },
  ];
  for (const fields of invalid) assert.equal((await h.finalize(r, { ...uploaded.body, ...fields })).status, 400, JSON.stringify(fields));
  assert.equal((await h.finalize(r, uploaded.body)).status, 200, "invalid attempts did not claim or publish manifest");
  const tooLong = await h.begin(false, undefined, 4000, { elapsedMs: 4000 });
  const over = await h.upload(tooLong, await h.video(false, 18), false, 17000);
  assert.equal((await h.finalize(tooLong, over.body)).status, 400, "actual ffprobe eighteen seconds exceeds seventeen-second raw limit");
  assert.equal((await h.call("GET", `${BASE}/${tooLong.id}/playback?view=front`)).status, 404);
}, { "recordings.maxDurationMs": 2000 }));

test("legacy absent events differ from known empty events; explicit elapsed accepts the sixty-minute boundary", () => fixture(async h => {
  const bytes = await h.video();
  for (const [fields, available] of [[{}, false], [{ scoredHitTimesMs: [] }, true], [{ elapsedMs: 3600000, scoredHitTimesMs: [3600000] }, true]]) {
    const r = await h.begin(false, undefined, 1000, fields), uploaded = await h.upload(r, bytes);
    const result = await h.finalize(r, uploaded.body);
    assert.equal(result.status, 200);
    assert.equal(result.body.analysis.scoredHitEventsAvailable, available);
    assert.equal((await h.ok("GET", BASE)).slots.at(-1).analysis.scoredHitEventsAvailable, available);
    const stored = (await h.store.read(h.identities.paid.subject)).sessions[r.id];
    assert.equal(Object.hasOwn(stored, "scoredHitTimesMs"), available);
    if (available) assert.deepEqual(stored.scoredHitTimesMs, fields.scoredHitTimesMs);
    else assert.equal(stored.elapsedMs, 1000, "legacy fallback uses server wall time");
  }
}));

test("fragmented silent stream finalizes once; private binary playback and deletion revoke old capabilities", () => fixture(async h => {
  const bytes = await h.video(), recording = await h.save(bytes);
  assert.equal(recording.feedback.cameraCount, 1);
  assert.equal(recording.feedback.analysis.status, "unavailable", "no fabricated analysis");
  assert.ok(recording.feedback.durationSec > 0);
  assert.equal((await h.finalize(recording, recording.uploaded.body)).status, 200);
  assert.deepEqual((await h.ok("GET", BASE)).slots.map(s => s.id), [recording.id]);
  const playback = await h.ok("GET", `${BASE}/${recording.id}/playback?view=front`);
  const response = await fetch(playback.url);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "video/webm");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes, "ordered fragments reconstruct exact container");
  assert.equal((await h.call("GET", `${BASE}/${recording.id}/playback?view=front`, undefined, "other")).status, 404);
  await h.athletes.setTier(h.identities.paid.subject, "free");
  assert.equal((await h.call("GET", `${BASE}/${recording.id}/playback?view=front`)).status, 200, "downgrade retains access");
  await h.ok("DELETE", `${BASE}/${recording.id}`);
  assert.equal((await fetch(playback.url)).status, 403, "issued playback revoked immediately");
  assert.equal((await fetch(recording.uploaded.urls[0], { method: "PUT", headers: { "content-type": "video/webm" }, body: bytes.subarray(0, Math.ceil(bytes.length / 3)) })).status, 403, "old PUT cannot resurrect deleted media");
  assert.equal((await h.call("GET", `${BASE}/${recording.id}`)).status, 404);
  assert.equal((await h.finalize(recording, recording.uploaded.body)).status, 404);
  await h.ok("DELETE", `${BASE}/${recording.id}`);
  assert.deepEqual((await h.ok("GET", BASE)).slots, []);
  assert.deepEqual(await h.blobs.list("workout-recordings/"), []);
}));

test("audio-bearing video is rejected even when declared video/webm", () => fixture(async h => {
  const recording = await h.begin(), uploaded = await h.upload(recording, await h.video(true));
  const result = await h.finalize(recording, uploaded.body);
  assert.equal(result.status, 400);
  assert.equal(result.body.code, "invalid_request");
  assert.deepEqual((await h.ok("GET", BASE)).slots, []);
  assert.equal((await h.call("GET", `${BASE}/${recording.id}/playback?view=front`)).status, 404);
}));

test("three slots survive failed fourth upload; durable fourth replaces only oldest, retry is no-op", () => fixture(async h => {
  const bytes = await h.video(), saved = [];
  for (let i = 0; i < 3; i++) saved.push(await h.save(bytes));
  const ids = saved.map(r => r.id);
  const oldestPlayback = await h.ok("GET", `${BASE}/${ids[0]}/playback?view=front`);
  const fourth = await h.begin();
  assert.equal(fourth.started.replacesId, ids[0]);
  assert.deepEqual((await h.ok("GET", BASE)).slots.map(s => s.id), ids);
  const absent = await h.upload(fourth, bytes, true);
  assert.equal((await h.finalize(fourth, absent.body)).status, 400, "missing binary parts reject finalization");
  assert.deepEqual((await h.ok("GET", BASE)).slots.map(s => s.id), ids);
  assert.equal((await fetch(oldestPlayback.url)).status, 200, "failed replacement preserves old playable bytes");
  const uploaded = await h.upload(fourth, bytes);
  assert.deepEqual((await h.ok("GET", BASE)).slots.map(s => s.id), ids, "upload alone does not replace");
  assert.equal((await h.finalize(fourth, uploaded.body)).status, 200);
  const expected = [ids[1], ids[2], fourth.id];
  assert.deepEqual((await h.ok("GET", BASE)).slots.map(s => s.id), expected);
  assert.equal((await fetch(oldestPlayback.url)).status, 403);
  assert.equal((await h.call("GET", `${BASE}/${ids[0]}`)).status, 404);
  assert.equal((await h.finalize(saved[0], saved[0].uploaded.body)).status, 404, "delayed old finalization cannot resurrect replaced slot");
  assert.equal((await h.finalize(fourth, uploaded.body)).status, 200);
  assert.deepEqual((await h.ok("GET", BASE)).slots.map(s => s.id), expected);
  for (const id of ids.slice(1)) assert.equal((await h.call("GET", `${BASE}/${id}/playback?view=front`)).status, 200);
}));

test("missing side camera commits saved front through GET only after configured finalization grace", () => fixture(async h => {
  const bytes = await h.video(), recording = await h.begin(true);
  const uploaded = await h.upload(recording, bytes);
  assert.equal((await h.finalize(recording, uploaded.body)).status, 200);
  let listed = await h.ok("GET", BASE);
  assert.equal(listed.limits.finalizationGraceMs, 6000, "operational setting overrides ten-minute default");
  assert.deepEqual(listed.slots, []);
  assert.equal(listed.reservation.sessionId, recording.id);
  h.advance(5999);
  const pending = await h.ok("GET", `${BASE}/${recording.id}`);
  assert.equal(pending.state, "uploading");
  assert.equal(pending.views.find(v => v.view === "side").state, "uploading");
  listed = await h.ok("GET", BASE);
  assert.deepEqual(listed.slots, [], "before grace, front does not prematurely publish workout");
  assert.equal(listed.reservation.sessionId, recording.id);
  h.advance(2);
  const saved = await h.ok("GET", `${BASE}/${recording.id}`);
  assert.equal(saved.state, "partial");
  assert.equal(saved.cameraCount, 1);
  assert.equal(saved.views.find(v => v.view === "front").state, "complete");
  assert.equal(saved.views.find(v => v.view === "side").state, "missing");
  listed = await h.ok("GET", BASE);
  assert.deepEqual(listed.slots.map(s => s.id), [recording.id]);
  assert.equal(listed.reservation, null, "disappeared side does not deadlock reservation");
  const playback = await h.ok("GET", `${BASE}/${recording.id}/playback?view=front`);
  const response = await fetch(playback.url);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  assert.equal((await h.call("GET", `${BASE}/${recording.id}/playback?view=side`)).status, 404);
  assert.equal((await h.call("POST", devicePath(recording.id, recording.side) + "/heartbeat", { ready: true })).status, 404, "late heartbeat cannot resurrect discarded side");
  assert.deepEqual((await h.ok("GET", BASE)).slots.map(s => s.id), [recording.id], "repeated cleanup does not duplicate slot");
}, { "recordings.finalizationGraceMs": 6000 }));

test("explicit removal of missing side immediately commits already finalized front", () => fixture(async h => {
  const recording = await h.begin(true), uploaded = await h.upload(recording, await h.video());
  assert.equal((await h.finalize(recording, uploaded.body)).status, 200);
  assert.deepEqual((await h.ok("GET", BASE)).slots, []);
  await h.ok("DELETE", devicePath(recording.id, recording.side));
  const listed = await h.ok("GET", BASE);
  assert.deepEqual(listed.slots.map(s => s.id), [recording.id]);
  assert.equal(listed.reservation, null);
  assert.equal(listed.slots[0].state, "partial");
  assert.equal(listed.slots[0].views.find(v => v.view === "side").state, "missing");
  assert.equal((await h.finalize(recording, uploaded.body)).status, 200);
  assert.deepEqual((await h.ok("GET", BASE)).slots.map(s => s.id), [recording.id]);
}));

test("under-13 age correction removes all saved and pending recording media and revokes capabilities", () => fixture(async h => {
  const bytes = await h.video();
  const saved = [await h.save(bytes), await h.save(bytes)];
  const playback = [];
  for (const recording of saved) playback.push(await h.ok("GET", `${BASE}/${recording.id}/playback?view=front`));
  const pending = await h.begin(false, undefined, 1000, { scoredHitTimesMs: [0, 750, 1000] }), upload = await h.upload(pending, bytes);
  assert.deepEqual((await h.store.read(h.identities.paid.subject)).sessions[pending.id].scoredHitTimesMs, [0, 750, 1000]);
  assert.equal((await h.ok("GET", BASE)).slots.length, 2);
  const corrected = await h.ok("PUT", "/v1/me/age", { month: 1, year: 2020 });
  assert.equal(corrected.band, "under13");
  assert.equal(corrected.removed, true);
  assert.equal(await h.athletes.get(h.identities.paid.subject), null, "actual account removal callback executed");
  for (const capability of playback) assert.equal((await fetch(capability.url)).status, 403, "all issued playback capabilities revoked");
  const response = await fetch(upload.urls[0], { method: "PUT", headers: { "content-type": "video/webm" }, body: bytes.subarray(0, Math.ceil(bytes.length / 3)) });
  assert.equal(response.status, 403, "pending upload cannot resurrect personal media after account removal");
  const state = await h.store.read(h.identities.paid.subject);
  assert.deepEqual(state.slots, []);
  assert.deepEqual(state.cleanup, []);
  assert.equal(Object.values(state.sessions).length, 3);
  for (const session of Object.values(state.sessions)) {
    assert.equal(session.deleted, true);
    assert.deepEqual(session.devices, {});
    assert.equal(Object.hasOwn(session, "markers"), false, "deleted tombstone retains no timeline");
    assert.equal(Object.hasOwn(session, "scoredHitTimesMs"), false, "account forget clears private scored events");
    assert.equal(Object.hasOwn(session, "playlistId"), false, "deleted tombstone retains no playlist metadata");
  }
  assert.deepEqual(await h.blobs.list("workout-recordings/"), [], "saved videos and pending fragments physically removed locally");
  assert.equal((await h.call("GET", BASE)).status, 403, "stale bearer cannot read after age/account removal");
}));

test("only controlling player heartbeat pauses after scheduled start and camera polls observe versioned state", () => fixture(async h => {
  const setup = await h.create(), id = setup.sessionId;
  const front = await h.register(id, "front", true, "camera"), side = await h.register(id, "side", true, "camera"), player = await h.register(id, "player");
  const otherPlayer = await h.register(id, "player");
  const started = await h.ok("POST", sessionPath(id) + "/start", h.startBody(player.deviceId));
  const beat = (deviceId, paused) => h.call("POST", devicePath(id, deviceId) + "/heartbeat", { ready: true, paused });
  assert.equal((await beat(player.deviceId, true)).status, 409, "countdown cannot be paused");
  const before = await h.ok("POST", devicePath(id, front.deviceId) + "/heartbeat", { ready: true });
  assert.equal(before.state, "scheduled"); assert.equal(before.version, started.version);
  h.advance(started.startAtMs - h.now());
  assert.equal((await beat(front.deviceId, true)).status, 409, "noncontrolling camera cannot pause");
  assert.equal((await beat(otherPlayer.deviceId, true)).status, 409, "losing player cannot pause");
  assert.equal((await beat(player.deviceId, "yes")).status, 400);
  const paused = await beat(player.deviceId, true);
  assert.equal(paused.status, 200); assert.equal(paused.body.state, "paused");
  assert.equal(paused.body.version, started.version + 1);
  const polled = await h.ok("POST", devicePath(id, side.deviceId) + "/heartbeat", { ready: true });
  assert.equal(polled.state, "paused"); assert.equal(polled.version, paused.body.version);
  assert.equal((await beat(player.deviceId, true)).body.version, paused.body.version, "retry is a no-op");
  const resumed = await beat(player.deviceId, false);
  assert.equal(resumed.body.state, "recording"); assert.equal(resumed.body.version, paused.body.version + 1);
  const camera = await h.ok("POST", devicePath(id, front.deviceId) + "/heartbeat", { ready: true });
  assert.equal(camera.state, "recording"); assert.equal(camera.version, resumed.body.version);
  const ended = await h.ok("POST", sessionPath(id) + "/end", { requestId: "pause-end", deviceId: player.deviceId, reason: "early_end" });
  assert.equal((await beat(player.deviceId, false)).status, 409, "late resume cannot resurrect ended session");
  const terminal = await h.ok("POST", devicePath(id, side.deviceId) + "/heartbeat", { ready: true });
  assert.equal(terminal.state, "ended"); assert.equal(terminal.version, ended.version);
}));
