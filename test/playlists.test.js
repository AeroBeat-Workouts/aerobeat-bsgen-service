// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSettingsStore, createLocalPickStore, createLocalPlaylistStore } from "../src/local/settings-picks.js";
import { createPlaylists } from "../src/domain/playlists.js";
import { createApi } from "../src/api/handler.js";

const DAY = Date.parse("2026-12-10T12:00:00Z");
async function harness({ failLookup = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), "pl-"));
  const settings = createLocalSettingsStore({ root }), picks = createLocalPickStore({ root, now: () => DAY });
  const playlists = createPlaylists({ store: createLocalPlaylistStore({ root }), settings, now: () => DAY });
  const record = { chartKey: "k", packageSha256: "s", stars: [2] };
  const pipeline = /** @type {any} */ ({ async submit() { return { state: "done", record }; }, async lookup() { if (failLookup) throw Object.assign(new Error("provider timed out"), { code: "provider_unavailable" }); return { hit: true, record }; }, async fetchPackage() { return new Uint8Array([1]); } });
  const who = { "t-paid": { subject: "p", tier: "paid", verified: true }, "t-free": { subject: "f", tier: "free", verified: true }, "t-admin": { subject: "a", tier: "admin", verified: true } };
  const api = createApi({ pipeline, settings, picks, playlists, resolveIdentity: async (t) => /** @type {any} */ (who)[t ?? ""] ?? null });
  const call = (method, path, tok, body) => api.handle({ method, path, headers: tok ? { authorization: `Bearer ${tok}`, "x-aerobeat-actor": "test" } : {}, body });
  const make = async (id, date, songs, stopAt = "scheduled") => {
    await call("POST", "/v1/admin/playlists", "t-admin", { id, title: id, songs: songs.map((m) => ({ provider: "beatsaver", mapId: m })) });
    await playlists.saveCheck(id, { passed: true, results: [] }, "curator");
    await playlists.transition(id, "submitted", { by: "curator" });
    await playlists.saveCheck(id, { passed: true, results: [] }, "reviewer");
    await playlists.transition(id, "approved", { by: "reviewer", evidence: "e2e ok" });
    if (stopAt === "approved") return;
    await playlists.transition(id, "derrick_pending", { by: "reviewer" });
    if (stopAt === "derrick_pending") return;
    return call("POST", `/v1/admin/playlists/${id}/status`, "t-admin", { to: "scheduled", date });
  };
  return { call, make, playlists };
}

suite("playlists");

test("title metadata PATCH is admin-only and leaves denied requests unchanged", async () => {
  const h = await harness();
  await h.make("rename", "2026-12-20", ["second", "first"]);
  const before = await h.playlists.get("rename");
  for (const [token, status] of [[undefined, 401], ["t-free", 403], ["t-paid", 403]]) {
    assert.equal((await h.call("PATCH", "/v1/admin/playlists/rename", token, { title: "New" })).status, status);
    assert.deepEqual(await h.playlists.get("rename"), before);
  }
});

test("title metadata PATCH preserves approved/pending/scheduled content, evidence and calendar", async () => {
  const h = await harness();
  for (const status of ["approved", "derrick_pending", "scheduled"]) {
    await h.make(status, `2026-12-${status === "approved" ? "20" : status === "derrick_pending" ? "21" : "22"}`, ["second", "first"], status);
    await h.playlists.setThemeNotes(status, { text: "Keep this", tags: ["winter"], themeId: "winter-holidays" }, "curator");
    const before = await h.playlists.get(status);
    const dayBefore = await h.playlists.store.getDay(before.date);
    const response = await h.call("PATCH", `/v1/admin/playlists/${status}`, "t-admin", { title: "  New title  " });
    assert.equal(response.status, 200);
    const after = await h.playlists.get(status);
    const entry = { at: new Date(DAY).toISOString(), by: "test", from: status, to: status, reason: "playlist title updated", oldTitle: before.title, newTitle: "New title" };
    assert.deepEqual(after, { ...before, title: "New title", log: [...before.log, entry] });
    assert.deepEqual(response.body, after);
    assert.deepEqual(after.songs.map((s) => s.mapId), ["second", "first"]);
    assert.ok(after.checks.length && after.log.some((l) => l.evidence === "e2e ok"));
    assert.equal(await h.playlists.store.getDay(before.date), dayBefore);
  }
});

test("title metadata rejects invalid bodies and every unknown field without writes", async () => {
  const h = await harness();
  await h.make("validation", "2026-12-20", ["a"]);
  const before = await h.playlists.get("validation");
  const invalid = [undefined, null, [], "New", {}, { title: null }, { title: 42 }, { title: "" }, { title: " \n\t " }, { title: "x".repeat(201) }];
  for (const field of ["songs", "status", "date", "checks", "check", "log", "evidence", "themeId", "artist", "id", "unknown"]) invalid.push({ title: "New", [field]: "forbidden" });
  for (const body of invalid) {
    const response = await h.call("PATCH", "/v1/admin/playlists/validation", "t-admin", body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(response.body.code, "invalid_request");
    assert.deepEqual(await h.playlists.get("validation"), before);
  }
  assert.equal((await h.call("PATCH", "/v1/admin/playlists/validation", "t-admin", { title: "x".repeat(200) })).status, 200);
});

test("title metadata missing ID is 404 and normalized no-op neither writes nor logs", async () => {
  const h = await harness();
  assert.equal((await h.call("PATCH", "/v1/admin/playlists/missing", "t-admin", { title: "New" })).status, 404);
  await h.make("same", "2026-12-20", ["a"]);
  const before = await h.playlists.get("same");
  let writes = 0;
  const put = h.playlists.store.put;
  h.playlists.store.put = async (p) => { writes++; await put(p); };
  const response = await h.call("PATCH", "/v1/admin/playlists/same", "t-admin", { title: " same " });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, before);
  assert.deepEqual(await h.playlists.get("same"), before);
  assert.equal(writes, 0);
});

test("title metadata domain rejects extra fields and unreviewed statuses", async () => {
  const h = await harness();
  await h.playlists.createDraft({ id: "draft", title: "Draft", songs: [{ provider: "beatsaver", mapId: "a" }] }, "curator");
  const before = await h.playlists.get("draft");
  await assert.rejects(() => h.playlists.renameTitle("draft", { title: "New", songs: [] }, "test"), { code: "invalid_request" });
  assert.equal((await h.call("PATCH", "/v1/admin/playlists/draft", "t-admin", { title: "New" })).status, 400);
  assert.deepEqual(await h.playlists.get("draft"), before);
});

test("POST check persists lookup failure as a failed report and blocks submission", async () => {
  const h = await harness({ failLookup: true });
  await h.call("POST", "/v1/admin/playlists", "t-admin", { id: "timeout", title: "Timeout", songs: ["a", "b", "c", "d"].map((mapId) => ({ provider: "beatsaver", mapId })) });
  const checked = await h.call("POST", "/v1/admin/playlists/timeout/check", "t-admin");
  assert.equal(checked.status, 200);
  const report = /** @type {any} */ (checked.body);
  assert.equal(report.passed, false);
  assert.equal(report.results.filter((r) => r.rule.endsWith(": chart ready") && !r.ok && r.detail === "chart lookup failed; retry check").length, 4);
  assert.equal((await h.call("POST", "/v1/admin/playlists/timeout/status", "t-admin", { to: "submitted" })).status, 400);
});

test("review states must follow the flow; scheduling needs a free date", async () => {
  const h = await harness();
  await h.call("POST", "/v1/admin/playlists", "t-admin", { id: "x", title: "X", songs: [{ provider: "beatsaver", mapId: "a1" }] });
  assert.equal((await h.call("POST", "/v1/admin/playlists/x/status", "t-admin", { to: "scheduled", date: "2026-12-10" })).status, 400, "cannot skip review");
  assert.equal((await h.make("p1", "2026-12-10", ["a1"])).status, 200);
  assert.equal((await h.make("p2", "2026-12-10", ["a2"])).status, 400, "date taken");
  assert.equal((await h.call("POST", "/v1/admin/playlists", "t-paid", { id: "y" })).status, 403);
});

test("daily is open to guests; archive is paid; released only after its date", async () => {
  const h = await harness();
  await h.make("old", "2026-12-09", ["o1"]); await h.make("today", "2026-12-10", ["t1"]); await h.make("future", "2026-12-20", ["f1"]);
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/playlists/daily")).body).id, "today");
  assert.equal((await h.call("GET", "/v1/playlists", "t-free")).status, 403);
  assert.deepEqual(/** @type {any} */ ((await h.call("GET", "/v1/playlists", "t-paid")).body).playlists.map((p) => p.id), ["today", "old"]);
  assert.equal((await h.call("GET", "/v1/playlists/future", "t-paid")).status, 404, "future playlists are hidden");
  assert.equal(await h.playlists.bufferDays(), 1, "the 11th is a gap");
});

test("playlist songs are free picks: daily for everyone, archive for paid", async () => {
  const h = await harness();
  await h.make("old", "2026-12-09", ["o1"]); await h.make("today", "2026-12-10", ["t1"]);
  assert.equal(/** @type {any} */ ((await h.call("POST", "/v1/picks", "t-free", { provider: "beatsaver", mapId: "t1", via: "daily" })).body).counted, false);
  assert.equal((await h.call("POST", "/v1/picks", "t-free", { provider: "beatsaver", mapId: "o1", via: "playlist" })).status, 403);
  assert.equal(/** @type {any} */ ((await h.call("POST", "/v1/picks", "t-paid", { provider: "beatsaver", mapId: "o1", via: "playlist" })).body).counted, false);
  assert.equal((await h.call("GET", "/v1/maps/beatsaver/t1/package")).status, 200, "guest gets today's daily package");
  assert.deepEqual(/** @type {any} */ ((await h.call("GET", "/v1/library", "t-paid")).body).songs.map((s) => s.song), ["beatsaver:o1"]);
});

test("an empty daily slot falls back to the oldest archive playlist", async () => {
  const h = await harness();
  await h.make("a", "2026-12-01", ["x"]); await h.make("b", "2026-12-05", ["y"]);
  const d = /** @type {any} */ ((await h.call("GET", "/v1/playlists/daily")).body);
  assert.equal(d.id, "a"); assert.equal(d.fallback, true);
});

test("hand-off rules: passing checks, a different reviewer, evidence, reasons", async () => {
  const h = await harness();
  const p = h.playlists;
  await p.createDraft({ id: "h", title: "H", songs: [{ provider: "beatsaver", mapId: "a" }] }, "curator");
  await assert.rejects(() => p.transition("h", "submitted", { by: "curator" }), /passing check/);
  await p.saveCheck("h", { passed: false, results: [] }, "curator");
  await assert.rejects(() => p.transition("h", "submitted", { by: "curator" }), /passing check/);
  await p.saveCheck("h", { passed: true, results: [] }, "curator");
  await p.transition("h", "submitted", { by: "curator" });
  await p.saveCheck("h", { passed: true, results: [] }, "curator");
  await assert.rejects(() => p.transition("h", "approved", { by: "curator", evidence: "x" }), /different actor/);
  await p.saveCheck("h", { passed: true, results: [] }, "reviewer");
  await assert.rejects(() => p.transition("h", "approved", { by: "reviewer" }), /evidence/);
  await assert.rejects(() => p.transition("h", "changes_requested", { by: "reviewer" }), /reason/);
  const done = await p.transition("h", "changes_requested", { by: "reviewer", reason: "song 2 too slow" });
  assert.equal(done.log.at(-1).reason, "song 2 too slow");
});

test("themeNotes: saved with a draft, editable any time, admin-only", async () => {
  const h = await harness();
  await h.call("POST", "/v1/admin/playlists", "t-admin", { id: "tn", title: "T", songs: [{ provider: "beatsaver", mapId: "a" }], themeNotes: { text: "first snow", tags: ["Winter", "aurora"] } });
  assert.deepEqual((await h.playlists.get("tn")).themeNotes, { text: "first snow", tags: ["winter", "aurora"] });
  assert.equal((await h.call("PUT", "/v1/admin/playlists/tn/theme-notes", "t-admin", { text: "night sky", tags: ["night sky"] })).status, 200);
  assert.equal((await h.playlists.get("tn")).themeNotes.text, "night sky");
  assert.equal((await h.call("PUT", "/v1/admin/playlists/tn/theme-notes", "t-paid", { text: "x" })).status, 403);
});

test("themeId: kebab-case, kept on draft, returned to athletes", async () => {
  const h = await harness();
  assert.equal((await h.call("POST", "/v1/admin/playlists", "t-admin", { id: "ti", title: "T", themeId: "Winter Holidays", songs: [{ provider: "beatsaver", mapId: "a" }] })).status, 400);
  await h.make("ti", "2026-12-10", ["a"]);
  await h.playlists.setThemeNotes("ti", { text: "x", themeId: "winter-holidays" }, "curator");
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/playlists/daily")).body).themeId, "winter-holidays");
});
