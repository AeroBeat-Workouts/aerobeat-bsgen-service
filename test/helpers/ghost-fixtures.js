// Synthetic numeric fixtures matching assembly's gzip writers; no user captures.
import { gzipSync } from 'node:zlib';
import { XR_FRAME_COLUMNS, XR_ADVANCE_COLUMNS } from '../../src/domain/ghost-format.js';
export const CAMERA_FORMAT = { format: 'aerobeat/play_movement_recording', schemaVersion: 2 };
export const XR_FORMAT = { format: 'aerobeat-xr-capture', schemaVersion: 1 };
const root = () => ({ schema: 'aerobeat/ab_judgement_capture', version: 2, capturedAt: '2026-12-03T00:00:00Z', build: {}, song: { packageId: 'synthetic-song' }, run: { purpose: 'play', state: 'completed' }, options: {}, summary: {}, judgements: [], movement: null });
export function cameraGhostEvents() {
  const calibration = { schema: 'aerobeat/calibration_model', version: 1, grid: {}, subgrid: {}, interpretation: {}, bounds: null, normalizedNoseBaseline: null };
  const header = root(), initial = root(); initial.run.state = 'calibrating';
  const metadata = { capture: initial, configuration: { synthetic: true }, equipment: {}, equipmentIdentity: {}, initialCalibrationModel: calibration };
  const rows = {
    inputs: [{ schema: 'aerobeat/body_grid_service_snapshot', version: 1, calibration: {}, tracking: {}, anchors: [], entries: [] }],
    rawPoses: [{ sourceId: 'synthetic-camera', timestampMs: 10, mirrored: false, landmarks: [{ name: 'nose', x: .5, y: .4, confidence: 1 }] }],
    models: [calibration], configurations: [{ synthetic: true }], equipmentHeaders: [], equipment: [], observations: [[10, 0, 0, 0, 0]],
    ticks: [[10, .01, 1, 1, 0, -1, 0, 0, 0, 1000, 0]], metadata: [metadata], states: ['playing']
  };
  const counts = Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.length]));
  header.movement = {
    schema: CAMERA_FORMAT.format, version: 2, coordinateSpaces: { raw: 'camera_preview_top_left', calibrated: 'athlete_top_left', equipment: 'judge_world' },
    tickFields: ['timestampMs', 'audioContextSeconds', 'audioPositionSeconds', 'audioPlaying', 'inputIndex', 'equipmentIndex', 'rawPoseIndex', 'modelIndex', 'configurationIndex', 'renderTimelineMs', 'stateIndex'],
    observationFields: ['timestampMs', 'inputIndex', 'rawPoseIndex', 'modelIndex', 'configurationIndex'], equipmentValueFields: ['x', 'y', 'z', 'scale', 'qx', 'qy', 'qz', 'qw'],
    status: 'completed', reason: null, complete: true, finalSessionState: 'completed', tickCount: 1, measuredFrames: 1,
    estimatedBytes: 1000, pendingBytes: 0, pendingHighWaterBytes: 1000, storedBytes: 500, metadata, states: rows.states, counts
  };
  return [{ type: 'header', format: 'aerobeat-movement-jsonl', version: 1, header }, ...Object.entries(rows).flatMap(([table, values]) => values.map((row, index) => ({ type: 'row', table, index, row }))), { type: 'footer', counts, complete: true }];
}
export const gzipCameraEvents = events => gzipSync(events.map(e => JSON.stringify(e)).join('\n') + '\n');
export const cameraGhostBytes = () => gzipCameraEvents(cameraGhostEvents());
export function xrGhostParts() {
  const header = {
    format: XR_FORMAT.format, version: 1, complete: true, finalState: 'completed', purpose: 'play', inputKind: 'xr',
    capturedAt: '2026-12-03T00:00:00Z', finishedAt: '2026-12-03T00:00:01Z', build: {}, map: { packageId: 'synthetic-song' },
    coordinator: { sessionId: 'synthetic', instanceId: 'synthetic' }, coordinatorGeneration: 1,
    coordinateSpace: 'WebXR local-floor reference space, metres; +X right, +Y up, -Z forward; quaternions x,y,z,w',
    notes: 'Synthetic numeric fixture',
    settings: { synthetic: true }, preamble: { content: [], tuning: null, lease: null }, calls: [],
    strings: ['synthetic-xr', 'calibration-1', 'completed'], objects: [{ calibration: 'synthetic' }, { config: 'synthetic' }],
    tables: { xr: { columns: XR_FRAME_COLUMNS, rows: 1 }, advances: { columns: XR_ADVANCE_COLUMNS, rows: 1 } },
    summary: { xrFrames: 1, advances: 1, calls: 0, judgements: 0 }, final: { state: 'completed', judgements: [], scorePartitions: [], obstacleOutcomes: [], hazardOutcomes: [], at: '2026-12-03T00:00:01Z' }
  };
  const frame = Array(XR_FRAME_COLUMNS.length).fill(NaN);
  frame.splice(0, 16, 10, 1000, 1, 0, 0, 2, 1, 0, 1, 0, -1, 1, NaN, 1, 1, 1);
  for (const start of [16, 23, 30]) frame.splice(start, 7, 0, 1.5, 0, 0, 0, 0, 1);
  const advance = [10, .01, 1, 2, .5, 1, 0, -1, 0, -1, -1, -1, -1, 0, 0, 2];
  return { header, frames: [frame], advances: [advance] };
}
export function gzipXrParts({ header, frames, advances }) {
  const h = Buffer.from(JSON.stringify(header)), prefix = Buffer.alloc(12);
  prefix.write('ABXC'); prefix.writeUInt32LE(1, 4); prefix.writeUInt32LE(h.length, 8);
  const pad = Buffer.alloc((8 - ((12 + h.length) % 8)) % 8);
  const rows = [...frames, ...advances].flat(), binary = Buffer.alloc(rows.length * 8);
  rows.forEach((v, i) => binary.writeDoubleLE(v, i * 8));
  return gzipSync(Buffer.concat([prefix, h, pad, binary]));
}
export const xrGhostBytes = () => gzipXrParts(xrGhostParts());
