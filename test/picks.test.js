// @ts-check
// Public ordinary Flow never consumes account picks; private delivery stays gated.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSettingsStore, createLocalPickStore } from "../src/local/settings-picks.js";
import { createApi } from "../src/api/handler.js";

async function harness() {
  const root = await mkdtemp(join(tmpdir(), "picks-"));
  const settings = createLocalSettingsStore({ root }), picks = createLocalPickStore({ root });
  const record = { chartKey: "k", packageSha256: "s", stars: [2] }, submissions = [];
  const pipeline = /** @type {any} */ ({
    async submit(ref, recipe, options) { submissions.push({ ref, recipe, options }); return { state: "done", record }; },
    async lookup() { return { hit: true, record }; },
    async fetchPackage() { return new Uint8Array([1]); },
  });
  const who = { "t-paid": { subject: "p", tier: "paid", verified: true }, "t-free": { subject: "f", tier: "free", verified: true }, "t-admin": { subject: "a", tier: "admin", verified: true } };
  const api = createApi({ pipeline, settings, picks, resolveIdentity: async (t) => who[t ?? ""] ?? null });
  const pick = (tok, mapId, recipe) => api.handle({ method: "POST", path: "/v1/picks", headers: tok ? { authorization: `Bearer ${tok}` } : {}, body: { provider: "beatsaver", mapId, recipe } });
  const pkg = (tok, provider, mapId) => api.handle({ method: "GET", path: `/v1/maps/${provider}/${mapId}/package`, headers: tok ? { authorization: `Bearer ${tok}` } : {} });
  return { api, settings, picks, pick, pkg, submissions };
}

suite("picks");
test("public Flow ignores obsolete song caps and preserves authenticated personal picks", async () => {
  const h = await harness();
  await h.settings.set({ "tiers.paid.dailyNewSongs": 1, "tiers.free.dailyNewSongs": 0 });
  for (const token of [undefined, "t-free", "t-paid", "t-admin"]) {
    for (const id of ["a1", "a2", "a3"]) {
      const result = await h.pick(token, id);
      assert.equal(result.status, 200);
      assert.equal(result.body.counted, false);
    }
  }
  for (const id of ["p", "f", "a"]) assert.deepEqual((await h.picks.list(id)).map(row => row.song), ["beatsaver:a1", "beatsaver:a2", "beatsaver:a3"]);
  assert.ok(h.submissions.every(s => s.options.priority === 1));
});
test("explicit Boxing, Mixed and modifiers require Premium; defaults do not", async () => {
  const h = await harness();
  const legacySelection = { version: "1.0.0", variants: ["mixed"],
    policy: { cueLeadMs: 500, recoveryMs: 500, maximumShiftMs: 2000, minimumSpacingMs: 8000, beatStep: 0.25 },
    lateJudgementMs: 1000, activityIntervalsMs: [] };
  const selection = { profile: "selected-v1", mode: "flow", lane: "off", knees: false };
  for (const recipe of [{ modes: ["boxing"] }, { modes: ["future"] },
    { musicalAnalysisVersion: "1.0.0", musicalVariants: legacySelection },
    ...[{ mode: "boxing" }, { mode: "mixed" }, { lane: "90" }, { knees: true }, { mode: "mixed", knees: true }].map(delta => ({ musicalVariants: { ...selection, ...delta } }))]) {
    for (const token of [undefined, "t-free"]) assert.equal((await h.pick(token, "abc", recipe)).status, 403);
    for (const token of ["t-paid", "t-admin"]) {
      assert.equal((await h.pick(token, "abc", recipe)).status, 200);
      assert.deepEqual(h.submissions.at(-1).recipe, recipe, "never coerce premium into Flow");
    }
  }
  for (const recipe of [undefined, {}, { modes: ["flow"] }, { modes: ["boxing", "flow"] }, { musicalVariants: null }, { musicalVariants: selection }]) {
    for (const token of [undefined, "t-free"]) assert.equal((await h.pick(token, "abc", recipe)).status, 200);
  }
  for (const token of [undefined, "t-free", "t-paid"]) {
    assert.equal((await h.pick(token, "abc", { musicalVariants: { ...selection, knees: "false" } })).status, 400);
    assert.equal((await h.pick(token, "abc", { musicalVariants: { ...selection, policy: legacySelection.policy } })).status, 400);
  }
});
test("public packages do not need a pick; private uploads still do", async () => {
  const h = await harness();
  assert.equal((await h.pkg(undefined, "beatsaver", "abc")).status, 200);
  assert.equal((await h.pkg("t-free", "upload", "private")).status, 403);
  assert.equal((await h.pkg(undefined, "upload", "private")).status, 403);
});
test("admin settings authorization remains unchanged", async () => {
  const h = await harness();
  const put = body => h.api.handle({ method: "PUT", path: "/v1/admin/settings", headers: { authorization: "Bearer t-admin" }, body });
  assert.equal((await put({ changes: { "daily.size": 6 } })).status, 400);
  assert.equal((await put({ changes: { "daily.size": 6 }, reason: "test" })).body["daily.size"], 6);
  assert.equal((await h.api.handle({ method: "GET", path: "/v1/admin/settings", headers: { authorization: "Bearer t-paid" } })).status, 403);
});
test("public YouTube URL and bare reference both use normal intake without identity usage", async () => {
  const h = await harness();
  for (const mapId of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"]) assert.equal((await h.api.handle({ method: "POST", path: "/v1/picks", body: { provider: "youtube", mapId } })).status, 200);
});
