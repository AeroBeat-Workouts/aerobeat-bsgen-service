import assert from "node:assert/strict";
import { composeForYouWorkout, FOR_YOU_ALGORITHM } from "../src/domain/for-you-workout.js";

// Register with the repo runner on discovery; keep the requested direct command
// focused on this pure module rather than importing a runner that starts all tests.
const { suite, test } = process.argv[1]?.endsWith("/for-you-workout.test.js")
  ? { suite() {}, test(name, fn) { fn(); console.log(`ok - ${name}`); } }
  : await import("../scripts/run-tests.js");
suite("For You workout composer");

const asOf = "2026-12-03T20:00:00Z";
const song = (mapId, nps = 3, seconds = 300, extra = {}) => ({
  provider: "beatsaver", mapId, title: `Song ${mapId}`, artist: `Artist ${mapId}`,
  eligible: true, visibility: "public", seconds,
  charts: [{ characteristic: "Standard", difficulty: "Expert", nps }], ...extra,
});
const catalog = () => [song("a", 3), song("b", 4), song("c", 5), song("d", 3.5)];
const run = (candidates, options = {}) => composeForYouWorkout({ candidates, asOf, ...options });
const ids = (r) => r.workout?.songs.map((s) => s.mapId);
const valid = (r) => {
  assert.equal(r.state, "ready");
  const { songs, totalSeconds } = r.workout;
  assert.ok(songs.length >= 3 && songs.length <= 4);
  assert.ok(totalSeconds >= 900 && totalSeconds <= 1500);
  assert.equal(totalSeconds, songs.reduce((sum, s) => sum + s.seconds, 0));
  const ns = songs.map((s) => s.nps);
  assert.ok(ns.every((n) => n >= 0 && n <= 6));
  assert.ok(ns.filter((n) => n < ns[0]).length <= 1);
  assert.ok(ns.at(-1) < Math.max(...ns));
  for (let i = 1; i < ns.length; i++) assert.ok(ns[i] - ns[i - 1] <= 1.6 + 1e-12);
  assert.equal(new Set(songs.map((s) => `${s.provider}:${s.mapId}`)).size, songs.length);
  assert.equal(r.workout.algorithmVersion, FOR_YOU_ALGORITHM);
};
const insufficient = (r) => assert.deepEqual(r, { state: "insufficient_catalog", basis: "popular-fallback", workout: null });
const play = (id, extra = {}) => ({ kind: "song_play", completed: true, song: `beatsaver:${id}`, at: "2026-12-02T20:00:00Z", ...extra });

test("deterministic ties, canonical identities, explicit result shape and no mutation", () => {
  const input = catalog().map((s) => ({ ...s, mapId: s.mapId.toUpperCase(), privatePayload: "do not expose" }));
  const before = structuredClone(input);
  const first = run(input);
  valid(first);
  assert.equal(first.basis, "popular-fallback");
  assert.deepEqual(first, run([...input].reverse()));
  assert.deepEqual(first, run(input));
  assert.deepEqual(input, before);
  assert.ok(first.workout.songs.every((s) => !Object.hasOwn(s, "privatePayload")));
  assert.equal(first.workout.title, "For You");
  assert.deepEqual(ids(first), ["a", "b", "c", "d"]);
});

test("reserve one viable new artist matching a top tag, otherwise keep normal ranking", () => {
  const familiar = catalog().map(c => ({ ...c, artist: "Björk", tags: ["Pop"] }));
  familiar[0].tags.push("Rock");
  const options = { events: [play("a"), play("b")] };
  const baseline = run(familiar, options);
  const discovery = song("e", 4, 300, { tags: ["POP"] });
  const alternatives = [song("f", 4, 300, { tags: ["rock"] }),
    song("g", 4, 300, { tags: ["rock", "pop"], artist: "BJORK" })];
  const pool = [...familiar, ...alternatives, discovery];
  const result = run(pool, options);
  valid(result);
  assert.ok(ids(result).includes("e"));
  assert.deepEqual(result, run(pool.reverse(), options));
  assert.deepEqual(run([...familiar, ...alternatives, { ...discovery, seconds: 1000 }], options), baseline);
});

test("realistic short songs require four tracks and fail honestly when too short", () => {
  const short = [song("a", 3, 215), song("b", 4, 235), song("c", 5, 240), song("d", 3, 225)];
  const r = run(short); valid(r);
  assert.equal(r.workout.songs.length, 4);
  assert.equal(r.workout.totalSeconds, 915);
  insufficient(run(short.slice(0, 3)));
  insufficient(run(short.map((s) => ({ ...s, seconds: 210 }))));
});

test("duration bounds are inclusive, never filled by repeats or more than four songs", () => {
  for (const seconds of [300, 500]) valid(run([song("a", 3, seconds), song("b", 4, seconds), song("c", 2, seconds)]));
  insufficient(run([song("a", 3, 501), song("b", 4, 501), song("c", 2, 501)]));
  insufficient(run(Array.from({ length: 40 }, (_, i) => song(`x${i}`, i % 2 + 3, 179))));
  insufficient(run([song("a", 3, 600), song("b", 4, 600)]));
});

test("search reorders songs for a valid curve instead of retaining popularity order", () => {
  const c = [song("a", 5), song("b", 3), song("c", 4)];
  const r = run(c, { popular: [{ kind: "song", id: "beatsaver:a", athletes: 100 }] });
  valid(r);
  assert.notEqual(ids(r)[0], "a");
  assert.notEqual(ids(r).at(-1), "a");
});

test("curve rejects tied peaks, missing ramp and monotone-only feasible durations", () => {
  insufficient(run([song("a", 3), song("b", 3), song("c", 3)]));
  insufficient(run([song("a", 1), song("b", 4), song("c", 6)]));
  // Three distinct levels may be ordered down, but a highest opener is not a warm-up.
  insufficient(run([song("a", 0), song("b", 3), song("c", 6)]));
  valid(run([song("a", 4.4), song("b", 6), song("c", 2)]));
  insufficient(run([song("a", 4.399), song("b", 6), song("c", 2)]));
  valid(run([song("a", 3), song("b", 4.6), song("c", 2)]));
});

test("Standard Expert wins; Hard fallback only when Expert is absent", () => {
  const fallback = song("a", 3, 300, { charts: [
    { characteristic: "OneSaber", difficulty: "Expert", nps: 90 },
    { characteristic: "Standard", difficulty: "ExpertPlus", nps: 90 },
    { characteristic: "Standard", difficulty: "Hard", nps: 3 },
  ] });
  const plus = { ...fallback, charts: [{ characteristic: "Standard", difficulty: "ExpertPlus", nps: 3 }] };
  const p = run([plus, song("b", 4), song("c", 2)]); valid(p);
  assert.equal(p.workout.songs.find((s) => s.mapId === "a").npsDifficulty, "ExpertPlus");
  insufficient(run([{ ...plus, charts: [...plus.charts, { characteristic: "Standard", difficulty: "Hard", nps: null }] }, song("b", 4), song("c", 2)]));
  const r = run([fallback, song("b", 4), song("c", 2)]); valid(r);
  assert.equal(r.workout.songs.find((s) => s.mapId === "a").npsDifficulty, "Hard");
  for (const nps of [null, undefined, NaN, Infinity, -1, "3", 6.001]) {
    insufficient(run([{ ...fallback, charts: [...fallback.charts, { characteristic: "Standard", difficulty: "Expert", nps }] }, song("b", 4), song("c", 2)]));
  }
  const expert = { ...fallback, charts: [...fallback.charts, { characteristic: "Standard", difficulty: "Expert", nps: 3.3 }] };
  const e = run([expert, song("b", 4), song("c", 2)]); valid(e);
  assert.equal(e.workout.songs.find((s) => s.mapId === "a").nps, 3.3);
});

test("malformed metadata, unsupported/private sources and unasserted eligibility are excluded", () => {
  const bad = [null, {}, [], ...[
    { eligible: false }, { eligible: "true" }, { eligible: undefined }, { visibility: "private" },
    { visibility: undefined }, { private: true }, { upload: true }, { removed: true },
    { provider: "upload" }, { provider: "youtube" }, { provider: "aerobeat" }, { provider: "curated" },
    { mapId: "" }, { mapId: "upload:abc" }, { title: " " }, { artist: null },
    { seconds: "300" }, { seconds: null }, { seconds: NaN }, { seconds: Infinity }, { seconds: -10 }, { seconds: 0 },
    { charts: null }, { charts: [{ characteristic: "Standard", difficulty: "ExpertPlus", nps: 6.001 }] },
    { charts: [{ characteristic: "Lawless", difficulty: "Expert", nps: 3 }] },
    { charts: [{ characteristic: "Standard", difficulty: "Expert", nps: 3 }, { characteristic: "Standard", difficulty: "Expert", nps: 4 }] },
  ].map((overrides) => song("a", 3, 300, overrides))];
  for (const b of bad) insufficient(run([b, song("b", 4), song("c", 2)]));
  insufficient(run(undefined));
  assert.throws(() => run(catalog(), { asOf: undefined }), /asOf/);
  assert.throws(() => run(catalog(), { asOf: "not a date" }), /asOf/);
  assert.throws(() => run(catalog(), { asOf: "2026-12-03T20:00:00" }), /asOf/);
  assert.deepEqual(run(catalog()), run(catalog(), { asOf: "2026-12-03T15:00:00-05:00" }));
});

test("identity and normalized title versions cannot supply duplicate tracks", () => {
  const base = song("A", 3, 300, { title: "Café!", artist: "The Artist" });
  insufficient(run([base, { ...base, mapId: "a" }, song("b", 4)]));
  for (const title of ["Cafe (Radio Edit)", "CAFE [2026 Remaster]", "Cafe - Extended Mix", "Cafe Radio Edit", "Cafe 2026 Remastered"]) {
    insufficient(run([base, song("alt", 3, 300, { title, artist: "the artist!" }), song("b", 4)]));
  }
  valid(run([base, { ...base }, song("b", 4), song("c", 2)]));
  // Conflicting copies of one provider identity are omitted independent of input order.
  const conflict = [base, { ...base, seconds: 301 }, song("b", 4), song("c", 2)];
  insufficient(run(conflict));
  assert.deepEqual(run(conflict), run(conflict.reverse()));
});

test("cold start uses actual AeroBeat song popularity then BeatSaver downloads", () => {
  const c = Array.from({ length: 6 }, (_, i) => song(String(i), i % 2 + 3, 300, { beatSaverDownloads: i }));
  let r = run(c); valid(r);
  assert.ok(ids(r).includes("5"));
  assert.ok(!ids(r).includes("0"));
  r = run(c, { popular: [{ kind: "song", id: "BEATSAVER:0", athletes: 100 }, { kind: "playlist", id: "beatsaver:1", athletes: 1000 }] });
  valid(r);
  assert.ok(ids(r).includes("0"));
  assert.ok(!ids(r).includes("1"));
  assert.equal(r.basis, "popular-fallback");
  // Missing, negative and malformed metrics do not become fabricated boosts.
  assert.deepEqual(run(c), run(c, { popular: [{ kind: "song", id: "beatsaver:0", athletes: "999" }, { kind: "song", id: "beatsaver:1", athletes: -1 }] }));
});

test("BeatSaver plays precede downloads, retain real zeros, and ignore malformed stats", () => {
  const c = Array.from({ length: 6 }, (_, i) => song(String(i), i % 2 + 3, 300,
    { beatSaverPlays: 6 - i, beatSaverDownloads: i * 1000 }));
  const r = run(c); valid(r);
  assert.ok(ids(r).includes("0"));
  assert.ok(!ids(r).includes("5"));
  const community = run(c, { popular: [{ kind: "song", id: "beatsaver:5", athletes: 1 }] });
  valid(community);
  assert.ok(ids(community).includes("5"), "AeroBeat population still ranks first");
  const zeroPlays = c.map((s, i) => ({ ...s, beatSaverPlays: i === 0 ? 0 : 1, beatSaverDownloads: i === 0 ? 1e6 : 0 }));
  const zeroResult = run(zeroPlays); valid(zeroResult);
  assert.ok(!ids(zeroResult).includes("0"), "zero plays cannot be replaced by downloads");
  const zeros = c.map((s) => ({ ...s, beatSaverPlays: 0, beatSaverDownloads: 0 }));
  valid(run(zeros));
  assert.deepEqual(run(zeros), run([...zeros].reverse()));
  for (const value of [undefined, null, "99999", -1, Infinity, NaN]) {
    assert.deepEqual(run(zeros), run(zeros.map((s) => ({ ...s, beatSaverPlays: value, beatSaverDownloads: value }))));
  }
});

test("completed plays evolve normalized taste; library signals work without performance data", () => {
  const c = Array.from({ length: 6 }, (_, i) => song(String(i), i % 2 + 3, 300,
    { artist: i < 3 ? "Jazz Person" : "Rock Person", tags: i < 3 ? ["Jazz", "JAZZ"] : ["rock"] }));
  const jazz = run(c, { events: [play("0")] });
  const rock = run(c, { events: [play("3")] });
  valid(jazz); valid(rock);
  assert.equal(jazz.basis, "taste");
  assert.ok(ids(jazz).filter((id) => Number(id) < 3).length > ids(rock).filter((id) => Number(id) < 3).length);
  assert.deepEqual(jazz, run(c, { events: [play("0", { score: { points: 0 }, sections: [{ s: 0 }], calories: 999999 })] }));
  assert.equal(run(c, { library: [{ song: "beatsaver:3" }] }).basis, "taste");
  assert.deepEqual(run(c, { library: [{ song: "beatsaver:3" }] }), run(c, { library: [{ song: "beatsaver:3" }, { song: "BEATSAVER:3" }] }));
  const ignored = [play("0", { completed: false }), play("0", { kind: "playlist_play" }), play("0", { at: "2026-10-01" }),
    play("0", { at: "2027-01-01" }), play("0", { at: "bad" }), play("missing"), play("upload:secret")];
  assert.deepEqual(run(c), run(c, { events: ignored, library: [{ song: "upload:secret" }] }));
});

test("recent avoidance is soft and retry IDs do not amplify taste", () => {
  const c = catalog();
  // All songs may have been played: recency must never make the catalog unusable.
  valid(run(c, { events: c.map((s) => play(s.mapId)) }));
  const event = play("a", { id: "retry-stable" });
  assert.deepEqual(run(c, { events: [event] }), run(c, { events: [event, { ...event }] }));
  const sameArtist = Array.from({ length: 5 }, (_, i) => song(String(i), i % 2 + 3, 300, { artist: "Same" }));
  const r = run(sameArtist, { events: [play("0")] }); valid(r);
  assert.ok(!ids(r).includes("0"), "equally liked unplayed tracks win");
});

test("bounded top-24 search remains deterministic on a large input catalog", () => {
  const c = Array.from({ length: 200 }, (_, i) => song(`s${String(i).padStart(3, "0")}`, i % 2 + 3, 230, { beatSaverDownloads: i }));
  const r = run(c); valid(r);
  assert.deepEqual(r, run(c.reverse()));
  assert.ok(ids(r).every((id) => Number(id.slice(1)) >= 176));
});
