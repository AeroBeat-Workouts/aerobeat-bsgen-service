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
const info = { "beatsaver:a": { artist: "A", bpm: 100, seconds: 330, available: true }, "beatsaver:b": { artist: "B", bpm: 128, seconds: 330, available: true },
  "beatsaver:c": { artist: "C", bpm: 140, seconds: 330, available: true }, "beatsaver:d": { artist: "D", bpm: 120, seconds: 330, available: true },
  "beatsaver:x": { artist: "A", title: "Explicit shit", bpm: 90, seconds: 60, available: false } };
const run = (ids, recent = []) => checkPlaylist({ playlist: { songs: ids.map(song) }, settings: S, recentSongs: new Set(recent),
  lookupChart: async (s) => ({ hit: s.mapId !== "x", difficulties: ["Easy", "Normal", "Hard", "Expert", "ExpertPlus"] }), songInfo: async (k) => /** @type {any} */ (info)[k] ?? null });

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
