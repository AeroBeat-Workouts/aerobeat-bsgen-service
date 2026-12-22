import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecsCache } from '../src/domain/recs-cache.js';

const today = '2027-01-01';
const yesterday = '2026-12-31';
const now = Date.parse('2027-01-01T00:15:00Z');
const hour = 3_600_000;
const snapshot = date => ({ schemaVersion: 1, date, builtAt: `${date}T00:01:00Z`, songs: {}, artists: {}, genres: {} });

test('concurrent requests share today’s read; instances are independent', async () => {
  const reads = [];
  const read = async date => { reads.push(date); return snapshot(date); };
  const get = createRecsCache(read);
  const [a, b] = await Promise.all([get(now), get(now)]);
  assert.deepEqual(a, snapshot(today));
  assert.equal(a, b);
  assert.equal(await get(now + hour - 1), a);
  await createRecsCache(read)(now);
  assert.deepEqual(reads, [today, today]);
});

test('missing today falls back across the UTC year boundary and refreshes after one hour', async () => {
  const reads = [];
  const get = createRecsCache(date => {
    reads.push(date);
    return reads.length === 1 ? null : snapshot(date);
  });
  assert.deepEqual(await get(now), snapshot(yesterday));
  assert.deepEqual(await get(now + hour - 1), snapshot(yesterday));
  assert.deepEqual(await get(now + hour), snapshot(today));
  assert.deepEqual(reads, [today, yesterday, today]);
});

test('a fallback expires at UTC midnight even inside the hourly cache window', async () => {
  const reads = [];
  const get = createRecsCache(date => {
    reads.push(date);
    return date === yesterday ? snapshot(date) : null;
  });
  const midnight = Date.parse('2027-01-02T00:00:00Z');
  assert.deepEqual(await get(midnight - 1), snapshot(yesterday));
  assert.equal(await get(midnight), null);
  assert.deepEqual(reads, [today, yesterday]);
});

test('malformed or misdated files and reader errors allow yesterday’s snapshot', async () => {
  for (const patch of [{ schemaVersion: 2 }, { date: '2027-01-02' }, { builtAt: 'bad' },
    { songs: [] }, { artists: null }, { genres: 'rock' }]) {
    const get = createRecsCache(date => date === today ? { ...snapshot(date), ...patch } : snapshot(date));
    assert.deepEqual(await get(now), snapshot(yesterday));
  }
  const get = createRecsCache(async date => {
    if (date === today) throw new Error('read failed');
    return snapshot(date);
  });
  assert.deepEqual(await get(now), snapshot(yesterday));
});

test('cache misses, never probe earlier dates, and retry after an hour', async () => {
  const reads = [];
  const get = createRecsCache(date => {
    reads.push(date);
    if (reads.length === 1) throw new SyntaxError('corrupt JSON');
    if (reads.length === 2) return snapshot('2026-12-30');
    return snapshot(date);
  });
  assert.equal(await get(now), null);
  assert.equal(await get(now + hour - 1), null);
  assert.deepEqual(reads, [today, yesterday]);
  assert.deepEqual(await get(now + hour), snapshot(today));
  assert.equal(await createRecsCache(() => null)(now), null);
  assert.equal(await createRecsCache()(now), null);
});
