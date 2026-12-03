// Numeric recording admission, not scoring, provenance or anti-cheat validation.
// Mirrors assembly play-movement-replay.js / movement-chunk-store.js and
// xr-capture.js / xr-capture-replay.js. No assembly/browser runtime dependency.
import { createGunzip, gunzipSync } from 'node:zlib';
import { Readable } from 'node:stream';
import { ServiceError } from './errors.js';

export const MAX_GHOST_BYTES = 10 * 1024 * 1024; // Existing captures upload cap.
export const MAX_MOVEMENT_LINE_BYTES = 8 * 1024 * 1024 + 1024;
export const GHOST_FORMATS = Object.freeze({ 'aerobeat/play_movement_recording': 2, 'aerobeat-xr-capture': 1 });
const TABLES = ['inputs', 'rawPoses', 'models', 'configurations', 'equipmentHeaders', 'equipment', 'observations', 'ticks', 'metadata', 'states'];
const TICKS = ['timestampMs', 'audioContextSeconds', 'audioPositionSeconds', 'audioPlaying', 'inputIndex', 'equipmentIndex', 'rawPoseIndex', 'modelIndex', 'configurationIndex', 'renderTimelineMs', 'stateIndex'];
const OBS = ['timestampMs', 'inputIndex', 'rawPoseIndex', 'modelIndex', 'configurationIndex'];
const EQUIP = ['x', 'y', 'z', 'scale', 'qx', 'qy', 'qz', 'qw'];
const ROOT = ['schema', 'version', 'capturedAt', 'build', 'song', 'run', 'options', 'summary', 'judgements', 'movement'];
const poseColumns = p => ['px', 'py', 'pz', 'qx', 'qy', 'qz', 'qw'].map(c => `${p}.${c}`);
export const XR_FRAME_COLUMNS = ['tMs', 'songMs', 'audioPlaying', 'mode', 'depth', 'readiness', 'frameSequence', 'sourceIdentity', 'calibrationId', 'calibration', 'body', 'configIdentity', 'scale', 'output', 'leftSource', 'rightSource', ...['head', 'gripL', 'gripR', 'handL', 'handR'].flatMap(poseColumns)];
export const XR_ADVANCE_COLUMNS = ['timestampMs', 'contextTimeSeconds', 'positionSeconds', 'durationSeconds', 'progress', 'playing', 'inputFrame', 'inputObject', 'posesFrame', 'posesObject', 'leaseObject', 'interactionObject', 'clockObject', 'threw', 'judgementsAfter', 'stateAfter'];
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && v.length > 0;
const check = (ok, message) => { if (!ok) throw new ServiceError('invalid_request', `Ghost recording: ${message}`); };
const exact = (v, fields, label) => check(record(v) && Object.keys(v).length === fields.length && fields.every(k => Object.hasOwn(v, k)), `${label} fields invalid`);
const columns = (v, expected) => check(Array.isArray(v) && v.length === expected.length && v.every((s, i) => s === expected[i]), 'unsupported columns');
const ref = (v, count, nullable = true) => check(Number.isSafeInteger(v) && ((nullable && v === -1) || (v >= 0 && v < count)), 'invalid table reference');
const finiteRow = (v, width) => check(Array.isArray(v) && v.length === width && v.every(Number.isFinite), 'invalid numeric row');
function json(text, negativeZero) {
  const value = JSON.parse(text, (_k, v) => record(v) && v[negativeZero] === true && Object.keys(v).length === 1 ? -0 : v);
  let nodes = 0;
  function visit(v, depth) {
    check(depth <= 64 && ++nodes <= MAX_MOVEMENT_LINE_BYTES, 'JSON nesting/item bound exceeded');
    if (typeof v === 'number') check(Number.isFinite(v), 'nonfinite JSON number');
    if (v && typeof v === 'object') for (const item of Object.values(v)) visit(item, depth + 1);
  }
  visit(value, 0); return value;
}
function captureHeader(h) {
  exact(h, ROOT, 'capture');
  check(h.schema === 'aerobeat/ab_judgement_capture' && h.version === 2, 'unsupported camera capture');
  check(text(h.capturedAt) && ['build', 'song', 'run', 'options', 'summary'].every(k => record(h[k])) && Array.isArray(h.judgements), 'incomplete camera header');
}
function calibration(v) {
  check(record(v) && v.schema === 'aerobeat/calibration_model' && v.version === 1 && ['grid', 'subgrid', 'interpretation'].every(k => record(v[k])) && (v.bounds === null || record(v.bounds)) && (v.normalizedNoseBaseline === null || record(v.normalizedNoseBaseline)), 'missing calibration model');
}
function cameraHeader(h) {
  captureHeader(h);
  check(h.run.purpose === 'play' && h.run.state === 'completed', 'requires completed Play run');
  const m = h.movement;
  exact(m, ['schema', 'version', 'coordinateSpaces', 'tickFields', 'observationFields', 'equipmentValueFields', 'status', 'reason', 'complete', 'finalSessionState', 'tickCount', 'measuredFrames', 'estimatedBytes', 'pendingBytes', 'pendingHighWaterBytes', 'storedBytes', 'metadata', 'states', 'counts'], 'movement');
  check(m.schema === 'aerobeat/play_movement_recording' && m.version === 2 && m.complete === true && m.status === 'completed' && m.finalSessionState === 'completed' && m.reason === null, 'incomplete/unsupported movement');
  exact(m.counts, TABLES, 'counts');
  check(Object.values(m.counts).every(n => Number.isSafeInteger(n) && n >= 0), 'invalid counts');
  for (const k of ['estimatedBytes', 'pendingBytes', 'pendingHighWaterBytes', 'storedBytes']) check(Number.isSafeInteger(m[k]) && m[k] >= 0, 'invalid byte count');
  check(Number.isSafeInteger(m.tickCount) && m.tickCount > 0 && Number.isSafeInteger(m.measuredFrames) && m.measuredFrames > 0, 'missing movement samples');
  columns(m.tickFields, TICKS); columns(m.observationFields, OBS); columns(m.equipmentValueFields, EQUIP);
  exact(m.coordinateSpaces, ['raw', 'calibrated', 'equipment'], 'coordinate spaces');
  check(m.coordinateSpaces.raw === 'camera_preview_top_left' && m.coordinateSpaces.calibrated === 'athlete_top_left' && m.coordinateSpaces.equipment === 'judge_world', 'unsupported coordinate spaces');
  check(Array.isArray(m.states) && m.states.length > 0 && m.states.length <= 64 && m.states.every(s => text(s) && s.length <= 128), 'invalid session states');
  const meta = m.metadata;
  exact(meta, ['capture', 'configuration', 'equipment', 'equipmentIdentity', 'initialCalibrationModel'], 'movement metadata'); captureHeader(meta.capture);
  check(meta.capture.movement === null && meta.capture.run.purpose === 'play' && ['configuration', 'equipment', 'equipmentIdentity'].every(k => record(meta[k])), 'missing initial configuration');
  calibration(meta.initialCalibrationModel);
}
function cameraRow(table, v, counts, h) {
  const m = h.movement;
  switch (table) {
    case 'metadata': check(counts.metadata === 0 && JSON.stringify(v) === JSON.stringify(m.metadata), 'metadata differs from header'); break;
    case 'states': check(v === m.states[counts.states] && counts.states < m.states.length, 'state differs from header'); break;
    case 'inputs': check(record(v) && v.schema === 'aerobeat/body_grid_service_snapshot' && v.version === 1 && record(v.calibration) && record(v.tracking) && Array.isArray(v.anchors) && Array.isArray(v.entries), 'invalid input snapshot'); break;
    case 'models': calibration(v); break;
    case 'configurations': check(record(v), 'missing configuration snapshot'); break;
    case 'rawPoses':
      exact(v, ['sourceId', 'timestampMs', 'mirrored', 'landmarks'], 'raw pose');
      check(record(v) && text(v.sourceId) && Number.isFinite(v.timestampMs) && typeof v.mirrored === 'boolean' && Array.isArray(v.landmarks) && v.landmarks.length <= 128, 'invalid raw pose');
      for (const p of v.landmarks) { check(record(p) && Object.keys(p).every(k => ['name', 'x', 'y', 'confidence', 'z', 'visibility', 'presence'].includes(k)) && text(p.name) && [p.x, p.y, p.confidence].every(Number.isFinite), 'invalid landmark'); for (const k of ['z', 'visibility', 'presence']) if (Object.hasOwn(p, k)) check(Number.isFinite(p[k]), 'invalid landmark number'); }
      break;
    case 'equipmentHeaders':
      check(Array.isArray(v) && v.length === 2, 'missing equipment pair');
      v.forEach((p, i) => {
        exact(p, ['role', 'mode', 'geometryIdentity', 'configIdentity'], 'equipment header');
        exact(p.configIdentity, ['schema', 'version', 'algorithm', 'value'], 'equipment config identity');
        const id = p.configIdentity;
        check(p.role === (i ? 'right_wrist' : 'left_wrist') && ['flow', 'boxing'].includes(p.mode) && p.geometryIdentity === (p.mode === 'flow' ? 'aerobeat/saber_capsule_v1' : 'aerobeat/glove_obb_v1') && id.schema === 'aerobeat/equipment_config_identity' && id.version === 1 && id.algorithm === 'sha256' && /^[0-9a-f]{64}$/u.test(id.value), 'invalid equipment identity');
      });
      check(v[0].mode === v[1].mode && v[0].configIdentity.value === v[1].configIdentity.value, 'equipment identities differ');
      break;
    case 'equipment':
      finiteRow(v, 17); ref(v[0], counts.equipmentHeaders, false);
      for (const start of [1, 9]) check(v[start + 3] > 0 && Math.abs(v.slice(start + 4, start + 8).reduce((sum, n) => sum + n * n, 0) - 1) <= 1e-12, 'invalid equipment scale/quaternion');
      break;
    case 'observations': finiteRow(v, 5); ['inputs', 'rawPoses', 'models', 'configurations'].forEach((t, i) => ref(v[i + 1], counts[t])); break;
    case 'ticks':
      finiteRow(v, 11); check(v[3] === 0 || v[3] === 1, 'invalid playing flag');
      ['inputs', 'equipment', 'rawPoses', 'models', 'configurations'].forEach((t, i) => ref(v[i + 4], counts[t])); ref(v[10], m.states.length, false); break;
    default: check(false, 'unknown movement table');
  }
}
async function camera(bytes) {
  const stream = Readable.from([bytes]).pipe(createGunzip());
  let pending = Buffer.alloc(0), header, footer = false, lastTick = -Infinity;
  const counts = Object.fromEntries(TABLES.map(t => [t, 0]));
  function line(bytes) {
    check(bytes.length <= MAX_MOVEMENT_LINE_BYTES, 'movement line exceeds reader bound');
    const e = json(new TextDecoder('utf-8', { fatal: true }).decode(bytes), '$movementNegativeZero');
    check(!footer, 'data follows footer');
    if (!header) {
      exact(e, ['type', 'format', 'version', 'header'], 'stream header');
      check(e.type === 'header' && e.format === 'aerobeat-movement-jsonl' && e.version === 1, 'unsupported movement stream');
      cameraHeader(e.header); header = e.header;
    } else if (e.type === 'row') {
      exact(e, ['type', 'table', 'index', 'row'], 'stream row');
      check(TABLES.includes(e.table) && e.index === counts[e.table], 'invalid row index');
      cameraRow(e.table, e.row, counts, header);
      if (e.table === 'ticks') { check(e.row[0] >= lastTick, 'tick timestamps roll backwards'); lastTick = e.row[0]; }
      counts[e.table]++;
    } else {
      exact(e, ['type', 'counts', 'complete'], 'footer'); exact(e.counts, TABLES, 'footer counts');
      check(e.type === 'footer' && e.complete === true && TABLES.every(t => e.counts[t] === counts[t] && header.movement.counts[t] === counts[t]), 'incomplete/mismatched footer'); footer = true;
    }
  }
  try {
    for await (const chunk of stream) {
      pending = Buffer.concat([pending, chunk]); let end;
      while ((end = pending.indexOf(10)) >= 0) { line(pending.subarray(0, end)); pending = pending.subarray(end + 1); }
      check(pending.length <= MAX_MOVEMENT_LINE_BYTES, 'movement line exceeds reader bound');
    }
    if (pending.length) line(pending);
  } finally { stream.destroy(); }
  check(header && footer, 'missing camera header/footer');
  check(['ticks', 'inputs', 'rawPoses', 'models', 'configurations'].every(t => counts[t] > 0) && header.movement.tickCount === counts.ticks && header.movement.measuredFrames === counts.rawPoses, 'missing/mismatched movement snapshots');
  return { format: 'aerobeat/play_movement_recording', schemaVersion: 2, inputKind: 'camera', header, counts };
}
function xr(compressed) {
  // The existing XR reader materializes the binary and defines no expanded-size
  // admission cap. Keep its behavior; the normal compressed upload cap applies.
  const bytes = gunzipSync(compressed);
  check(bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'ABXC' && bytes.readUInt32LE(4) === 1, 'unsupported XR binary');
  const size = bytes.readUInt32LE(8);
  check(size > 0 && 12 + size <= bytes.length, 'invalid XR header size');
  const h = json(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(12, 12 + size)), '$negativeZero');
  exact(h, ['format', 'version', 'capturedAt', 'finishedAt', 'complete', 'finalState', 'build', 'map', 'purpose', 'inputKind', 'coordinator', 'settings', 'coordinateSpace', 'notes', 'coordinatorGeneration', 'preamble', 'calls', 'strings', 'objects', 'tables', 'summary', 'final'], 'XR capture');
  check(record(h) && h.format === 'aerobeat-xr-capture' && h.version === 1 && h.complete === true && h.finalState === 'completed' && h.final?.state === 'completed' && h.purpose === 'play' && h.inputKind === 'xr', 'requires completed XR Play capture');
  check((h.settings === null || record(h.settings)) && record(h.preamble) && Array.isArray(h.preamble.content) && Array.isArray(h.objects) && Array.isArray(h.strings) && h.strings.every(s => typeof s === 'string') && Array.isArray(h.calls) && record(h.tables), 'missing XR configuration/object tables');
  exact(h.preamble, ['content', 'tuning', 'lease'], 'XR preamble');
  exact(h.summary, ['xrFrames', 'advances', 'calls', 'judgements'], 'XR summary');
  exact(h.final, ['state', 'judgements', 'scorePartitions', 'obstacleOutcomes', 'hazardOutcomes', 'at'], 'XR final');
  for (const call of h.calls) exact(call, ['at', 'name', 'args', 'threw'], 'XR call');
  for (const call of h.preamble.content) exact(call, ['name', 'args'], 'XR content call');
  exact(h.tables, ['xr', 'advances'], 'XR tables');
  let offset = Math.ceil((12 + size) / 8) * 8;
  const specs = [['xr', XR_FRAME_COLUMNS], ['advances', XR_ADVANCE_COLUMNS]], tables = {};
  for (const [name, expected] of specs) {
    const spec = h.tables[name]; exact(spec, ['columns', 'rows'], 'XR table'); columns(spec.columns, expected);
    check(Number.isSafeInteger(spec.rows) && spec.rows > 0, 'missing XR numeric rows');
    const length = spec.rows * expected.length * 8;
    check(Number.isSafeInteger(length) && offset + length <= bytes.length, 'truncated XR table');
    tables[name] = { offset, width: expected.length }; offset += length;
  }
  check(offset === bytes.length, 'unexpected trailing XR bytes');
  const get = (name, r, c) => bytes.readDoubleLE(tables[name].offset + (r * tables[name].width + c) * 8);
  for (const [name, cols] of specs) for (let r = 0; r < h.tables[name].rows; r++) for (let c = 0; c < cols.length; c++) check(![Infinity, -Infinity].includes(get(name, r, c)), 'infinite XR number');
  for (let r = 0; r < h.tables.xr.rows; r++) {
    const at = c => get('xr', r, c);
    check(Number.isFinite(at(0)), 'invalid XR time');
    for (const c of [2, 4, 13]) check(at(c) === 0 || at(c) === 1, 'invalid XR boolean');
    check([0, 1].includes(at(3)) && [0, 1, 2].includes(at(5)) && [0, 1, 2].includes(at(14)) && [0, 1, 2].includes(at(15)), 'invalid XR enum');
    for (const c of [7, 8]) ref(at(c), h.strings.length, false);
    for (const c of [9, 10]) ref(at(c), h.objects.length);
    ref(at(11), h.objects.length, false);
    for (const start of [16, 23, 30, 37, 44]) {
      const p = Array.from({ length: 7 }, (_, i) => at(start + i));
      check(p.every(Number.isNaN) || p.every(Number.isFinite), 'partial XR pose');
    }
  }
  for (let r = 0; r < h.tables.advances.rows; r++) {
    const at = c => get('advances', r, c); check(Number.isFinite(at(0)), 'invalid advance time');
    for (const c of [6, 8]) ref(at(c), h.tables.xr.rows);
    for (const c of [7, 9, 10, 11, 12]) ref(at(c), h.objects.length);
    ref(at(15), h.strings.length, false);
  }
  return { format: 'aerobeat-xr-capture', schemaVersion: 1, inputKind: 'xr', header: h, counts: { xr: h.tables.xr.rows, advances: h.tables.advances.rows } };
}

/** Validate actual gzip bytes; return original source header/config, not rewritten data.
 * Camera admission is incremental with the assembly's per-record bound, not a
 * total expanded-size/frame-count gate. XR follows its existing contiguous
 * binary reader without an additional expanded-size gate. Errors use invalid_request.
 */
export async function validateGhostBytes(bytes, { format, schemaVersion } = {}) {
  try {
    check(Object.hasOwn(GHOST_FORMATS, format) && GHOST_FORMATS[format] === schemaVersion, 'unsupported format/schemaVersion');
    if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes);
    check(bytes instanceof Uint8Array && bytes.byteLength > 0 && bytes.byteLength <= MAX_GHOST_BYTES, 'invalid compressed upload size');
    check(bytes[0] === 0x1f && bytes[1] === 0x8b, 'expected gzip recording');
    return format === 'aerobeat/play_movement_recording' ? await camera(bytes) : xr(bytes);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw new ServiceError('invalid_request', `Ghost recording: ${error.message}`);
  }
}
