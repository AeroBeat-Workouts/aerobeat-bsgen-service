import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { unzipSync, zipSync } from "fflate";
import { convertGeneratedPackage, convertOriginalDifficulty } from "../src/pipeline/convert.js";

import { createApi } from '../src/api/handler.js';
import { createPipeline } from '../src/pipeline/generate.js';
import { createBeatSaverProvider } from '../src/providers/beatsaver.js';

const source = { provider: "beatsaver", mapId: "abc", sourceVersionHash: "a".repeat(40), converterVersion: "test" };
const audio = Buffer.from("OggS synthetic source");
const levels = ["Easy", "Normal", "Hard", "Expert", "ExpertPlus"];
function archive(standard = levels) {
  const files = { "song.ogg": audio };
  function set(characteristic, difficulties) {
    return {
      _beatmapCharacteristicName: characteristic,
      _difficultyBeatmaps: difficulties.map((difficulty) => {
        const filename = `${characteristic}-${difficulty}.dat`;
        const beat = 8 + levels.indexOf(difficulty);
        files[filename] = Buffer.from(JSON.stringify({
          version: "3.2.0", colorNotes: [{ b: beat, x: 1, y: 1, c: 0, d: 1 }], bombNotes: [], obstacles: [],
        }));
        return { _difficulty: difficulty, _beatmapFilename: filename, _noteJumpMovementSpeed: 14, _noteJumpStartBeatOffset: 0.5 };
      }),
    };
  }
  files["Info.dat"] = Buffer.from(JSON.stringify({
    _version: "2.1.0", _songName: "Original", _songFilename: "song.ogg", _beatsPerMinute: 120,
    _difficultyBeatmapSets: [set("OneSaber", ["Hard"]), set("Standard", standard)],
  }));
  return zipSync(files);
}

test("each supported original matches only its Standard package and source audio", async () => {
  const bytes = archive();
  const all = await convertGeneratedPackage(bytes, source);
  assert.deepEqual(all.packages.map(p => p.difficulty), levels);
  assert.equal(all.audioContentHash, `sha256:${createHash("sha256").update(audio).digest("hex")}`);
  for (const difficulty of levels.slice(1)) {
    const result = await convertOriginalDifficulty(bytes, source, difficulty);
    assert.deepEqual(result, { ...all, packages: all.packages.filter(p => p.difficulty === difficulty) });
  }
});

test("no neighboring level, other characteristic, Easy or noncanonical request", async () => {
  const bytes = archive(["Easy", "Normal", "Expert"]);
  for (const difficulty of ["Hard", "ExpertPlus", "Easy", "normal", "Expert+", "Auto"]) {
    assert.equal(await convertOriginalDifficulty(bytes, source, difficulty), null);
  }
});

test("original Flow keeps crossed hands, full widths and crouch walls without changing generated Flow", async () => {
  const files = unzipSync(archive(["Hard"]));
  files["Standard-Hard.dat"] = Buffer.from(JSON.stringify({
    _version: "2.2.0",
    _notes: [0, 1].map(i => ({ _time: 8.125, _type: i, _lineIndex: 3 - 3*i, _lineLayer: 0, _cutDirection: 2+i })),
    _obstacles: [0, 1].map(i => ({ _time: 12+i, _duration: 0.75, _type: i, _lineIndex: 0, _width: 2+2*i })),
    _events: [],
  }));
  const bytes = zipSync(files);
  const flow = result => result.packages[0].package.charts.find(chart => chart.mode === "flow").beats;
  const original = flow(await convertOriginalDifficulty(bytes, source, "Hard"));
  const generated = flow(await convertGeneratedPackage(bytes, source));
  const notes = beats => beats.filter(b => b.type === "note").map(b => [b.start, b.placement, b.hand, b.direction]).sort();
  const walls = beats => beats.filter(b => b.type === "obstacle").map(b => [b.start, b.end, b.sourceGeometry.width, b.sourceGeometry.y, b.sourceGeometry.height, b.gridMask]);
  assert.deepEqual(notes(original), [[8.125, 11, "left", 2], [8.125, 8, "right", 3]]);
  assert.deepEqual(walls(original), [[12, 12.75, 2, 0, 5, [0,1,4,5,8,9]], [13, 13.75, 4, 2, 3, [0,1,2,3]]]);
  assert.deepEqual(notes(generated), [[8.125, 11, "right", 2], [8.125, 8, "left", 3]]);
  assert.deepEqual(walls(generated), [[12, 12.75, 1, 0, 5, [0,4,8]]]);
});

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const selected = JSON.stringify({ profile: 'selected-v1', mode: 'flow', lane: '90', knees: false });
function fixture(standard = levels) {
  const zip = archive(standard);
  const calls = [];
  const beatsaver = createBeatSaverProvider({ attempts: 1, fetchImpl: async url => {
    calls.push(url);
    return url === 'https://example.invalid/map.zip' ? new Response(zip) : Response.json({
      versions: [{ hash: source.sourceVersionHash, state: 'Published', downloadURL: 'https://example.invalid/map.zip' }],
    });
  }});
  const audioManifest = { source: { archiveSha256: digest(zip), entry: 'song.ogg' }, songFilename: 'song.ogg',
    verify: { kind: 'sha256', sha256: digest(audio) }, edits: { leadSeconds: 2, gainDb: -4 }, sourceDurationSeconds: 240,
    musicalAnalysis: { schema: 'bsgen.musical-analysis', schemaVersion: 1, algorithmVersion: '1.0.0',
      timing: { audioLeadInSeconds: 2, beatCount: 0 }, sections: [{ id: 's1', start: { sourceSeconds: 3, chartSeconds: 5 }, strength: 1, confidence: 1, reasons: ['energy_change'] }], drops: [] } };
  const cached = { packages: [{ difficulty: 'Hard', packageId: 'generated' }], audioManifest, musicalVariants: { generated: true } };
  const record = { provider: 'beatsaver', mapId: 'abc', inputDigest: digest(zip), packageBlobKey: 'generated.json', packageSha256: 'generated-sha' };
  const pipeline = createPipeline({ providers: { beatsaver }, catalog: { getChart: async () => record },
    blobs: { get: async () => Buffer.from(JSON.stringify(cached)) }, converter: { converterVersion: 'test', profileHash: 'default' },
    versions: { stable: { version: '1.0.0', weightsHash: 'a'.repeat(64) }, preview: null, legacy: null } });
  const api = createApi({ pipeline, fetchSongInfo: async () => ({ available: true, nsfw: false }),
    resolveIdentity: async token => token ? { subject: 'fixture', tier: 'paid', verified: true } : null });
  const read = (query, signed = false) => api.handle({ method: 'GET', path: '/v1/maps/beatsaver/abc/package', query,
    headers: signed ? { authorization: 'Bearer fixture' } : {} });
  return { read, calls, cached };
}

for (const variants of [false, true]) test(`package GET: exact Hard, selected=${variants}`, async () => {
  const { read, calls } = fixture();
  const response = await read({ originalDifficulty: 'Hard', ...(variants && { musicalVariants: selected }) }, variants);
  assert.equal(response.status, 200, response.body.message);
  assert.equal(calls.length, 2);
  assert.equal(response.headers['x-aerobeat-sha256'], digest(response.body));
  const body = JSON.parse(response.body);
  assert.equal(body.chartOrigin, 'beatsaver');
  assert.equal(body.chartFallback, false);
  assert.equal(body.converterVersion, 'test');
  assert.deepEqual(body.packages.map(p => p.difficulty), ['Hard']);
  assert.equal(body.packages[0].package.source.sourceDifficultyPath, 'standard-hard.dat');
  assert.equal(body.packages[0].package.source.sourceDifficultyHash, `sha256:${digest(JSON.stringify({
    version: '3.2.0', colorNotes: [{ b: 10, x: 1, y: 1, c: 0, d: 1 }], bombNotes: [], obstacles: [],
  }))}`);
  assert.deepEqual(body.audioManifest.edits, { leadSeconds: 0, gainDb: 0 });
  if (variants) {
    assert.equal(body.audioManifest.musicalAnalysis.sections[0].start.chartSeconds, 3);
    assert.equal(body.musicalVariants.chartBindings[0].packageId, body.packages[0].packageId);
  } else assert.equal(body.musicalVariants, undefined);
});

test('missing exact level labels cached family; omission stays byte-identical; invalid choice and tier refused', async () => {
  const { read, cached, calls } = fixture(['Normal', 'Expert']);
  const ordinary = await read({});
  assert.deepEqual(ordinary.body, Buffer.from(JSON.stringify(cached)));
  assert.equal(ordinary.headers['x-aerobeat-sha256'], digest(ordinary.body));
  for (const query of [{}, { musicalVariants: selected }]) {
    const response = await read({ ...query, originalDifficulty: 'Hard' }, true);
    assert.deepEqual(JSON.parse(response.body), { ...cached, chartOrigin: 'aerobeat', chartFallback: true });
    assert.equal(response.headers['x-aerobeat-sha256'], digest(response.body));
  }
  for (const originalDifficulty of ['Auto', 'Easy', 'Expert+']) assert.equal((await read({ originalDifficulty })).status, 400);
  assert.equal((await read({ originalDifficulty: 'Hard', musicalVariants: selected })).status, 403);
  assert.equal(calls.length, 6);
});
