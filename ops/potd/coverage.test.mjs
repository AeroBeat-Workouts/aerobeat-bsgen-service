import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addCalendar, cells, report } from './coverage.mjs';

const playlist = { playlistId: 'daily', date: '2026-12-13', mapIds: ['a', 'b', 'c', 'd'] };
const table = { playlists: [playlist], build: 'a', evidence: [] };
const fleet = [['quest2-chip', 'quest2'], ['quest3-cookie', 'quest3'], ['bug', 'flat'], ['glitch', 'iwer']];
const evidence = Array.from(cells(playlist, table), (cell, index) => {
  const [hardware, runType] = fleet[Math.floor(index / 4) % fleet.length];
  return { ...cell, hardware, runType, complete: true, result: 'pass', timestamp: '2026-12-14T08:00:00Z', evidencePath: 'ops/potd/coverage.test.mjs' };
});
const [pass] = evidence;

test('all scheduled and historical cells are required even without a build', () => {
  const seed = JSON.parse(readFileSync(new URL('./coverage.json', import.meta.url)));
  const playlists = seed.playlists.filter(p => p.date >= '2026-12-02' && p.date <= '2027-01-31');
  assert.equal(new Set(playlists.map(p => p.date)).size, 61);
  const coverage = report({ ...seed, playlists, build: null });
  assert.deepEqual(coverage.overall, { passed: 0, required: 21960, percent: 0 });
  assert.ok(coverage.playlists.every(p => p.required === 360));
  assert.equal(report({ ...table, build: null, evidence: [{ ...pass, build: null }] }).overall.passed, 0);
});

test('history merges once; repeated songs and dates require separate runs', () => {
  const data = { ...table, playlists: [playlist], evidence: [pass, { ...pass, date: '2026-12-12' }] };
  const history = [{ playlistId: 'daily', date: '2026-12-12', songs: Array(4).fill({ mapId: 'a' }) }];
  addCalendar(data, history);
  addCalendar(data, history);
  assert.deepEqual(report(data).overall, { passed: 2, required: 720, percent: 0.27 });
  assert.deepEqual(report(data).playlists.map(p => p.passed), [1, 1]);
  assert.throws(() => addCalendar(data, [{ ...history[0], songs: [] }]), /Incomplete/);
});

test('only complete current passes count; latest failure wins across hosts', () => {
  for (const change of [{ build: 'b' }, { hardware: 'quest3-cookie' }, { mapId: 'other' }, { slot: 2 },
    { hardware: ' Byte ', runType: 'flat' }, { hardware: 'byte.local', runType: 'iwer' }, { hardware: ' ', runType: 'flat' },
    { runType: undefined }, { complete: false }, { complete: undefined }, { result: 'skip' }, { timestamp: 'invalid' },
    { evidencePath: ' ' }, { evidencePath: '.' }, { knees: 'false' }, { lane: 90 }, { difficulty: undefined }]) {
    assert.equal(report({ ...table, evidence: [{ ...pass, ...change }] }).overall.passed, 0);
  }
  for (const change of [{ result: 'fail' }, { evidencePath: 'absent-run.log' }]) {
    const latest = { ...pass, hardware: 'bug', runType: 'flat', ...change, timestamp: '2026-12-14T09:00:00Z' };
    assert.equal(report({ ...table, evidence: [latest, pass] }).overall.passed, 0);
  }
});

test('each full song counts once regardless of device', () => {
  const duplicate = { ...pass, hardware: 'bug', runType: 'flat' };
  assert.equal(report({ ...table, evidence: [pass, duplicate] }).overall.passed, 1);
  assert.deepEqual(report({ ...table, evidence }).overall, { passed: 360, required: 360, percent: 100 });
});
