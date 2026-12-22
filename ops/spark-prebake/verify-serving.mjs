import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {isDeepStrictEqual as same} from 'node:util';
import {gunzipSync} from 'node:zlib';

const api = 'https://api.aerobeat-workouts.com/v1';
const sizes = [128, 256, 512];
const levels = ['Easy', 'Expert', 'ExpertPlus', 'Hard', 'Normal'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
class Failure extends Error {}
function check(ok, reason) {
  if (!ok) throw new Failure(reason);
}

// Inputs are the verified, active catalog records and version-specific cover digests.
function family(base, selected, covers) {
  check(/^[a-f0-9]{1,16}$/.test(base.mapId) && /^[a-f0-9]{40}$/.test(base.sourceVersionHash) &&
    digest(base.inputDigest) && base.bsgenVersion && base.converterVersion && !base.recipe.musicalVariants &&
    !base.selectedMusicalProfile && selected.length === 18, 'invalid_family');
  const keys = new Set(), profiles = new Set();
  for (const record of [base, ...selected]) {
    check(record.provider === 'beatsaver' && record.mapId === base.mapId && record.inputDigest === base.inputDigest &&
      record.sourceVersionHash === base.sourceVersionHash && record.bsgenVersion === base.bsgenVersion &&
      record.converterVersion === base.converterVersion && digest(record.chartKey) && !keys.has(record.chartKey) &&
      record.packageBlobKey && digest(record.packageSha256), 'record_binding');
    keys.add(record.chartKey);
    if (record === base) continue;
    const {mode, lane, knees} = record.recipe.musicalVariants;
    const profile = {profile: 'selected-v1', mode, lane, knees};
    check(['boxing', 'flow', 'mixed'].includes(mode) && ['off', '90', '360'].includes(lane) &&
      typeof knees === 'boolean' && same(record.recipe.musicalVariants, profile) &&
      same(record.selectedMusicalProfile, profile) && record.baseChartKey === base.chartKey &&
      record.basePackageSha256 === base.packageSha256 && record.variantHeuristicVersion, 'selection_binding');
    profiles.add(JSON.stringify(profile));
  }
  check(profiles.size === 18, 'duplicate_selection');
  for (const size of sizes) check(digest(covers[`ktx${size}`]), 'missing_cover_digest');
}

// The worker's returned records describe intended writes. Only a fresh catalog
// read proves the active pointers match. Covers were read back by ensureSongCovers.
export async function readActiveFamily(out, catalog, blobs) {
  check(out.selected?.length === 18 && Array.isArray(out.covers), 'incomplete_job');
  const records = [];
  for (const expected of [out.record, ...out.selected]) {
    const active = await catalog.getChart(expected.chartKey);
    check(active?.chartKey === expected.chartKey && active.packageSha256 === expected.packageSha256 &&
      active.packageBlobKey === expected.packageBlobKey && active.variantHeuristicVersion === expected.variantHeuristicVersion &&
      same(active.difficulties?.slice().sort(), levels) &&
      active.recipe?.musicalAnalysisVersion === '1.0.0', 'inactive_pointer');
    records.push(active);
  }
  const [base, ...selected] = records;
  const covers = {};
  for (const size of sizes) {
    const key = `playlist-covers/${base.mapId}-${base.sourceVersionHash}.${size}.ktx2`;
    const cover = out.covers.find(c => c.key === key);
    check(cover?.width === size && cover.height === size && cover.contentType === 'image/ktx2' && cover.bytes > 104, 'cover_binding');
    covers[`ktx${size}`] = cover.sha256;
  }
  family(base, selected, covers);
  return {base, selected, covers, getBlob: key => blobs.get(key)};
}

function lookup(body, record) {
  const profile = record.selectedMusicalProfile;
  check(body.cache === 'hit' && body.provider === 'beatsaver' && body.mapId === record.mapId &&
    body.chartKey === record.chartKey && body.packageSha256 === record.packageSha256 &&
    body.bsgenVersion === record.bsgenVersion &&
    (body.sourceVersionHash === undefined || body.sourceVersionHash === record.sourceVersionHash) &&
    same(body.selectedMusicalProfile, profile) && !body.chartFallback && !body.message, 'lookup_binding');
  if (profile) check((profile.lane === 'off' || body.laneChangesAvailable === true) &&
    (!profile.knees || body.kneeStrikesAvailable === true) &&
    (profile.mode !== 'mixed' || body.modeSwitchesAvailable === true), 'unavailable_selection');
}

function verifyPackage(bytes, headers, stored, record) {
  // The lookup digest covers the compressed object. The response header instead
  // covers the plain JSON, optionally enriched with per-level cached scores.
  check(headers.get('x-aerobeat-sha256') === sha(bytes), 'response_digest');
  check(sha(stored) === record.packageSha256, 'stored_digest');
  const expected = JSON.parse(gunzipSync(stored));
  const bundle = JSON.parse(bytes);
  const {source, verify, musicalAnalysis} = bundle.audioManifest;
  check(bundle.schema === 'aerobeat/generated-converted-charts' && bundle.version === 1 &&
    !bundle.chartFallback && bundle.chartOrigin !== 'beatsaver' && bundle.converterVersion === record.converterVersion &&
    (!record.selectedMusicalProfile || (bundle.bsgenVersion === record.bsgenVersion &&
      bundle.variantHeuristicVersion === record.variantHeuristicVersion)) &&
    musicalAnalysis.algorithmVersion === '1.0.0' && source.provider === 'beatsaver' && source.mapId === record.mapId &&
    source.sourceVersionHash === record.sourceVersionHash && source.archiveSha256 === record.inputDigest &&
    source.serverDelivered === false && source.entry && source.sourceDownloadUrl?.startsWith('https://') &&
    verify.kind === 'sha256' && digest(verify.sha256), 'package_binding');
  check(same(bundle.packages.map(p => p.difficulty).sort(), levels), 'levels');
  for (const [index, entry] of bundle.packages.entries()) {
    check(entry.packageId && entry.packageId === entry.package.packageId && entry.packageHash &&
      entry.package.charts.length && entry.package.charts.every(chart => Array.isArray(chart.beats) && chart.beats.length), 'empty_chart');
    if (!Object.hasOwn(expected.packages[index], 'scoreMetadata')) delete entry.scoreMetadata;
  }
  check(same(bundle, expected), 'package_content');
}

function verifyTexture(bytes, size, expected) {
  check(sha(bytes) === expected, 'cover_digest');
  check(bytes.length > 104 && bytes.subarray(0, 12).toString('hex') === 'ab4b5458203230bb0d0a1a0a' &&
    bytes.readUInt32LE(20) === size && bytes.readUInt32LE(24) === size && bytes.readUInt32LE(36) === 1 &&
    bytes.readUInt32LE(40) > 0 && bytes.readBigUInt64LE(80) >= 104n && bytes.readBigUInt64LE(88) > 0n &&
    bytes.readBigUInt64LE(80) + bytes.readBigUInt64LE(88) <= BigInt(bytes.length), 'invalid_ktx2');
}

// Share one verifier across songs. Supply the API owner's pinned no-repair
// query only after confirming deployment. Older GETs can repair audio on hit.
// Entitled requests use a caller-supplied fetch; credentials stay out of URLs.
export function createServingVerifier({readOnlyConfirmed = false, noRepairQuery, fetchImpl = fetch, intervalMs = 1000, sleep = delay} = {}) {
  check(Number.isSafeInteger(intervalMs) && intervalMs > 0 && intervalMs <= 2147483647, 'invalid_interval');
  let tail = Promise.resolve(), started = false;
  async function get(url, type) {
    if (started) await sleep(intervalMs);
    started = true;
    const response = await fetchImpl(url, {method: 'GET', redirect: 'error', signal: AbortSignal.timeout(30000)});
    check(response.status === 200, `http_${response.status}`);
    check(response.headers.get('content-type')?.split(';')[0] === type, 'content_type');
    return {headers: response.headers, bytes: Buffer.from(await response.arrayBuffer())};
  }
  async function run(input) {
    let stage = 'preflight';
    try {
      check(readOnlyConfirmed === true, 'read_only_route_unconfirmed');
      const mode = new URLSearchParams(noRepairQuery);
      check(mode.toString() === 'readOnly=1', 'missing_no_repair_mode');
      const {base, selected, covers, getBlob} = input;
      check(typeof getBlob === 'function', 'missing_blob_reader');
      family(base, selected, covers);
      const root = `${api}/maps/beatsaver/${base.mapId}`;
      const records = [base, ...selected].map(record => {
        const profile = record.selectedMusicalProfile;
        const params = new URLSearchParams(mode);
        if (profile) params.set('musicalVariants', JSON.stringify(profile));
        const query = `?${params}`;
        return {record, query, label: profile ? `${profile.mode}.${profile.lane}.${Number(profile.knees)}` : 'base'};
      });
      let urls;
      for (const {record, query, label} of records) {
        stage = `lookup.${label}`;
        const body = JSON.parse((await get(root + query, 'application/json')).bytes);
        lookup(body, record);
        if (record === base) {
          // Only the active base lookup can prove that the URLs are advertised.
          urls = body.coverVariants;
          for (const size of sizes) check(urls?.[`ktx${size}`] ===
            `${api}/song-covers/beatsaver/${base.mapId}-${base.sourceVersionHash}.${size}.ktx2`, 'cover_url_binding');
        }
      }
      for (const {record, query, label} of records) {
        stage = `package.${label}`;
        const {bytes, headers} = await get(`${root}/package${query}`, 'application/json');
        verifyPackage(bytes, headers, await getBlob(record.packageBlobKey), record);
      }
      for (const size of sizes) {
        stage = `cover.${size}`;
        const key = `ktx${size}`;
        verifyTexture((await get(urls[key], 'image/ktx2')).bytes, size, covers[key]);
      }
      return {ok: true, lookups: 19, packages: 19, covers: 3};
    } catch (error) {
      return {ok: false, stage, reason: error instanceof Failure ? error.message : 'read_or_decode_failed'};
    }
  }
  return input => (tail = tail.then(() => run(input)));
}
