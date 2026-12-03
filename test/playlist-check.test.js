// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { checkPlaylist } from "../src/domain/playlist-check.js";

suite("playlist checks");

test("starts all songs independently and emits complete rows in playlist order", async () => {
  const started = [], pending = new Map();
  const checking = checkPlaylist({ playlist: { songs: ["a", "b", "c", "d"].map((mapId) => ({ provider: "beatsaver", mapId })) },
    settings: {}, recentSongs: new Set(["beatsaver:c"]),
    lookupChart: (s) => { started.push(s.mapId); return new Promise((resolve, reject) => pending.set(s.mapId, { resolve, reject })); },
    songInfo: async (key) => ({ available: true, artist: key, bpm: 100, seconds: 330 }),
  });
  assert.deepEqual(started, ["a", "b", "c", "d"], "all lookups start before any completes");
  pending.get("d").resolve({ hit: true, difficulties: ["1", "2", "3", "4", "5"] });
  pending.get("c").reject(new Error("upstream timed out"));
  pending.get("b").resolve({ hit: true, difficulties: ["1", "2", "3", "4", "5"] });
  pending.get("a").resolve({ hit: false });
  const report = await checking;
  assert.equal(report.passed, false);
  assert.deepEqual(report.results.filter((r) => r.rule.endsWith(": chart ready")).map((r) => r.rule),
    ["a", "b", "c", "d"].map((id) => `beatsaver:${id}: chart ready`));
  assert.equal(report.results.find((r) => r.rule === "beatsaver:c: chart ready").detail, "chart lookup failed; retry check");
  assert.equal(report.results.find((r) => r.rule === "beatsaver:a: chart ready").detail, "not generated");
  assert.equal(report.results.find((r) => r.rule === "beatsaver:c: not used in the last 12 weeks").ok, false);
  assert.equal(report.results.filter((r) => r.rule.endsWith(": audio available")).length, 4);
});
const S = { "daily.size": 4, "daily.minSongs": 3, "daily.minMinutes": 15, "daily.maxMinutes": 25 };
const song = (id) => ({ provider: "beatsaver", mapId: id });
const info = { "beatsaver:a": { artist: "A", bpm: 100, seconds: 330, available: true, nps: 3, npsDifficulty: "Expert" }, "beatsaver:b": { artist: "B", bpm: 128, seconds: 330, available: true, nps: 4, npsDifficulty: "Expert" },
  "beatsaver:c": { artist: "C", bpm: 140, seconds: 330, available: true, nps: 5, npsDifficulty: "Expert" }, "beatsaver:d": { artist: "D", bpm: 120, seconds: 330, available: true, nps: 3.5, npsDifficulty: "Hard" },
  "beatsaver:x": { artist: "A", title: "Explicit shit", bpm: 90, seconds: 60, available: false, nps: 2, npsDifficulty: "Expert" } };
const run = (ids, recent = []) => checkPlaylist({ playlist: { songs: ids.map(song) }, settings: S, recentSongs: new Set(recent),
  lookupChart: async (s) => ({ hit: s.mapId !== "x", difficulties: ["Easy", "Normal", "Hard", "Expert", "ExpertPlus"] }), songInfo: async (k) => /** @type {any} */ (info)[k] ?? null });

const specialCheck = (celebration, { ids = ["a", "b", "c", "d"], overrides = {}, chart = {}, recent = [] } = {}) => checkPlaylist({
  playlist: { celebration, songs: ids.map(song) }, settings: S, recentSongs: new Set(recent),
  lookupChart: async () => ({ hit: true, difficulties: ["Easy", "Normal", "Hard", "Expert", "ExpertPlus"],
    bundle: { audioManifest: { sourceDurationSeconds: 120 }, packages: [{ difficulty: "Easy", package: { charts: [{ mode: "boxing", beats: [{ start: 1 }] }] } }] }, ...chart }),
  songInfo: async (k) => ({ ...info[k], artist: "Same composer", seconds: 120, ...overrides[k] }),
});
const failedRules = (r) => r.results.filter((x) => !x.ok).map((x) => x.rule);

test("celebration relaxes exactly minimum duration and repeated artist with explicit exception labels", async () => {
  const regular = await specialCheck(false), special = await specialCheck(true);
  assert.deepEqual(failedRules(regular), ["length", "no repeated artist"]);
  assert.equal(special.passed, true);
  for (const rule of ["length", "no repeated artist"]) {
    assert.match(special.results.find((r) => r.rule === rule).detail, /approved celebration exception/);
  }
  assert.deepEqual(special.results.filter((r) => !["length", "no repeated artist"].includes(r.rule)), regular.results.filter((r) => !["length", "no repeated artist"].includes(r.rule)));
  for (const value of [undefined, "true", 1]) assert.deepEqual(failedRules(await specialCheck(value)), failedRules(regular), "only boolean true grants exception");
});

test("celebration retains maximum duration, count, chart, sanity, audio, explicit, reuse and BPM gates", async () => {
  const cases = [
    [{ overrides: { "beatsaver:a": { seconds: 1600 } } }, "length"],
    [{ ids: ["a", "b"] }, "song count"],
    [{ ids: ["a", "b", "c", "d", "a"] }, "song count"],
    [{ chart: { hit: false } }, "beatsaver:a: chart ready"],
    [{ chart: { difficulties: ["Easy"] } }, "beatsaver:a: chart ready"],
    [{ chart: { bundle: { packages: [{ difficulty: "Easy", package: { charts: [{ beats: [] }] } }] } } }, "beatsaver:a: notes within audio, no empty difficulty"],
    [{ overrides: { "beatsaver:a": { available: false } } }, "beatsaver:a: audio available"],
    [{ overrides: { "beatsaver:a": { nsfw: true } } }, "beatsaver:a: not explicit"],
    [{ overrides: { "beatsaver:a": { title: "Explicit shit" } } }, "beatsaver:a: not explicit"],
    [{ recent: ["beatsaver:a"] }, "beatsaver:a: not used in the last 12 weeks"],
    [{ overrides: { "beatsaver:a": { bpm: 0 } } }, "BPM known"],
    [{ overrides: Object.fromEntries(["a", "b", "c", "d"].map((id) => [`beatsaver:${id}`, { bpm: 100 }])) }, "BPM spread"],
    [{ ids: ["c", "a", "b", "d"] }, "warm-up first"],
    [{ ids: ["a", "b", "d", "c"] }, "hardest not last"],
  ];
  for (const [options, rule] of cases) {
    const normal = await specialCheck(false, options), special = await specialCheck(true, options);
    assert.equal(special.passed, false, rule);
    assert.ok(failedRules(special).includes(rule), rule);
    assert.deepEqual(special.results.filter((r) => !["length", "no repeated artist"].includes(r.rule)), normal.results.filter((r) => !["length", "no repeated artist"].includes(r.rule)), rule);
  }
});

test("canonical NPS curve uses absolute upward steps and inclusive boundaries", async () => {
  const curve = async (values, celebration = true) => specialCheck(celebration, {
    ids: values.map((_, i) => ["a", "b", "c", "d"][i]),
    overrides: Object.fromEntries(values.map((nps, i) => [`beatsaver:${["a", "b", "c", "d"][i]}`, { nps }])),
  });
  assert.equal((await curve([3, 4.6, 2])).passed, true, "absolute upstep 1.6 passes");
  assert.equal((await curve([1, 2.6, 0.8])).passed, true, "ratio above 1.6 is irrelevant");
  const over = await curve([3, 4.601, 2]);
  assert.ok(failedRules(over).some((r) => r.endsWith(": NPS upstep")), "1.601 fails, although ratio is below 1.6");
  assert.equal((await curve([4.4, 6, 2])).passed, true, "6.0 inclusive; large cooldown passes");
  assert.ok(failedRules(await curve([4.5, 6.001, 2])).includes("beatsaver:b: NPS maximum"));
  assert.equal((await curve([4, 5, 3])).passed, true, "second-lowest opener passes");
  assert.ok(failedRules(await curve([5, 4, 3])).includes("warm-up first"));
  assert.ok(failedRules(await curve([3, 4, 5])).includes("hardest not last"));
  assert.ok(failedRules(await curve([3, 5, 5])).includes("hardest not last"), "tied maximum last also fails");
  for (const nps of [undefined, null, NaN, Infinity, -1, "4"]) {
    const report = await specialCheck(true, { overrides: { "beatsaver:a": { nps } } });
    assert.ok(failedRules(report).includes("beatsaver:a: NPS known"), String(nps));
    assert.match(report.results.find((r) => r.rule === "beatsaver:a: NPS known").detail, /source metric unavailable/);
  }
  assert.ok(failedRules(await specialCheck(true, { overrides: { "beatsaver:a": { npsDifficulty: "ExpertPlus" } } })).includes("beatsaver:a: NPS known"));
  const invalid = { overrides: { "beatsaver:b": { nps: 6.001 } } };
  for (const celebration of [false, true]) assert.ok(failedRules(await specialCheck(celebration, invalid)).includes("beatsaver:b: NPS maximum"));
});

test("observed Alien Signal NPS passes despite descending BPM", async () => {
  const r = await specialCheck(true, { ids: ["a", "b", "c"], overrides: {
    "beatsaver:a": { bpm: 170, nps: 4.057 }, "beatsaver:b": { bpm: 169, nps: 4.087 }, "beatsaver:c": { bpm: 132, nps: 0.893 },
  } });
  assert.equal(r.passed, true, JSON.stringify(r.results));
});

test("a good 4-song, 22-minute playlist passes", async () => {
  const r = await run(["a", "b", "c", "d"]);
  assert.equal(r.passed, true, JSON.stringify(r.results.filter((x) => !x.ok)));
});
test("bad songs, length, order and repeats are each caught", async () => {
  const fails = (r) => r.results.filter((x) => !x.ok).map((x) => x.rule);
  const r = await run(["a", "b", "x"], ["beatsaver:b"]);
  const f = fails(r);
  for (const want of ["beatsaver:x: chart ready", "beatsaver:x: audio available", "beatsaver:x: not explicit", "beatsaver:b: not used in the last 12 weeks", "length", "no repeated artist"]) assert.ok(f.includes(want), want);
  assert.ok(fails(await run(["c", "a", "b"])).includes("warm-up first"));
  assert.ok(fails(await run(["a", "b", "c"])).includes("hardest not last"));
});
