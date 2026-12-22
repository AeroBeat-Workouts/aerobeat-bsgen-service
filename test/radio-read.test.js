import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api/handler.js';

const today = { date: '2026-12-31', dayStartMs: Date.parse('2026-12-31T05:00:00Z') };
const tomorrow = { date: '2027-01-01', dayStartMs: today.dayStartMs + 86_400_000 };
const peak = { id: 'peak', name: 'Peak Hour', description: 'Fast', cover: 'peak.png', minNps: 6, maxNps: null, tier: 'pro' };
const easy = { ...peak, id: 'easy', name: 'Easy', minNps: 1, maxNps: 3 };
const first = { i: 0, startSec: 0, endSec: 100.5, provider: 'beatsaver', mapId: 'aaa', versionHash: 'a'.repeat(40), title: 'First', artist: 'A', cover: 'a.png', source: 'pool' };
const second = { ...first, i: 1, startSec: 110.5, endSec: 220, mapId: 'bbb', source: 'potd' };
const days = {
  [today.date]: { date: today.date, stations: { easy: [], peak: [first, second] } },
  [tomorrow.date]: { date: tomorrow.date, stations: { peak: [first] } },
};
const schedule = '/v1/stations/peak/schedule';

function fixture(nowMs, files = days, releaseHourUtc = undefined) {
  const reads = [];
  const api = createApi({
    pipeline: {}, now: () => nowMs,
    resolveIdentity: async token => token ? { subject: token, tier: token === 'terminated' ? 'paid' : token, verified: true } : null,
    dmca: { accountStatus: async subject => ({ terminated: subject === 'terminated' }) },
    radio: {
      stations: [peak, easy], releaseHourUtc,
      async readDay(date) { reads.push(date); return files[date] ?? null; },
    },
  });
  async function get(path, token, status = 200, query = {}) {
    const result = await api.handle({ method: 'GET', path, headers: token ? { authorization: `Bearer ${token}` } : {}, query });
    assert.equal(result.status, status, JSON.stringify(result.body));
    assert.match(result.headers['cache-control'], /\bno-store\b/);
    return result.body;
  }
  return { get, reads };
}

test('public time uses the injected clock; guest, free and terminated callers cannot read stations', async () => {
  const { get, reads } = fixture(today.dayStartMs + 123);
  assert.deepEqual(await get('/v1/time'), { serverMs: today.dayStartMs + 123 });
  for (const token of [undefined, 'free', 'terminated']) {
    for (const path of ['/v1/stations', schedule]) {
      assert.equal((await get(path, token, 403)).code, 'forbidden_tier');
    }
  }
  assert.equal((await get('/v1/stations/unknown/schedule', 'paid', 404)).code, 'provider_not_found');
  assert.deepEqual(reads, []);
});

test('station order and current slot include ten seconds after the song but not the final gap', async () => {
  for (const [elapsedMs, currentSlot] of [[0, first], [110_499, first], [110_500, second], [230_000, null], [86_399_999, null]]) {
    const { get, reads } = fixture(today.dayStartMs + elapsedMs);
    assert.deepEqual(await get('/v1/stations', 'paid'), { ...today, stations: [
      { ...peak, offAir: false, currentSlot }, { ...easy, offAir: true, currentSlot: null },
    ] });
    assert.deepEqual(reads, [today.date]);
  }
});

test('schedule ignores requested dates and serves tomorrow only in the final hour, then rolls over', async () => {
  const before = fixture(tomorrow.dayStartMs - 3_600_001);
  const expected = { stationId: 'peak', ...today, slots: [first, second], tomorrow: null };
  assert.deepEqual(await before.get(schedule, 'paid', 200, { date: '2027-01-02' }), expected);
  assert.deepEqual(before.reads, [today.date]);
  const lastHour = fixture(tomorrow.dayStartMs - 3_600_000);
  assert.deepEqual(await lastHour.get(schedule, 'admin'), { ...expected, tomorrow: { ...tomorrow, slots: [first] } });
  assert.deepEqual(lastHour.reads, [today.date, tomorrow.date]);
  const rollover = fixture(tomorrow.dayStartMs);
  assert.deepEqual(await rollover.get(schedule, 'paid'), { stationId: 'peak', ...tomorrow, slots: [first], tomorrow: null });
  assert.deepEqual(rollover.reads, [tomorrow.date]);
});

test('missing files are off air and a configured midnight release honors zero', async () => {
  const dayStartMs = Date.parse('2026-12-31T00:00:00Z');
  const { get } = fixture(dayStartMs + 86_399_999, {}, 0);
  assert.deepEqual(await get('/v1/stations', 'admin'), {
    date: today.date, dayStartMs, stations: [peak, easy].map(s => ({ ...s, offAir: true, currentSlot: null })),
  });
  assert.deepEqual(await get(schedule, 'paid'), {
    stationId: 'peak', date: today.date, dayStartMs, slots: [],
    tomorrow: { date: tomorrow.date, dayStartMs: dayStartMs + 86_400_000, slots: [] },
  });
});
