import test from 'node:test';
import assert from 'node:assert/strict';
import { replayMetrics } from '../src/domain/recs-metrics.js';

const model = (newHits, hits = newHits) => ({ hits, newHits, top: ['private-song'], insufficient: false });
const cohort = () => Array.from({ length: 30 }, (_, i) => ({
  completions: i < 20 ? 7 : 6, newSongs: 4,
  v1: model(1), v2: model(i % 2 + 1), popularity: model(i % 2),
}));

test('rates weight completions, coverage counts distinct songs, and no identifiers escape', () => {
  const rows = [
    { athlete: 'private-athlete', completions: 5, newSongs: 3, v1: model(0), v2: model(3, 4), popularity: model(1) },
    { completions: 2, newSongs: 1, v1: model(0), v2: model(0, 1), popularity: model(1) },
  ];
  rows[1].v2.top.push('private-second');
  rows[0].v1.insufficient = true;
  const result = replayMetrics(rows, 10);
  assert.deepEqual(result.v2, { hits: 5, hitRate: 5 / 7, newHits: 3, newHitRate: 0.75, coverage: 0.2, insufficientRate: 0 });
  assert.equal(result.v1.insufficientRate, 0.5);
  assert.equal(result.popularity.coverage, 0.1);
  assert.equal(result.difference, 0.25);
  assert.deepEqual(result.ci90, [-1, 2 / 3]);
  assert.doesNotMatch(JSON.stringify(result), /private-/);
});

test('paired differences pass at exactly 30 athletes and 200 completions unless insufficiency rises', () => {
  const rows = cohort();
  const result = replayMetrics(rows, 10);
  assert.deepEqual(result.ci90, [0.25, 0.25]);
  assert.equal(result.verdict, 'pass');
  rows[0].v2.insufficient = true;
  assert.equal(replayMetrics(rows, 10).verdict, 'fail');
});

test('a positive point estimate with a zero lower bound fails reproducibly', () => {
  const rows = cohort();
  for (const row of rows.slice(1)) row.v2 = row.popularity;
  const result = replayMetrics(rows, 10);
  assert.ok(result.difference > 0);
  assert.equal(result.ci90[0], 0);
  assert.equal(result.verdict, 'fail');
  assert.deepEqual(replayMetrics(rows, 10), result);
});

test('both sample floors are required even with consistent wins', () => {
  const rows = cohort();
  rows[0].completions--;
  assert.equal(replayMetrics(rows, 10).verdict, 'not enough data');
  rows.pop();
  rows[0].completions += 7;
  assert.equal(replayMetrics(rows, 10).verdict, 'not enough data');
});

test('empty inputs and repeat-only completions have no estimable new-song rate', () => {
  const empty = replayMetrics([], 0);
  assert.equal(empty.v2.coverage, null);
  assert.equal(empty.v1.insufficientRate, null);
  assert.equal(empty.v2.hitRate, null);
  const repeats = cohort().map(row => ({ ...row, newSongs: 0, v1: model(0), v2: model(0, 1), popularity: model(0) }));
  const result = replayMetrics(repeats, 10);
  assert.equal(result.v2.hits, 30);
  assert.equal(result.v2.newHitRate, null);
  assert.equal(result.difference, null);
  assert.equal(result.ci90, null);
  assert.equal(result.verdict, 'not enough data');
});
