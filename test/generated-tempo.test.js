import assert from 'node:assert/strict';
import { suite, test } from '../scripts/run-tests.js';
import { trimPastAudio } from '../src/domain/chart-sanity.js';
import { zipSync } from 'fflate';
import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { convertGeneratedPackage, convertOriginalDifficulty } from '../src/pipeline/convert.js';

suite('Generated tempo');
const source = { provider: 'beatsaver', mapId: 'abc', sourceVersionHash: 'a'.repeat(40) };
function fixture(bpm, events, end, extra = {}) {
  const encode = value => Buffer.from(JSON.stringify(value));
  return zipSync({
    'song.ogg': Buffer.from('OggS synthetic fixture'),
    'Info.dat': encode({ _version: '2.1.0', _songName: 'Tempo', _songFilename: 'song.ogg', _beatsPerMinute: bpm,
      _difficultyBeatmapSets: [{ _beatmapCharacteristicName: 'Standard', _difficultyBeatmaps: [
        { _difficulty: 'Expert', _beatmapFilename: 'Expert.dat', _noteJumpMovementSpeed: 14, _noteJumpStartBeatOffset: 0.5 },
      ] }] }),
    'Expert.dat': encode({ version: '3.2.0', bpmEvents: events.map(([b,m]) => ({ b,m })),
      colorNotes: [{ b: end, x: 1, y: 1, c: 0, d: 1 }], obstacles: [], bombNotes: [], ...extra }),
  });
}

// Timing metadata only. The single endpoint marker is synthetic, not a replay.
const samples = [
  ['97eb',182.0041836435835,[[166.57897,187.6012640146051],[167.57897,120.00064284263146]],650.07897,214.307,296.483],
  ['491cb',180.17079031128418,[[92.86261,292.1840142757346],[93.86261,108.00234184763885]],369.36261,123.004,184.182],
  ['26a66',279.9850485797854,[[341.18923,250.14924652332897],[342.18923,132.00193493466412],[428.18923,129.45447966536642],[429.18923,128.0098675619634]],752.68923,161.299,264.538],
  ['184bb',220.0173068546765,[[162.58567,174.60224727491632],[163.58567,128.01152752100774],[248.58567,109.17753118815965],[249.58567,110.0192245270204],[324.58567,179.34961887981441],[325.58567,128.00447051694152]],417.58567,113.878,169.431],
  ['96aa',260.0377601806273,[[264.30416,245.10290160741675],[265.30416,149.994684279123],[358.30416,189.83677978850199],[359.30416,260.03280993790173],[612.30416,274.0548973832443],[613.30416,149.99612620525423]],820.30416,189.273,240.145],
];
for (const [id,bpm,events,end,flat,mapped] of samples) test(`generated tempo: ${id} Expert`, async () => {
  const bytes = fixture(bpm, events, end);
  const { song } = (await convertGeneratedPackage(bytes, source)).packages[0].package;
  assert.deepEqual(song.timing.tempoSegments, [[0,bpm],...events].map(([startBeat,bpm]) => ({ startBeat,bpm })));
  assert.equal(Number((createAuthoredBeatToTimelineMs(song.timing)(end)/1000).toFixed(3)), mapped);
  assert.equal(song.durationSec, Math.ceil(mapped));
  const original = (await convertOriginalDifficulty(bytes, source, 'Expert')).packages[0].package.song;
  assert.deepEqual(original.timing.tempoSegments, [{ startBeat: 0, bpm }]);
  assert.equal(Number((createAuthoredBeatToTimelineMs(original.timing)(end)/1000).toFixed(3)), flat);
});

test('19496 aggregate only: faster tempo keeps the endpoint inside the audio', async () => {
  // Six real changes were discarded. A synthetic two-speed clock recreates only the measured endpoints.
  const flat = 516.941, mapped = 280.603, audio = 285.747;
  const bytes = fixture(60, [[0,60],[2*mapped-flat,120]], flat);
  const bundle = await convertGeneratedPackage(bytes, source);
  const { song } = bundle.packages[0].package;
  const checked = trimPastAudio({ ...bundle, audioManifest: { sourceDurationSeconds: audio } });
  assert.deepEqual(checked.problems, []);
  assert.equal(checked.trimmed, 0);
  assert.equal(song.timing.tempoSegments.length, 2);
  const seconds = createAuthoredBeatToTimelineMs(song.timing)(flat)/1000;
  assert.ok(flat > audio && seconds < audio && Math.abs(seconds-mapped) < 1e-6);
  assert.equal(song.durationSec, 281);
  const constant = await convertGeneratedPackage(fixture(60, [], flat), source);
  const rejected = trimPastAudio({ ...constant, audioManifest: { sourceDurationSeconds: audio } });
  assert.equal(rejected.ok, false);
  assert.match(rejected.problems.join(' '), /notes end at 516\.9s, audio ends at 285\.7s/);
});

test('Boxing clamps across a tempo change and keeps the exact cooldown boundary', async () => {
  // At beat 2 the clock doubles. The first wall reaches three seconds at beat 6;
  // the next valid wall starts four seconds later at beat 14, not beat 13.
  const obstacles = [1,13,14].map(b => ({ b, x: 0, y: 0, w: 1, h: 5, d: b === 1 ? 10 : 1 }));
  const bundle = await convertGeneratedPackage(fixture(60, [[2,120]], 24, { obstacles }), source);
  const boxing = bundle.packages[0].package.charts.filter(chart => chart.mode === 'boxing');
  assert.equal(boxing.length, 3);
  for (const chart of boxing) {
    const walls = chart.beats.filter(beat => beat.blockedCells);
    assert.deepEqual(walls.map(beat => [beat.start,beat.end]), [[1,6],[14,15]]);
  }
});

test('generated tempo rejects conflicting zero, duplicate, unordered and invalid events', async () => {
  for (const changes of [[[0,90]], [[1,90],[1,120]], [[2,90],[1,120]], [[1,0]], [[-1,90]]]) {
    await assert.rejects(convertGeneratedPackage(fixture(120,changes,10), source), /tempo|timing/i);
  }
});
