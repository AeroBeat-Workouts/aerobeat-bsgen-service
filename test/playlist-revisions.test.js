// Actual handler/domain/local-store regressions. All records, approvals and identity
// are synthetic; loopback HTTP is real. No AWS or installed acceptance is claimed.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createPlaylists } from "../src/domain/playlists.js";
import { createLocalPlaylistStore, createLocalSettingsStore } from "../src/local/settings-picks.js";

const NOW = Date.parse("2026-12-03T14:00:00Z"), DATE = "2027-01-20";
const songs = ["a", "b", "c", "d"].map(mapId => ({ provider: "beatsaver", mapId }));
const draft = (id = "candidate") => ({ id, title: `Synthetic ${id}`, date: DATE, songs, themeId: "winter-holidays", themeNotes: { text: "Keep theme", tags: ["winter"] } });
const revision = { revises: "original", reason: "  Synthetic Derrick-approved association  " };
const path = "/v1/admin/playlists/candidate";
async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "playlist-revisions-"));
  const store = createLocalPlaylistStore({ root }), settings = createLocalSettingsStore({ root });
  await settings.set({ "daily.minMinutes": 1 });
  const playlists = createPlaylists({ store, settings, now: () => NOW });
  const bundle = { audioManifest: { sourceDurationSeconds: 120 }, packages: [{ difficulty: "Easy", package: { charts: [{ mode: "boxing", beats: [{ start: 1 }] }] } }] };
  const api = createApi({ playlists, settings,
    pipeline: { async lookup() { return { hit: true, record: { difficulties: ["Easy", "Normal", "Hard", "Expert", "ExpertPlus"] } }; }, async fetchPackage() { return new TextEncoder().encode(JSON.stringify(bundle)); } },
    fetchSongInfo: async key => { const i = songs.findIndex(s => key === `beatsaver:${s.mapId}`); return { artist: `Synthetic composer ${i}`, seconds: 120, available: true, bpm: [100, 128, 140, 120][i], nps: [3, 4, 5, 3.5][i], npsDifficulty: "Expert" }; },
    resolveIdentity: async token => token ? { subject: token, tier: token === "admin" ? "admin" : token, verified: true } : null });
  const call = (method, endpoint, body, actor = "operator", token = "admin") => api.handle({ method, path: endpoint, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "x-aerobeat-actor": actor }, body });
  const review = async id => {
    await playlists.saveCheck(id, { passed: true, results: [], synthetic: true }, "curator");
    await playlists.transition(id, "submitted", { by: "curator" });
    await playlists.saveCheck(id, { passed: true, results: [], synthetic: true }, "reviewer");
    await playlists.transition(id, "approved", { by: "reviewer", evidence: "Synthetic local E2E reference" });
    await playlists.transition(id, "derrick_pending", { by: "reviewer" });
  };
  await playlists.createDraft(draft("original"), "curator");
  await review("original");
  await playlists.transition("original", "scheduled", { by: "operator", date: DATE });
  await playlists.createDraft(draft(), "curator");
  const snapshot = () => readFile(join(root, "playlists.json"), "utf8");
  const link = () => playlists.setRevision("candidate", revision, "operator");
  try { await run({ root, store, settings, playlists, api, call, review, snapshot, link }); }
  finally { await rm(root, { recursive: true, force: true }); }
}

suite("controlled playlist revisions");
test("association is admin-only, exact-body validated and changes only link plus audit", () => fixture(async h => {
  await h.review("candidate");
  const before = await h.store.get("candidate"), allBefore = await h.snapshot();
  for (const [token, expected] of [[null, 401], ["free", 403], ["paid", 403]]) {
    assert.equal((await h.call("PUT", path + "/revision", revision, "operator", token)).status, expected);
    assert.equal(await h.snapshot(), allBefore);
  }
  const invalid = [undefined, null, [], "original", {}, { revises: "original" }, { reason: "yes" }, { ...revision, revises: null }, { ...revision, revises: " " }, { ...revision, reason: "\n " }, { ...revision, reason: 1 }, { ...revision, reason: "x".repeat(2001) }];
  for (const key of ["date", "status", "songs", "checks", "evidence", "log", "replacedBy", "unknown"]) invalid.push({ ...revision, [key]: "forbidden" });
  for (const body of invalid) {
    assert.equal((await h.call("PUT", path + "/revision", body)).status, 400, JSON.stringify(body));
    assert.equal(await h.snapshot(), allBefore);
  }
  assert.equal((await h.call("PUT", "/v1/admin/playlists/missing/revision", revision)).status, 404);
  const result = await h.call("PUT", path + "/revision", revision);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ...before, revises: "original", log: [...before.log, { at: new Date(NOW).toISOString(), by: "operator", from: before.status, to: before.status, reason: revision.reason.trim(), oldRevises: null, newRevises: "original" }] });
  assert.equal(await h.store.getDay(DATE), "original");
  const linked = await h.snapshot();
  assert.deepEqual((await h.call("PUT", path + "/revision", revision)).body, result.body);
  assert.equal(await h.snapshot(), linked, "same association is write-free");
}));

test("invalid originals, candidate states and calendar/date ownership reject association without writes", () => fixture(async h => {
  const candidate = await h.store.get("candidate"), original = await h.store.get("original");
  for (const scenario of ["self", "missing", "original-draft", "released", "today", "wrong-date", "invalid-date", "occupied", "empty-slot", "candidate-scheduled", "candidate-archived", "candidate-rejected", "candidate-removed"]) {
    await h.store.put(candidate); await h.store.put(original); await h.store.setDay(DATE, "original");
    let body = revision;
    if (scenario === "self") body = { ...revision, revises: "candidate" };
    else if (scenario === "missing") body = { ...revision, revises: "absent" };
    else if (scenario === "original-draft") await h.store.put({ ...original, status: "draft" });
    else if (["released", "today"].includes(scenario)) {
      const date = scenario === "today" ? "2026-12-03" : "2026-12-02";
      await h.store.put({ ...original, date }); await h.store.put({ ...candidate, date }); await h.store.setDay(date, "original");
    } else if (scenario === "wrong-date") await h.store.put({ ...candidate, date: "2027-01-21" });
    else if (scenario === "invalid-date") await h.store.put({ ...candidate, date: "2027-02-30" });
    else if (scenario === "occupied" || scenario === "empty-slot") await h.store.setDay(DATE, scenario === "occupied" ? "someone-else" : null);
    else if (scenario.startsWith("candidate-")) await h.store.put({ ...candidate, status: scenario.slice(10) });
    const before = await h.snapshot();
    assert.equal((await h.call("PUT", path + "/revision", body)).status, 400, scenario);
    assert.equal(await h.snapshot(), before, scenario);
  }
}));

test("draft create/replacement rejects controlled fields including null and preserves omitted association", () => fixture(async h => {
  for (const id of ["new", "candidate"]) for (const key of ["revises", "replacedBy"]) for (const value of ["original", null, false]) {
    const before = await h.snapshot();
    assert.equal((await h.call("POST", "/v1/admin/playlists", { ...draft(id), [key]: value })).status, 400);
    assert.equal(await h.snapshot(), before);
  }
  await h.link(); const before = await h.store.get("candidate");
  const saved = await h.call("POST", "/v1/admin/playlists", { ...draft(), title: "Edited candidate" });
  assert.equal(saved.status, 200); assert.equal(saved.body.revises, "original");
  assert.deepEqual(saved.body.log.slice(0, -1), before.log);
}));

test("check excludes only validated original, still fails another case-insensitive repeat, and stale check writes nothing", () => fixture(async h => {
  const unlinked = await h.call("POST", path + "/check");
  assert.equal(unlinked.body.passed, false);
  assert.equal(unlinked.body.results.filter(r => r.rule.endsWith("not used in the last 12 weeks") && !r.ok).length, 4);
  await h.link();
  const checked = await h.call("POST", path + "/check");
  assert.equal(checked.status, 200); assert.equal(checked.body.passed, true, JSON.stringify(checked.body));
  await h.store.put({ ...draft("other"), status: "scheduled", date: "2027-01-21", songs: [{ provider: "beatsaver", mapId: "A" }], log: [] });
  const repeated = await h.call("POST", path + "/check");
  assert.equal(repeated.body.passed, false);
  assert.deepEqual(repeated.body.results.filter(r => !r.ok).map(r => r.rule), ["beatsaver:a: not used in the last 12 weeks"]);
  await h.store.setDay(DATE, "other"); const before = await h.snapshot();
  assert.equal((await h.call("POST", path + "/check")).status, 400);
  assert.equal(await h.snapshot(), before, "invalid association must not append a report");
}));

test("historical links use normal checks while every active candidate still revalidates ownership", () => fixture(async h => {
  await h.link();
  const candidate = await h.store.get("candidate"), original = await h.store.get("original");
  await h.store.put({ ...original, status: "archived", replacedBy: "candidate" });
  for (const status of ["draft", "changes_requested", "submitted", "approved", "derrick_pending"]) {
    await h.store.put({ ...candidate, status });
    const before = await h.snapshot();
    assert.equal((await h.call("POST", path + "/check")).status, 400, status);
    assert.equal(await h.snapshot(), before);
  }
  for (const status of ["scheduled", "archived", "rejected", "removed"]) {
    await h.store.put({ ...candidate, status });
    const checked = await h.call("POST", path + "/check");
    assert.equal(checked.status, 200, status);
    assert.equal(checked.body.passed, true, status);
    await h.store.put({ ...draft("other"), status: "scheduled", date: "2027-01-21", songs: [{ provider: "beatsaver", mapId: "A" }], log: [] });
    const repeated = await h.call("POST", path + "/check");
    assert.equal(repeated.status, 200, status);
    assert.deepEqual(repeated.body.results.filter(r => !r.ok).map(r => r.rule), ["beatsaver:a: not used in the last 12 weeks"], status);
    await h.store.put({ ...draft("other"), status: "draft", log: [] });
  }
}));

test("linked scheduling cannot borrow original approvals and requires own pending review, evidence and reason", () => fixture(async h => {
  await h.link(); const linked = await h.store.get("candidate");
  await h.review("candidate"); const ready = await h.store.get("candidate");
  const cases = [
    { ...linked, status: "derrick_pending" },
    { ...ready, status: "approved" },
    { ...ready, checks: [] },
    { ...ready, checks: ready.checks.filter(c => c.by !== "curator") },
    { ...ready, checks: ready.checks.filter(c => c.by !== "reviewer") },
    { ...ready, checks: [...ready.checks, { by: "reviewer", passed: false }] },
    { ...ready, log: ready.log.map(l => l.to === "approved" ? { ...l, evidence: "" } : l) },
    { ...ready, log: ready.log.map(l => l.to === "approved" ? { ...l, by: "curator" } : l) },
  ];
  for (const candidate of cases) {
    await h.store.put(candidate); const before = await h.snapshot();
    assert.equal((await h.call("POST", path + "/status", { to: "scheduled", reason: "Approved synthetic replacement" })).status, 400);
    assert.equal(await h.snapshot(), before);
  }
  await h.store.put(ready);
  for (const reason of [undefined, null, "", " \n "]) {
    const before = await h.snapshot();
    assert.equal((await h.call("POST", path + "/status", { to: "scheduled", reason })).status, 400);
    assert.equal(await h.snapshot(), before);
  }
}));

test("stale, released, occupied, wrong-original, wrong-date and other-repeat scheduling are write-free", () => fixture(async h => {
  await h.link(); await h.review("candidate");
  const candidate = await h.store.get("candidate"), original = await h.store.get("original");
  for (const scenario of ["archived-original", "occupied", "empty", "wrong-original", "released", "other-repeat", "wrong-date"]) {
    await h.store.put(candidate); await h.store.put(original); await h.store.setDay(DATE, "original");
    await h.store.put({ ...draft("other"), status: "draft", log: [] });
    let body = { to: "scheduled", reason: "Synthetic replacement approved" };
    if (scenario === "archived-original") await h.store.put({ ...original, status: "archived" });
    if (scenario === "occupied" || scenario === "empty") await h.store.setDay(DATE, scenario === "empty" ? null : "other");
    if (scenario === "wrong-original") await h.store.put({ ...candidate, revises: "other" });
    if (scenario === "released") { await h.store.put({ ...candidate, date: "2026-12-03" }); await h.store.put({ ...original, date: "2026-12-03" }); await h.store.setDay("2026-12-03", "original"); }
    if (scenario === "other-repeat") await h.store.put({ ...draft("other"), date: "2027-01-21", status: "scheduled", songs: [{ provider: "beatsaver", mapId: "A" }], log: [] });
    if (scenario === "wrong-date") body.date = "2027-01-21";
    const before = await h.snapshot();
    assert.equal((await h.call("POST", path + "/status", body)).status, 400, scenario);
    assert.equal(await h.snapshot(), before, scenario);
  }
}));

test("real local CAS refuses racing candidate, original or calendar edits without partial replacement", () => fixture(async h => {
  await h.link(); await h.review("candidate");
  const candidate = await h.store.get("candidate"), original = await h.store.get("original");
  const atomicReplace = h.store.atomicReplace, peer = createLocalPlaylistStore({ root: h.root });
  for (const target of ["candidate", "original", "calendar"]) {
    await h.store.put(candidate); await h.store.put(original); await h.store.setDay(DATE, "original");
    let raced;
    h.store.atomicReplace = async change => {
      if (target === "calendar") await peer.setDay(DATE, "peer-winner");
      else await peer.put({ ...(target === "candidate" ? candidate : original), title: "Peer edit survives" });
      raced = await h.snapshot();
      return atomicReplace(change);
    };
    assert.equal((await h.call("POST", path + "/status", { to: "scheduled", reason: "Approved" })).status, 400);
    assert.equal(await h.snapshot(), raced, target);
  }
  h.store.atomicReplace = atomicReplace;
}));

test("real local atomic write failure leaves both playlists and calendar unchanged and permits recovery", () => fixture(async h => {
  await h.link(); await h.review("candidate"); const before = await h.snapshot();
  // Force the actual file write (before rename) to fail, rather than replacing
  // atomicReplace with a fake that could not reveal partial local mutations.
  await mkdir(join(h.root, "playlists.json.tmp"));
  assert.equal((await h.call("POST", path + "/status", { to: "scheduled", reason: "Approved" })).status, 500);
  assert.equal(await h.snapshot(), before);
  await rm(join(h.root, "playlists.json.tmp"), { recursive: true });
  assert.equal((await h.call("POST", path + "/status", { to: "scheduled", reason: "Approved" })).status, 200);
}));

test("actual loopback HTTP runs candidate's own checks and review, atomically replaces, retains full admin original", () => fixture(async h => {
  let requests = 0;
  const server = createServer(async (req, res) => {
    try {
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString("utf8"), url = new URL(req.url, "http://localhost");
      const result = await h.api.handle({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body: raw ? JSON.parse(raw) : undefined });
      requests++; res.writeHead(result.status, { "content-type": "application/json", ...result.headers }); res.end(JSON.stringify(result.body));
    } catch (error) { res.writeHead(500, { "content-type": "application/json" }); res.end(JSON.stringify({ message: error.message })); }
  });
  try {
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const call = async (method, suffix, body, actor = "operator", token = "admin", expected = 200) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/v1/admin/playlists${suffix}`, { method, headers: { "content-type": "application/json", "x-aerobeat-actor": actor, ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const result = await response.json(); assert.equal(response.status, expected, `${method} ${suffix}: ${JSON.stringify(result)}`); return result;
    };
    const original = await h.store.get("original");
    await call("PUT", "/candidate/revision", revision, "operator", null, 401);
    await call("PUT", "/candidate/revision", revision, "operator", "paid", 403);
    await call("PUT", "/candidate/revision", { ...revision, replacedBy: "forbidden" }, "operator", "admin", 400);
    await call("PUT", "/candidate/revision", revision);
    await call("POST", "/candidate/status", { to: "scheduled", reason: "Cannot skip review" }, "operator", "admin", 400);
    assert.equal((await call("POST", "/candidate/check", undefined, "curator")).passed, true);
    await call("POST", "/candidate/status", { to: "submitted" }, "curator");
    await call("POST", "/candidate/status", { to: "approved", evidence: "Synthetic E2E" }, "reviewer", "admin", 400);
    assert.equal((await call("POST", "/candidate/check", undefined, "reviewer")).passed, true);
    await call("POST", "/candidate/status", { to: "approved", evidence: "Synthetic E2E" }, "curator", "admin", 400);
    await call("POST", "/candidate/status", { to: "approved" }, "reviewer", "admin", 400);
    await call("POST", "/candidate/status", { to: "approved", evidence: "Synthetic local HTTP E2E" }, "reviewer");
    await call("POST", "/candidate/status", { to: "scheduled", reason: "Must be pending" }, "operator", "admin", 400);
    await call("POST", "/candidate/status", { to: "derrick_pending" }, "reviewer");
    const ready = await h.store.get("candidate");
    await call("POST", "/candidate/status", { to: "scheduled", reason: " " }, "operator", "admin", 400);
    const scheduled = await call("POST", "/candidate/status", { to: "scheduled", reason: "  Approved synthetic replacement  " });
    assert.deepEqual(scheduled, { ...ready, status: "scheduled", log: [...ready.log, { at: new Date(NOW).toISOString(), by: "operator", from: "derrick_pending", to: "scheduled", reason: "Approved synthetic replacement" }] });
    const listed = await call("GET", "");
    const archived = listed.playlists.find(p => p.id === "original");
    assert.deepEqual(archived, { ...original, status: "archived", replacedBy: "candidate", log: [...original.log, { at: new Date(NOW).toISOString(), by: "operator", from: "scheduled", to: "archived", reason: "Approved synthetic replacement", replacedBy: "candidate" }] });
    assert.deepEqual(listed.playlists.find(p => p.id === "candidate"), scheduled);
    assert.equal(await h.store.getDay(DATE), "candidate");
    assert.deepEqual(await createLocalPlaylistStore({ root: h.root }).get("original"), archived, "retained across store reopen");
    assert.deepEqual(await h.playlists.archive(), [], "archived original is not an athlete release");
    const songPath = "/candidate/songs/beatsaver/B";
    const edit = { artist: "  Example Band  " };
    const beforeEdit = await h.snapshot();
    await call("PATCH", songPath, edit, "operator", null, 401);
    await call("PATCH", songPath, edit, "operator", "paid", 403);
    await call("PATCH", songPath, { ...edit, mapId: "c" }, "operator", "admin", 400);
    assert.equal(await h.snapshot(), beforeEdit);
    const corrected = await call("PATCH", songPath, edit);
    assert.deepEqual(corrected, { ...scheduled,
      songs: scheduled.songs.map((s, i) => i === 1 ? { ...s, artist: "Example Band" } : s),
      log: [...scheduled.log, { at: new Date(NOW).toISOString(), by: "operator", from: "scheduled", to: "scheduled",
        reason: "song metadata updated", songKey: "beatsaver:b", oldArtist: null, newArtist: "Example Band" }] });
    assert.deepEqual(await createLocalPlaylistStore({ root: h.root }).get("candidate"), corrected);
    assert.equal(await h.store.getDay(DATE), "candidate");
    const after = await h.snapshot();
    assert.deepEqual(await call("PATCH", songPath, edit), corrected);
    await call("POST", "/candidate/status", { to: "scheduled", reason: "Retry cannot replace again" }, "operator", "admin", 400);
    assert.equal(await h.snapshot(), after);
    const postSwap = await call("POST", "/candidate/check", undefined, "reviewer");
    assert.equal(postSwap.passed, true, "scheduled revision must remain normally checkable after replacement");
    assert.deepEqual(postSwap.results.filter(r => !r.ok), []);
    await h.store.put({ ...draft("other"), status: "scheduled", date: "2027-01-21", songs: [{ provider: "beatsaver", mapId: "A" }], log: [] });
    const repeatedAfterSwap = await call("POST", "/candidate/check", undefined, "reviewer");
    assert.equal(repeatedAfterSwap.passed, false);
    assert.deepEqual(repeatedAfterSwap.results.filter(r => !r.ok).map(r => r.rule), ["beatsaver:a: not used in the last 12 weeks"], "historical link must not skip any other scheduled repeat");
    console.log(`ACTUAL playlist revision HTTP: ${requests} real HTTP requests; own checks/review, replacement, full admin retention and normal post-swap checks passed; synthetic local data only.`);
  } finally {
    if (server.listening) { const closed = once(server, "close"); server.close(); server.closeAllConnections(); await closed; }
  }
}));
