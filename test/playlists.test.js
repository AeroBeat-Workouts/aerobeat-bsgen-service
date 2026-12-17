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
async function harness({ failLookup = false, checkReady = false, songInfos = {} } = {}) {
  const root = await mkdtemp(join(tmpdir(), "pl-"));
  const settings = createLocalSettingsStore({ root }), picks = createLocalPickStore({ root, now: () => DAY });
  const playlists = createPlaylists({ store: createLocalPlaylistStore({ root }), settings, now: () => DAY });
  const record = { chartKey: "k", packageSha256: "s", stars: [2], ...(checkReady ? { difficulties: ["Easy", "Normal", "Hard", "Expert", "ExpertPlus"] } : {}) };
  const bundle = { audioManifest: { sourceDurationSeconds: 120 }, packages: [{ difficulty: "Easy", package: { charts: [{ mode: "boxing", beats: [{ start: 1 }] }] } }] };
  const pipeline = /** @type {any} */ ({ async submit() { return { state: "done", record }; }, async lookup() { if (failLookup) throw Object.assign(new Error("provider timed out"), { code: "provider_unavailable" }); return { hit: true, record }; }, async fetchPackage() { return checkReady ? new TextEncoder().encode(JSON.stringify(bundle)) : new Uint8Array([1]); } });
  const who = { "t-paid": { subject: "p", tier: "paid", verified: true }, "t-free": { subject: "f", tier: "free", verified: true }, "t-admin": { subject: "a", tier: "admin", verified: true } };
  const api = createApi({ pipeline, settings, picks, playlists, resolveIdentity: async (t) => /** @type {any} */ (who)[t ?? ""] ?? null,
    ...(checkReady ? { fetchSongInfo: async (k) => ({ artist: "Same composer", seconds: 120, available: true, bpm: ({ "beatsaver:a": 100, "beatsaver:b": 128, "beatsaver:c": 140, "beatsaver:d": 120 })[k], nps: ({ "beatsaver:a": 3, "beatsaver:b": 4, "beatsaver:c": 5, "beatsaver:d": 3.5 })[k], npsDifficulty: "Expert", ...songInfos[k] }) } : {}) });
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

test("actual check handler persists canonical NPS failures and observed celebration pass", async () => {
  const cases = [
    { values: [4.057, 4.087, 0.893], ids: ["4b4", "80b", "2eece"], pass: true },
    { values: [1, 2.6, 0.8], pass: true },
    { values: [3, 4.601, 2], fail: "NPS upstep" },
    { values: [4.4, 6, 2], pass: true },
    { values: [4.5, 6.001, 2], fail: "NPS maximum" },
    { values: [4, 5, 3], pass: true },
    { values: [5, 4, 3], fail: "warm-up first" },
    { values: [3, 4, 5], fail: "hardest not last" },
    { values: [null, 4, 2], fail: "NPS known" },
  ];
  for (const [i, c] of cases.entries()) {
    const ids = c.ids ?? ["a", "b", "c"];
    const songInfos = Object.fromEntries(ids.map((id, j) => [`beatsaver:${id}`, { nps: c.values[j], npsDifficulty: j === 1 ? "Hard" : "Expert", bpm: [170, 169, 132][j] }]));
    const h = await harness({ checkReady: true, songInfos });
    await h.call("POST", "/v1/admin/playlists", "t-admin", { id: `nps-${i}`, title: "Curve", songs: ids.map((mapId) => ({ provider: "beatsaver", mapId })) });
    await h.call("PUT", `/v1/admin/playlists/nps-${i}/celebration`, "t-admin", { enabled: true, reason: "Synthetic approved celebration" });
    const r = await h.call("POST", `/v1/admin/playlists/nps-${i}/check`, "t-admin");
    assert.equal(r.status, 200);
    assert.equal(r.body.passed, Boolean(c.pass), JSON.stringify(r.body.results));
    if (c.fail) assert.ok(r.body.results.some((row) => !row.ok && row.rule.endsWith(c.fail)), c.fail);
    assert.deepEqual((await h.playlists.get(`nps-${i}`)).checks.at(-1), { ...r.body, by: "test" });
    const submitted = await h.call("POST", `/v1/admin/playlists/nps-${i}/status`, "t-admin", { to: "submitted" });
    assert.equal(submitted.status, c.pass ? 200 : 400, "failed NPS report must block submission despite celebration");
  }
});

test("celebration PUT is admin-only; public/me bodies cannot set the flag", async () => {
  const h = await harness();
  await h.make("celebrate", "2026-12-20", ["a"]);
  const before = await h.playlists.get("celebrate");
  for (const [token, status] of [[undefined, 401], ["t-free", 403], ["t-paid", 403]]) {
    assert.equal((await h.call("PUT", "/v1/admin/playlists/celebrate/celebration", token, { enabled: true, reason: "Approved" })).status, status);
    assert.deepEqual(await h.playlists.get("celebrate"), before);
  }
  for (const path of ["/v1/playlists/celebrate/celebration", "/v1/me/playlists/celebrate/celebration", "/v1/me/prefs"]) {
    await h.call("PUT", path, "t-paid", { celebration: true, enabled: true, reason: "not an admin" });
    assert.deepEqual(await h.playlists.get("celebrate"), before);
  }
});

test("celebration updates only controlled flag and existing audit in active known statuses", async () => {
  const h = await harness();
  for (const status of ["draft", "changes_requested", "submitted", "approved", "derrick_pending", "scheduled"]) {
    await h.make(status, "2026-12-20", ["b", "a"], "approved");
    const seed = await h.playlists.get(status);
    await h.playlists.store.put({ ...seed, status, date: "2026-12-20", themeNotes: { text: "Keep theme", tags: ["winter"] }, extraEvidence: { copyright: "retained" } });
    const before = await h.playlists.get(status), day = await h.playlists.store.getDay(before.date);
    const response = await h.call("PUT", `/v1/admin/playlists/${status}/celebration`, "t-admin", { enabled: true, reason: "  Derrick approved synthetic celebration  " });
    assert.equal(response.status, 200);
    const entry = { at: new Date(DAY).toISOString(), by: "test", from: status, to: status, reason: "Derrick approved synthetic celebration", oldCelebration: false, newCelebration: true };
    assert.deepEqual(response.body, { ...before, celebration: true, log: [...before.log, entry] });
    assert.deepEqual(await h.playlists.get(status), response.body);
    assert.equal(await h.playlists.store.getDay(before.date), day);
    const disabled = await h.call("PUT", `/v1/admin/playlists/${status}/celebration`, "t-admin", { enabled: false, reason: "Return to normal rubric" });
    assert.equal(disabled.status, 200);
    assert.equal(disabled.body.celebration, false);
    assert.deepEqual(disabled.body.checks, before.checks);
    assert.deepEqual(disabled.body.log.at(-1), { ...entry, reason: "Return to normal rubric", oldCelebration: true, newCelebration: false });
  }
});

test("celebration validates exact small body, missing playlist and inactive/unknown status without writes", async () => {
  const h = await harness();
  await h.make("validation", "2026-12-20", ["a"]);
  const before = await h.playlists.get("validation");
  const invalid = [undefined, null, [], "true", {}, { enabled: true }, { reason: "Approved" }, { enabled: "true", reason: "Approved" }, { enabled: true, reason: null }, { enabled: true, reason: " \n " }, { enabled: true, reason: "x".repeat(2001) }];
  for (const field of ["celebration", "status", "songs", "checks", "log", "evidence", "date", "unknown"]) invalid.push({ enabled: true, reason: "Approved", [field]: "forbidden" });
  for (const body of invalid) {
    assert.equal((await h.call("PUT", "/v1/admin/playlists/validation/celebration", "t-admin", body)).status, 400, JSON.stringify(body));
    assert.deepEqual(await h.playlists.get("validation"), before);
  }
  await assert.rejects(() => h.playlists.setCelebration("validation", { enabled: true, reason: "Approved", songs: [] }, "test"), { code: "invalid_request" });
  assert.equal((await h.call("PUT", "/v1/admin/playlists/missing/celebration", "t-admin", { enabled: true, reason: "Approved" })).status, 404);
  for (const status of ["rejected", "removed", "unknown"]) {
    await h.playlists.store.put({ ...before, status });
    assert.equal((await h.call("PUT", "/v1/admin/playlists/validation/celebration", "t-admin", { enabled: true, reason: "Approved" })).status, 400);
    assert.deepEqual(await h.playlists.get("validation"), { ...before, status });
  }
});

test("celebration no-op does not write and draft payloads cannot enable or override controlled flag", async () => {
  const h = await harness();
  const draft = { id: "draft", title: "Draft", songs: [{ provider: "beatsaver", mapId: "a" }] };
  for (const celebration of [true, false, "true", null]) {
    assert.equal((await h.call("POST", "/v1/admin/playlists", "t-admin", { ...draft, celebration })).status, 400);
    assert.equal(await h.playlists.get("draft"), null);
  }
  await h.playlists.createDraft(draft, "curator");
  assert.equal((await h.playlists.get("draft")).celebration, false);
  await h.playlists.setCelebration("draft", { enabled: true, reason: "Synthetic approval" }, "operator");
  const before = await h.playlists.get("draft");
  let writes = 0; const put = h.playlists.store.put;
  h.playlists.store.put = async (p) => { writes++; await put(p); };
  assert.deepEqual(await h.playlists.setCelebration("draft", { enabled: true, reason: "Still approved" }, "operator"), before);
  assert.equal(writes, 0);
  for (const celebration of [false, true, undefined]) {
    await assert.rejects(() => h.playlists.createDraft({ ...draft, celebration }, "curator"), { code: "invalid_request" });
    assert.deepEqual(await h.playlists.get("draft"), before);
  }
  await h.playlists.createDraft({ ...draft, title: "Replaced" }, "curator");
  assert.equal((await h.playlists.get("draft")).celebration, true);
  assert.deepEqual((await h.playlists.get("draft")).log.slice(0, -1), before.log);
  await assert.rejects(() => h.playlists.transition("draft", "submitted", { by: "curator" }), /passing check/);
});

test("actual check handler reads controlled flag, labels stored exceptions and restores normal rubric", async () => {
  const h = await harness({ checkReady: true });
  await h.call("POST", "/v1/admin/playlists", "t-admin", { id: "short", title: "Short celebration", songs: ["a", "b", "c", "d"].map((mapId) => ({ provider: "beatsaver", mapId })) });
  const check = () => h.call("POST", "/v1/admin/playlists/short/check", "t-admin");
  const regular = await check();
  assert.equal(regular.status, 200);
  assert.deepEqual(regular.body.results.filter((r) => !r.ok).map((r) => r.rule), ["length", "no repeated artist"]);
  await h.call("PUT", "/v1/admin/playlists/short/celebration", "t-admin", { enabled: true, reason: "Derrick approved synthetic exception" });
  const special = await check();
  assert.equal(special.status, 200);
  assert.equal(special.body.passed, true);
  assert.equal(special.body.results.filter((r) => r.detail?.includes("approved celebration exception")).length, 2);
  let stored = await h.playlists.get("short");
  assert.equal(stored.status, "draft", "passing exception never changes review status");
  assert.deepEqual(stored.checks.at(-1), { ...special.body, by: "test" });
  await h.call("PUT", "/v1/admin/playlists/short/celebration", "t-admin", { enabled: false, reason: "Normal rubric restored" });
  const normalAgain = await check();
  assert.equal(normalAgain.body.passed, false);
  assert.deepEqual(normalAgain.body.results, regular.body.results);
  stored = await h.playlists.get("short");
  assert.deepEqual(stored.checks[1], { ...special.body, by: "test" }, "old exception evidence stays readable");
  assert.equal((await h.call("POST", "/v1/admin/playlists/short/status", "t-admin", { to: "submitted" })).status, 400);
});

test("song metadata PATCH preserves reviewed playlists and audits only changed fields", async () => {
  const artist = "x".repeat(200);
  for (const status of ["approved", "derrick_pending", "scheduled"]) {
    const h = await harness();
    await h.make(status, "2026-12-20", ["b", "a"], status);
    const path = `/v1/admin/playlists/${status}/songs/beatsaver/A`;
    const before = await h.playlists.get(status);
    const day = await h.playlists.store.getDay(before.date);
    const audit = { at: new Date(DAY).toISOString(), by: "test", from: status, to: status, reason: "song metadata updated", songKey: "beatsaver:a" };
    const expected = structuredClone(before);
    for (const [body, changes] of [
      [{ title: " T ", artist: ` ${artist} ` }, { oldTitle: null, newTitle: "T", oldArtist: null, newArtist: artist }],
      [{ title: "New", artist }, { oldTitle: "T", newTitle: "New" }],
      [{ artist: " Band " }, { oldArtist: artist, newArtist: "Band" }],
      [{ title: "Final" }, { oldTitle: "New", newTitle: "Final" }],
    ]) {
      const response = await h.call("PATCH", path, "t-admin", body);
      assert.equal(response.status, 200);
      Object.assign(expected.songs[1], Object.fromEntries(Object.entries(body).map(([k, v]) => [k, v.trim()])));
      expected.log.push({ ...audit, ...changes });
      assert.deepEqual(response.body, expected);
      assert.deepEqual(await h.playlists.get(status), expected);
    }
    assert.equal(await h.playlists.store.getDay(before.date), day);
    h.playlists.store.put = async () => assert.fail("no-op wrote playlist");
    const same = await h.call("PATCH", path, "t-admin", { title: " Final ", artist: "Band" });
    assert.equal(same.status, 200);
    assert.deepEqual(same.body, expected);
  }
});

test("song metadata PATCH rejects unauthorized, invalid, missing and ambiguous edits", async () => {
  const h = await harness();
  await h.make("edit", "2026-12-20", ["a", "b", "B"]);
  await h.playlists.createDraft({ id: "draft", title: "Draft", songs: [{ provider: "beatsaver", mapId: "a" }] }, "curator");
  const path = "/v1/admin/playlists/edit/songs/beatsaver/";
  const valid = { title: "New" };
  h.playlists.store.put = async () => assert.fail("rejected edit wrote playlist");
  for (const [token, status] of [[undefined, 401], ["t-free", 403], ["t-paid", 403]]) {
    assert.equal((await h.call("PATCH", path + "a", token, valid)).status, status);
  }
  for (const body of [null, [], {}, { ...valid, mapId: "c" }, { ...valid, unknown: true }, { ...valid, artist: " " },
    { title: "\t" }, { title: 1 }, { artist: null }, { title: "x".repeat(201) }, { artist: "x".repeat(201) }]) {
    assert.equal((await h.call("PATCH", path + "a", "t-admin", body)).status, 400, JSON.stringify(body));
  }
  for (const [target, status] of [[path + "c", 404], [path + "b", 400], [path.replace("edit", "missing") + "a", 404], [path.replace("edit", "draft") + "a", 400]]) {
    assert.equal((await h.call("PATCH", target, "t-admin", valid)).status, status, String(target));
  }
});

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

test("date move is admin-only and preserves the full playlist, review and calendar", async () => {
  const h = await harness();
  await h.make("move", "2027-01-28", ["second", "first"]);
  await h.playlists.setThemeNotes("move", { text: "Keep this", tags: ["winter"], themeId: "winter-holidays" }, "curator");
  const before = await h.playlists.get("move");
  const body = { date: "2027-02-01", reason: "  approved date correction  " };
  for (const [token, status] of [[undefined, 401], ["t-free", 403], ["t-paid", 403]]) {
    assert.equal((await h.call("POST", "/v1/admin/playlists/move/move", token, body)).status, status);
    assert.deepEqual(await h.playlists.get("move"), before);
    assert.equal(await h.playlists.store.getDay(body.date), null);
  }
  // A destination already pointing to the same id is permitted.
  await h.playlists.store.setDay(body.date, "move");
  const response = await h.call("POST", "/v1/admin/playlists/move/move", "t-admin", body);
  assert.equal(response.status, 200);
  const entry = { at: new Date(DAY).toISOString(), by: "test", from: "scheduled", to: "scheduled", reason: "approved date correction", oldDate: before.date, newDate: body.date };
  assert.deepEqual(response.body, { ...before, date: body.date, log: [...before.log, entry] });
  assert.deepEqual(await h.playlists.get("move"), response.body);
  assert.equal(await h.playlists.store.getDay(before.date), null);
  assert.equal(await h.playlists.store.getDay(body.date), "move");
});

test("date move uses absolute target spacing: 83 days denied, 84 allowed both ways", async () => {
  for (const offset of [-84, -83, 83, 84]) {
    const h = await harness();
    const date = "2027-05-01";
    const other = new Date(Date.parse(`${date}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
    await h.make("move", "2027-12-01", ["AbC"]);
    await h.make("other", other, ["abc"]);
    const before = await h.playlists.get("move");
    let writes = 0;
    for (const key of ["put", "setDay"]) { const original = h.playlists.store[key]; h.playlists.store[key] = async (...args) => { writes++; return original(...args); }; }
    const response = await h.call("POST", "/v1/admin/playlists/move/move", "t-admin", { date, reason: "spacing" });
    assert.equal(response.status, Math.abs(offset) === 84 ? 200 : 400, String(offset));
    if (Math.abs(offset) === 83) {
      assert.equal(writes, 0);
      assert.deepEqual(await h.playlists.get("move"), before);
      assert.equal(await h.playlists.store.getDay(date), null);
      assert.equal(await h.playlists.store.getDay(before.date), "move");
    }
  }
});

test("date move excludes self, non-scheduled playlists and different providers", async () => {
  const h = await harness();
  await h.make("move", "2027-01-28", ["a"]);
  await h.make("approved", "2027-02-02", ["a"], "approved");
  await h.playlists.store.put({ id: "different-provider", title: "Different", status: "scheduled", date: "2027-02-02", songs: [{ provider: "upload", mapId: "a" }], log: [] });
  assert.equal((await h.call("POST", "/v1/admin/playlists/move/move", "t-admin", { date: "2027-02-01", reason: "self excluded" })).status, 200);
});

test("date move rejects malformed bodies, invalid Gregorian dates and past targets before any write", async () => {
  const h = await harness();
  await h.make("move", "2027-01-28", ["a"]);
  const before = await h.playlists.get("move");
  const valid = { date: "2027-02-01", reason: "date correction" };
  const invalid = [undefined, null, [], "date", {}, { date: valid.date }, { reason: "missing date" }];
  for (const date of [null, 42, "2027-2-01", "2027-02-29", "2100-02-29", "2028-02-30", "2027-04-31", "2027-00-01", "2027-13-01", "2027-01-00", "0000-01-01", "2026-12-09", "not-a-date"]) invalid.push({ ...valid, date });
  for (const reason of [null, 1, "", " \n\t "]) invalid.push({ ...valid, reason });
  for (const field of ["songs", "title", "status", "log", "checks", "evidence", "id", "unknown"]) invalid.push({ ...valid, [field]: "forbidden" });
  let writes = 0;
  for (const key of ["put", "setDay"]) h.playlists.store[key] = async () => { writes++; };
  for (const body of invalid) {
    const response = await h.call("POST", "/v1/admin/playlists/move/move", "t-admin", body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.deepEqual(await h.playlists.get("move"), before);
  }
  await assert.rejects(() => h.playlists.moveDate("move", { ...valid, songs: [] }, "test"), { code: "invalid_request" });
  assert.equal(writes, 0);
});

test("date move accepts leap day and today's destination using release-day semantics", async () => {
  for (const date of ["2028-02-29", "2026-12-10"]) {
    const h = await harness();
    await h.make("move", "2027-01-28", ["a"]);
    assert.equal((await h.call("POST", "/v1/admin/playlists/move/move", "t-admin", { date, reason: "valid date" })).status, 200);
  }
});

test("date move rejects occupied destinations, inconsistent source and released or wrong statuses without writes", async () => {
  for (const scenario of ["occupied", "wrong-source", "missing-source", "today", "past", "draft", "submitted", "changes_requested", "approved", "derrick_pending", "rejected", "removed"]) {
    const h = await harness();
    await h.make("move", "2027-01-28", ["a"]);
    const p = await h.playlists.get("move");
    if (scenario === "occupied") await h.playlists.store.setDay("2027-02-01", "other");
    else if (scenario.endsWith("source")) await h.playlists.store.setDay(p.date, scenario === "wrong-source" ? "other" : null);
    else if (["today", "past"].includes(scenario)) { await h.playlists.store.setDay(p.date, null); p.date = scenario === "today" ? "2026-12-10" : "2026-12-09"; await h.playlists.store.setDay(p.date, p.id); await h.playlists.store.put(p); }
    else { p.status = scenario; await h.playlists.store.put(p); }
    const before = await h.playlists.get("move");
    const calendarBefore = [await h.playlists.store.getDay(before.date), await h.playlists.store.getDay("2027-02-01")];
    let writes = 0;
    for (const key of ["put", "setDay"]) h.playlists.store[key] = async () => { writes++; };
    assert.equal((await h.call("POST", "/v1/admin/playlists/move/move", "t-admin", { date: "2027-02-01", reason: "no write" })).status, 400, scenario);
    assert.deepEqual(await h.playlists.get("move"), before);
    assert.deepEqual([await h.playlists.store.getDay(before.date), await h.playlists.store.getDay("2027-02-01")], calendarBefore);
    assert.equal(writes, 0, scenario);
  }
});

test("date move missing is 404; same valid date is a write-free no-op even with existing spacing conflicts", async () => {
  const h = await harness();
  const body = { date: "2027-01-28", reason: "no change" };
  assert.equal((await h.call("POST", "/v1/admin/playlists/missing/move", "t-admin", body)).status, 404);
  await h.make("move", body.date, ["a"]);
  await h.make("nearby", "2027-01-29", ["a"]);
  const before = await h.playlists.get("move");
  let writes = 0;
  for (const key of ["put", "setDay"]) h.playlists.store[key] = async () => { writes++; };
  const response = await h.call("POST", "/v1/admin/playlists/move/move", "t-admin", body);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, before);
  assert.equal(writes, 0);
  assert.equal((await h.call("POST", "/v1/admin/playlists/move/move", "t-admin", { ...body, reason: "" })).status, 400);
});

test("date move surfaces basic store write failures without continuing or reporting success", async () => {
  for (const failAt of [1, 2, 3]) {
    const h = await harness();
    await h.make("move", "2027-01-28", ["a"]);
    let writes = 0;
    for (const key of ["put", "setDay"]) { const original = h.playlists.store[key]; h.playlists.store[key] = async (...args) => { writes++; if (writes === failAt) throw new Error("store unavailable"); return original(...args); }; }
    const response = await h.call("POST", "/v1/admin/playlists/move/move", "t-admin", { date: "2027-02-01", reason: "failure check" });
    assert.equal(response.status, 500);
    assert.equal(writes, failAt);
    assert.equal(await h.playlists.store.getDay("2027-01-28"), "move", "failed operation never clears source");
  }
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

test("daily and archive are open to guests; released only after its date", async () => {
  const h = await harness();
  await h.make("old", "2026-12-09", ["o1"]); await h.make("today", "2026-12-10", ["t1"]); await h.make("future", "2026-12-20", ["f1"]);
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/playlists/daily")).body).id, "today");
  assert.equal((await h.call("GET", "/v1/playlists", "t-free")).status, 200);
  assert.equal((await h.call("GET", "/v1/playlists")).status, 200);
  assert.deepEqual(/** @type {any} */ ((await h.call("GET", "/v1/playlists", "t-paid")).body).playlists.map((p) => p.id), ["today", "old"]);
  assert.equal((await h.call("GET", "/v1/playlists/future", "t-paid")).status, 404, "future playlists are hidden");
  assert.equal(await h.playlists.bufferDays(), 1, "the 11th is a gap");
});

test("playlist and non-daily public songs are free and retain signed-in history", async () => {
  const h = await harness();
  await h.make("old", "2026-12-09", ["a1"]); await h.make("today", "2026-12-10", ["b1"]);
  for (const token of [undefined, "t-free", "t-paid"]) {
    for (const mapId of ["a1", "b1", "c1"]) assert.equal((await h.call("POST", "/v1/picks", token, { provider: "beatsaver", mapId })).body.counted, false);
    assert.equal(await h.playlists.isServed("beatsaver:a1", null, "any", token ? "free" : undefined), true);
  }
  assert.equal((await h.call("GET", "/v1/maps/beatsaver/a1/package")).status, 200);
  assert.deepEqual((await h.call("GET", "/v1/library", "t-paid")).body.songs.map(row => row.song), ["beatsaver:a1", "beatsaver:b1", "beatsaver:c1"]);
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
