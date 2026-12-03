import assert from 'node:assert/strict';
import { gzipSync, gunzipSync } from 'node:zlib';
import { suite, test, expectCode } from '../scripts/run-tests.js';
import { validateGhostBytes, MAX_GHOST_BYTES, MAX_MOVEMENT_LINE_BYTES } from '../src/domain/ghost-format.js';
import { CAMERA_FORMAT, XR_FORMAT, cameraGhostEvents, cameraGhostBytes, gzipCameraEvents, xrGhostParts, xrGhostBytes, gzipXrParts } from './helpers/ghost-fixtures.js';

suite('numeric ghost byte formats');
const bad = (bytes, format = CAMERA_FORMAT) => expectCode(() => validateGhostBytes(bytes, format), 'invalid_request');
const mutateCamera = fn => { const events = structuredClone(cameraGhostEvents()); fn(events); return gzipCameraEvents(events); };
const mutateXr = fn => { const parts = structuredClone(xrGhostParts()); fn(parts); return gzipXrParts(parts); };

test('camera gzip JSONL preserves configuration/calibration and returns exact format DTO', async () => {
  const events = cameraGhostEvents(), result = await validateGhostBytes(cameraGhostBytes(), CAMERA_FORMAT);
  assert.equal(result.format, CAMERA_FORMAT.format); assert.equal(result.schemaVersion, 2); assert.equal(result.inputKind, 'camera');
  assert.deepEqual(result.header, events[0].header); assert.deepEqual(result.counts, events.at(-1).counts);
  assert.deepEqual(result.header.movement.metadata.initialCalibrationModel, events[0].header.movement.metadata.initialCalibrationModel);
});
test('XR binary gzip preserves settings, preamble and calibration objects', async () => {
  const parts = xrGhostParts(), result = await validateGhostBytes(xrGhostBytes(), XR_FORMAT);
  assert.equal(result.inputKind, 'xr'); assert.equal(result.schemaVersion, 1); assert.deepEqual(result.header, parts.header);
  assert.deepEqual(result.counts, { xr: 1, advances: 1 });
});
test('accepts ArrayBuffer and offset Uint8Array inputs', async () => {
  const source = cameraGhostBytes(), padded = new Uint8Array(source.length + 4); padded.set(source, 2);
  await validateGhostBytes(padded.subarray(2, -2), CAMERA_FORMAT);
  await validateGhostBytes(Uint8Array.from(xrGhostBytes()).buffer, XR_FORMAT);
});
test('rejects unsupported declared schema and cross-format payloads', async () => {
  await bad(cameraGhostBytes(), { ...CAMERA_FORMAT, schemaVersion: 1 });
  await bad(cameraGhostBytes(), { format: 'jsonl.gz', schemaVersion: 2 });
  await bad(cameraGhostBytes(), XR_FORMAT); await bad(xrGhostBytes(), CAMERA_FORMAT);
});
test('rejects raw JSON, media, arbitrary renamed gzip and truncated gzip', async () => {
  for (const b of [Buffer.from('{}'), Buffer.from('RIFFsynthetic media'), gzipSync('synthetic video'), gzipSync('{}'), cameraGhostBytes().subarray(0, 20)]) await bad(b);
});
test('rejects embedded media in unknown numeric recording envelope fields', async () => {
  const media = 'data:video/webm;base64,c3ludGhldGlj';
  await bad(mutateCamera(e => { e[0].header.video = media; }));
  await bad(mutateCamera(e => { e[0].header.movement.metadata.audio = media; }));
  await bad(mutateCamera(e => { e.find(x => x.table === 'rawPoses').row.video = media; }));
  await bad(mutateCamera(e => { e.find(x => x.table === 'rawPoses').row.landmarks[0].image = media; }));
  await bad(mutateXr(p => { p.header.media = media; }), XR_FORMAT);
  await bad(mutateXr(p => { p.header.preamble.video = media; }), XR_FORMAT);
  await bad(mutateXr(p => { p.header.final.audio = media; }), XR_FORMAT);
});
test('uses exact existing 10 MiB compressed capture upload limit', async () => {
  assert.equal(MAX_GHOST_BYTES, 10 * 1024 * 1024);
  await bad(Buffer.alloc(MAX_GHOST_BYTES + 1)); await bad(Buffer.alloc(0)); await bad('not bytes');
});
test('rejects judgement-only diagnostics and incomplete/stopped camera runs', async () => {
  await bad(mutateCamera(e => { e[0].header.movement = null; }));
  for (const [key, value] of [['complete', false], ['status', 'truncated'], ['finalSessionState', 'stopped'], ['reason', 'storage_failed']]) await bad(mutateCamera(e => { e[0].header.movement[key] = value; }));
  await bad(mutateCamera(e => { e[0].header.run.purpose = 'visual_test'; }));
  await bad(mutateCamera(e => { e[0].header.run.state = 'stopped'; }));
});
test('requires camera calibration and configuration metadata', async () => {
  await bad(mutateCamera(e => { delete e[0].header.movement.metadata.initialCalibrationModel; }));
  await bad(mutateCamera(e => { e[0].header.movement.metadata.configuration = null; }));
  await bad(mutateCamera(e => { e.find(x => x.table === 'models').row.version = 99; }));
});
test('rejects missing footer, data after footer, count and row-index mismatch', async () => {
  await bad(mutateCamera(e => { e.pop(); }));
  await bad(mutateCamera(e => { e.push(e.at(-1)); }));
  await bad(mutateCamera(e => { e.at(-1).counts.ticks++; }));
  await bad(mutateCamera(e => { e.find(x => x.table === 'ticks').index = 1; }));
});
test('rejects malformed rows, forward references and unsupported columns', async () => {
  await bad(mutateCamera(e => { e.find(x => x.table === 'ticks').row[4] = 1; }));
  await bad(mutateCamera(e => { e.find(x => x.table === 'observations').row.push(0); }));
  await bad(mutateCamera(e => { e[0].header.movement.tickFields[0] = 'unsupported'; }));
});
test('allows equal wall times and backwards song seeks, without minimum frame gates', async () => {
  const events = cameraGhostEvents(), m = events[0].header.movement;
  const first = events.find(e => e.table === 'ticks');
  events.splice(events.indexOf(first) + 1, 0, { ...first, index: 1, row: [...first.row] });
  events.find(e => e.table === 'ticks' && e.index === 1).row[2] = -1;
  m.tickCount = 2; m.counts.ticks = 2;
  assert.equal((await validateGhostBytes(gzipCameraEvents(events), CAMERA_FORMAT)).counts.ticks, 2);
});
test('validates camera resolved equipment without normalizing quaternions', async () => {
  const events = cameraGhostEvents(), counts = events[0].header.movement.counts;
  const configIdentity = { schema: 'aerobeat/equipment_config_identity', version: 1, algorithm: 'sha256', value: 'a'.repeat(64) };
  const pair = ['left_wrist', 'right_wrist'].map(role => ({ role, mode: 'flow', geometryIdentity: 'aerobeat/saber_capsule_v1', configIdentity }));
  const pose = [0, 0, 0, 0, 1, 0, 0, 0, 1 + Number.EPSILON, 1, 0, 0, 1, 0, 0, 0, 1];
  const at = events.findIndex(e => e.table === 'observations');
  events.splice(at, 0, { type: 'row', table: 'equipmentHeaders', index: 0, row: pair }, { type: 'row', table: 'equipment', index: 0, row: pose });
  counts.equipmentHeaders = 1; counts.equipment = 1;
  events.find(e => e.table === 'ticks').row[5] = 0;
  await validateGhostBytes(gzipCameraEvents(events), CAMERA_FORMAT);
  pose[8] = 2; await bad(gzipCameraEvents(events)); pose[8] = 1;
  pair[0].geometryIdentity = 'unsupported'; await bad(gzipCameraEvents(events));
});
test('accepts optional null XR settings while retaining configured preamble', async () => {
  const bytes = mutateXr(p => { p.header.settings = null; p.header.preamble.content = [{ name: 'configureContent', args: [{ synthetic: true }] }]; });
  const result = await validateGhostBytes(bytes, XR_FORMAT);
  assert.equal(result.header.settings, null); assert.equal(result.header.preamble.content[0].name, 'configureContent');
});
test('revives tagged negative zero without normalizing source numbers', async () => {
  const bytes = mutateCamera(e => { e.find(x => x.table === 'ticks').row[1] = { $movementNegativeZero: true }; });
  await validateGhostBytes(bytes, CAMERA_FORMAT);
  const xrBytes = mutateXr(p => { p.header.settings.zero = { $negativeZero: true }; });
  assert(Object.is((await validateGhostBytes(xrBytes, XR_FORMAT)).header.settings.zero, -0));
});
test('rejects oversized decompressed camera records and excessive JSON nesting', async () => {
  await bad(gzipSync('x'.repeat(MAX_MOVEMENT_LINE_BYTES + 1)));
  await bad(mutateCamera(e => { let obj = e[0].header.options; for (let i = 0; i < 70; i++) obj = obj.next = {}; }));
});
test('rejects nonfinite overflowing JSON numbers and malformed UTF-8', async () => {
  const text = gunzipSync(cameraGhostBytes()).toString().replace('"timestampMs":10', '"timestampMs":1e999');
  await bad(gzipSync(text)); await bad(gzipSync(Buffer.from([0xff, 10])));
});
test('rejects incomplete, visual-test and camera-input XR diagnostics', async () => {
  for (const [key, value] of [['complete', false], ['finalState', 'stopped'], ['purpose', 'visual_test'], ['inputKind', 'camera']]) await bad(mutateXr(p => { p.header[key] = value; }), XR_FORMAT);
  await bad(mutateXr(p => { p.header.final.state = 'stopped'; }), XR_FORMAT);
});
test('rejects XR table truncation, malformed columns and trailing binary media', async () => {
  await bad(mutateXr(p => { p.header.tables.xr.rows = 2; }), XR_FORMAT);
  await bad(mutateXr(p => { p.header.tables.xr.columns[0] = 'unsupported'; }), XR_FORMAT);
  const raw = gunzipSync(xrGhostBytes());
  await bad(gzipSync(Buffer.concat([raw, Buffer.from('synthetic media')])), XR_FORMAT);
  await bad(gzipSync(raw.subarray(0, -8)), XR_FORMAT);
});
test('rejects invalid XR references, infinities and partial numeric poses', async () => {
  await bad(mutateXr(p => { p.frames[0][9] = 99; }), XR_FORMAT);
  await bad(mutateXr(p => { p.advances[0][6] = 1; }), XR_FORMAT);
  await bad(mutateXr(p => { p.frames[0][16] = Infinity; }), XR_FORMAT);
  await bad(mutateXr(p => { p.frames[0][17] = NaN; }), XR_FORMAT);
});
