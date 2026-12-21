import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import {createServingVerifier, readActiveFamily} from './verify-serving.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const api = 'https://api.aerobeat-workouts.com/v1';
const root = `${api}/maps/beatsaver/570`;
const sourceVersionHash = 'a'.repeat(40);

// Model the required read-only response; the recovered deployment lacks the
// version and cover links on lookup, and the 128px route (negative tests below).
function fixture(change = () => {}) {
  const covers = {}, coverVariants = {}, blobs = new Map(), replies = new Map();
  const calls = [], pauses = [];
  for (const size of [128, 256, 512]) {
    const bytes = Buffer.alloc(112);
    Buffer.from('ab4b5458203230bb0d0a1a0a', 'hex').copy(bytes);
    bytes.writeUInt32LE(size, 20);
    bytes.writeUInt32LE(size, 24);
    bytes.writeUInt32LE(1, 36);
    bytes.writeUInt32LE(1, 40);
    bytes.writeBigUInt64LE(104n, 80);
    bytes.writeBigUInt64LE(8n, 88);
    const url = `${api}/song-covers/beatsaver/570-${sourceVersionHash}.${size}.ktx2`;
    covers[`ktx${size}`] = sha(bytes);
    coverVariants[`ktx${size}`] = url;
    replies.set(url, {bytes, type: 'image/ktx2'});
  }
  function add(profile, parent) {
    const query = '?readOnly=1' + (profile ? `&musicalVariants=${encodeURIComponent(JSON.stringify(profile))}` : '');
    const chartKey = sha(query);
    const record = {provider: 'beatsaver', mapId: '570', inputDigest: sha('zip'), sourceVersionHash,
      chartKey, packageBlobKey: `${chartKey}.json.gz`, bsgenVersion: '1.5.3', converterVersion: '2',
      recipe: {musicalVariants: profile}, selectedMusicalProfile: profile,
      ...(parent && {variantHeuristicVersion: '1.2.8', baseChartKey: parent.chartKey, basePackageSha256: parent.packageSha256})};
    const bundle = {schema: 'aerobeat/generated-converted-charts', version: 1, converterVersion: '2',
      bsgenVersion: record.bsgenVersion, variantHeuristicVersion: record.variantHeuristicVersion,
      audioManifest: {musicalAnalysis: {algorithmVersion: '1.0.0'}, verify: {kind: 'sha256', sha256: sha('song')},
        source: {provider: 'beatsaver', mapId: '570', sourceVersionHash, archiveSha256: record.inputDigest,
          serverDelivered: false, entry: 'song.ogg', sourceDownloadUrl: 'https://example.org/map.zip'}},
      packages: ['Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus'].map(packageId => ({difficulty: packageId,
        packageId, packageHash: sha(packageId), package: {packageId, charts: [{beats: [{start: 1}]}]}}))};
    const compressed = gzipSync(JSON.stringify(bundle));
    record.packageSha256 = sha(compressed);
    blobs.set(record.packageBlobKey, compressed);
    const body = {cache: 'hit', provider: 'beatsaver', mapId: '570', sourceVersionHash, chartKey,
      bsgenVersion: record.bsgenVersion, packageSha256: record.packageSha256, selectedMusicalProfile: profile,
      laneChangesAvailable: true, kneeStrikesAvailable: true, modeSwitchesAvailable: true, coverVariants};
    replies.set(root + query, {body});
    for (const entry of bundle.packages) entry.scoreMetadata = {points: 12};
    replies.set(`${root}/package${query}`, {body: bundle});
    return record;
  }
  const base = add(), selected = [];
  for (const mode of ['flow', 'boxing', 'mixed']) for (const lane of ['off', '90', '360']) {
    for (const knees of [false, true]) selected.push(add({profile: 'selected-v1', mode, lane, knees}, base));
  }
  const fetchImpl = async (url, options) => {
    calls.push({url, options});
    const reply = replies.get(url);
    change(reply, calls.length);
    const bytes = reply.bytes ?? JSON.stringify(reply.body);
    return new Response(bytes, {status: reply.status ?? 200, headers: {'content-type': reply.type ?? 'application/json',
      'x-aerobeat-sha256': reply.digest ?? sha(bytes)}});
  };
  const input = {base, selected, covers, getBlob: key => blobs.get(key)};
  const options = {fetchImpl, sleep: ms => pauses.push(ms), intervalMs: 250, noRepairQuery: {readOnly: '1'}};
  return {input, calls, pauses, options, coverVariants, verify: createServingVerifier({...options, readOnlyConfirmed: true})};
}

test('19 exact lookups and matching packages, then three returned version-bound textures', async () => {
  const {verify, input, calls, pauses} = fixture();
  assert.deepEqual(await verify(input), {ok: true, lookups: 19, packages: 19, covers: 3});
  assert.equal(new Set(calls.map(c => c.url)).size, 41);
  assert.ok(calls.every(c => c.options.method === 'GET' && c.options.redirect === 'error'));
  assert.deepEqual(pauses, Array(40).fill(250));
});

test('read back all 19 current pointers and require version-bound job textures before serving', async () => {
  const {input, verify, calls} = fixture();
  const active = new Map();
  for (const record of [input.base, ...input.selected]) {
    record.recipe.musicalAnalysisVersion = '1.0.0';
    record.difficulties = ['Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus'];
    active.set(record.chartKey, structuredClone(record));
  }
  const out = {record: input.base, selected: input.selected, covers: [128, 256, 512].map(size => ({
    key: `playlist-covers/570-${sourceVersionHash}.${size}.ktx2`, bytes: 112, contentType: 'image/ktx2',
    width: size, height: size, sha256: input.covers[`ktx${size}`],
  }))};
  const read = () => readActiveFamily(out, {getChart: key => active.get(key)}, {get: input.getBlob});
  const last = active.get(input.selected.at(-1).chartKey);
  last.packageSha256 = sha('old');
  await assert.rejects(read, /inactive_pointer/);
  last.packageSha256 = input.selected.at(-1).packageSha256;
  const first = out.covers.shift();
  await assert.rejects(read, /cover_binding/);
  assert.equal(calls.length, 0);
  out.covers.push(first);
  assert.equal((await verify(await read())).ok, true);
  assert.equal(calls.length, 41);
});

test('no GET before read-only confirmation or for incomplete selection families', async () => {
  const {verify, input, calls, options} = fixture();
  assert.equal((await createServingVerifier(options)(input)).reason, 'read_only_route_unconfirmed');
  const unpinned = createServingVerifier({...options, readOnlyConfirmed: true, noRepairQuery: undefined});
  assert.equal((await unpinned(input)).reason, 'missing_no_repair_mode');
  input.selected[17] = input.selected[0];
  assert.equal((await verify(input)).ok, false);
  assert.equal(calls.length, 0);
});

test('accept switched discovery links with version binding via packages and pin both GET kinds', async () => {
  const {verify, input, coverVariants, calls} = fixture((reply, n) => {
    if (n <= 19) {
      delete reply.body.sourceVersionHash;
      if (n > 1) delete reply.body.coverVariants;
    }
  });
  assert.equal((await verify({...input, coverVariants})).ok, true);
  assert.ok(calls.slice(0, 38).every(c => new URL(c.url).searchParams.get('readOnly') === '1'));
  assert.deepEqual(calls.slice(38).map(c => c.url), Object.values(coverVariants));
});

for (const [reason, at, change] of [
  ['lookup_binding', 1, r => { r.body.sourceVersionHash = 'b'.repeat(40); }],
  ['cover_url_binding', 1, r => { delete r.body.coverVariants.ktx128; }],
  ['cover_url_binding', 1, r => { r.body.coverVariants.ktx128 = `${root}/package`; }],
  ['http_429', 2, r => { r.status = 429; }],
  ['lookup_binding', 2, r => { r.body.selectedMusicalProfile = undefined; }],
  ['unavailable_selection', 3, r => { r.body.kneeStrikesAvailable = false; }],
  ['response_digest', 20, r => { r.digest = sha('stale'); }],
  ['package_binding', 20, r => { r.body.audioManifest.source.sourceVersionHash = 'b'.repeat(40); }],
  ['levels', 21, r => { r.body.packages.pop(); }],
  ['package_content', 38, r => { r.body.packages[4].package.charts[0].beats[0].start++; }],
  ['cover_digest', 41, r => { r.bytes[104]++; }],
]) test(`reject ${reason} on GET ${at} without retry`, async () => {
  const {verify, input, calls} = fixture((reply, n) => { if (n === at) change(reply); });
  const result = await verify(input);
  assert.equal(result.ok, false);
  assert.equal(result.reason, reason);
  assert.equal(calls.length, at);
});

test('share pacing across songs and never expose raw errors', async () => {
  const {verify, input, calls, pauses} = fixture(() => { throw Error('private URL'); });
  const failed = {ok: false, stage: 'lookup.base', reason: 'read_or_decode_failed'};
  assert.deepEqual(await Promise.all([verify(input), verify(input)]), [failed, failed]);
  assert.equal(calls.length, 2);
  assert.deepEqual(pauses, [250]);
});
