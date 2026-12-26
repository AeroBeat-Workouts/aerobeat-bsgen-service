import test from "node:test";
import assert from "node:assert/strict";
import { stationRows, stationTotals } from "../src/domain/radio-stats.js";

const now = Date.parse("2026-03-09T12:00:00Z");
const zone = "America/New_York";
const full = { at: "2026-03-09T04:00:00Z", points: 10, durationSec: 100, completed: true };
const partial = { ...full, completed: false, accuracy: 100, feverSec: 100 };

test("empty and partial-only history have no grade, accuracy or Fever result", () => {
  const empty = { points: 0, weeklyPoints: 0, accuracy: null, grade: null, feverKept: null };
  assert.deepEqual(stationTotals([], now, zone), empty);
  assert.deepEqual(stationTotals([partial], now, zone), { ...empty, points: 10, weeklyPoints: 10 });
  assert.deepEqual(stationTotals([full], now, zone), { ...empty, points: 10, weeklyPoints: 10, feverKept: false });
});

test("mean uses full songs equally; Fever uses their duration and includes exactly half", () => {
  const short = { ...full, accuracy: 100, feverSec: 100 };
  const long = { ...full, at: "2026-02-01T00:00:00Z", durationSec: 300, accuracy: 94, feverSec: 100 };
  assert.deepEqual(stationTotals([partial, short, long], now, zone), {
    points: 30, weeklyPoints: 20, accuracy: 97, grade: "S", feverKept: true,
  });
  const below = stationTotals([partial, short, { ...long, feverSec: 99 }], now, zone);
  assert.equal(below.feverKept, false);
  assert.equal(below.grade, "A+");
});

test("grade uses exact valid percentages and the workout thresholds", () => {
  const grades = [0, 59.99, 60, 70, 80, 90, 95, 96.99, 97, 100].map(accuracy =>
    stationTotals([{ ...full, accuracy, feverSec: 50 }], now, zone).grade);
  assert.deepEqual(grades, ["E", "E", "D", "C", "B", "A", "A+", "A+", "S", "S"]);
  const plays = [0, 100, undefined, -1, 101, NaN].map(accuracy => ({ ...full, accuracy }));
  assert.equal(stationTotals(plays, now, zone).accuracy, 50);
});

test("Monday starts at local midnight even when Sunday changes the UTC offset", () => {
  for (const [boundary, sunday] of [
    ["2026-03-02T05:00:00Z", "2026-03-09T03:59:59Z"],
    ["2026-10-26T04:00:00Z", "2026-11-02T04:59:59Z"],
  ]) {
    const before = new Date(Date.parse(boundary) - 1).toISOString();
    const plays = [before, boundary, sunday].map(at => ({ ...partial, at }));
    assert.equal(stationTotals(plays, Date.parse(sunday), zone).weeklyPoints, 20);
    assert.equal(stationTotals(plays, Date.parse(sunday) + 1000, zone).weeklyPoints, 0);
  }
});

test("boards rank independently, share ranks, and expose only the row fields", () => {
  const entries = [
    { athleteId: "c", name: "C", points: 20, weeklyPoints: 20 },
    { athleteId: "b", name: "B", points: 30, weeklyPoints: 0 },
    { athleteId: "a", name: "A", points: 30, weeklyPoints: 10 },
  ];
  assert.deepEqual(stationRows(entries, "b"), {
    weekly: [
      { rank: 1, name: "C", points: 20, isSelf: false },
      { rank: 2, name: "A", points: 10, isSelf: false },
    ],
    allTime: [
      { rank: 1, name: "A", points: 30, isSelf: false },
      { rank: 1, name: "B", points: 30, isSelf: true },
      { rank: 3, name: "C", points: 20, isSelf: false },
    ],
  });
  assert.deepEqual(stationRows([], "b"), { weekly: [], allTime: [] });
});

test("top ten plus self uses row position even when a tie crosses the cutoff", () => {
  const entries = Array.from({ length: 12 }, (_, i) => ({
    athleteId: `id${10 + i}`, name: `Player ${i}`, points: 100 - i, weeklyPoints: 5,
  }));
  const { weekly, allTime } = stationRows(entries, "id21");
  assert.equal(weekly.length, 11);
  assert.equal(allTime.length, 11);
  assert.deepEqual(weekly.at(-1), { rank: 1, name: "Player 11", points: 5, isSelf: true });
  assert.deepEqual(allTime.at(-1), { rank: 12, name: "Player 11", points: 89, isSelf: true });
  assert.equal(stationRows(entries, "id10").weekly.length, 10);
  assert.equal(stationRows(entries, "absent").allTime.length, 10);
});
