// node ops/potd/check-candidate.mjs EXPORT_DIR [YYYY-MM-DD ...] > results.jsonl
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { deepStrictEqual } from 'node:assert';
import { gate } from './gate.mjs';
import { addCalendar } from './coverage.mjs';
const [dir, ...dates] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(join(dir, file), 'utf8'));
const table = JSON.parse(readFileSync(new URL('./coverage.json',import.meta.url)));
const actual = { playlists: [] };
addCalendar(actual, read('calendar.json'));
deepStrictEqual(actual.playlists, table.playlists, 'candidate schedule differs from coverage');
if (dates.length) table.playlists = dates.map(date => {
  const p = table.playlists.find(p => p.date === date);
  if (!p) throw Error(`Unknown date ${date}`);
  return p;
});
const byMap = read('byMap.json');
const {held, excluded} = read('excluded.json');
const forbidden = new Set([...held,...excluded].map(id=>id.toLowerCase()));
// Local candidates never supply S3 keys. An existing selector must not be shadowed.
const local = new Map();
const overlay = process.env.POTD_OVERLAY;
if (overlay) for (const id of readdirSync(overlay)) {
  if (!table.playlists.some(p=>p.mapIds.includes(id)) || forbidden.has(id)) continue;
  const out = join(overlay,id,'out');
  const base = JSON.parse(readFileSync(join(out,'base.json')));
  for (const file of readdirSync(out).filter(f=>f.endsWith('.json') && f !== 'base.json')) {
    const r = JSON.parse(readFileSync(join(out,file)));
    if (file !== `${r.chartKey}.json` || r.provider !== 'beatsaver' || r.mapId !== id || base.mapId !== id ||
        r.variantHeuristicVersion !== '1.2.6' || r.baseChartKey !== base.chartKey || r.basePackageSha256 !== base.packageSha256 || !r.selectedMusicalProfile) throw Error(`invalid overlay for ${id}`);
    local.set(r,join(out,`${r.chartKey}.gz`));
  }
}
const {S3Client, GetObjectCommand} = createRequire(new URL('../../../aerobeat-vendor-aws/package.json',import.meta.url))('@aws-sdk/client-s3');
const client = new S3Client({region:'us-east-1',maxAttempts:1});
const results = await gate(table, {
  selections(id) {
    if (forbidden.has(id.toLowerCase())) throw Error('held');
    const exported = (byMap[id.toLowerCase()] ?? []).filter(r => r.provider === 'beatsaver' && r.variantHeuristicVersion === '1.2.5' && r.selectedMusicalProfile);
    return exported.concat([...local.keys()].filter(r=>r.mapId === id));
  },
  async readBytes(row) {
    const Key = row.packageBlobKey;
    if (!/^[a-f0-9]{64}$/.test(row.chartKey) || !/^[a-f0-9]{64}$/.test(row.packageSha256) || Key !== `converted/${row.chartKey}/${row.packageSha256}.json.gz`) throw Error('invalid exported key');
    if (local.has(row)) return readFileSync(local.get(row));
    const {Body} = await client.send(new GetObjectCommand({Bucket:'aerobeat-charts-843645575621',Key}));
    return Body.transformToByteArray();
  },
  onResult: result => console.log(JSON.stringify({...result,checkedAt:new Date().toISOString()}))
});
client.destroy();
const passed = results.filter(r=>r.ok).length;
console.error(`${passed}/${results.length} slots passed`);
if (passed !== results.length) process.exitCode=1;
