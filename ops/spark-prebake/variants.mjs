// Installed beside idle.py on Spark. The writer is isolated from base generation.
import { readFileSync } from 'node:fs';
import { pinnedCatalog } from './pinned-catalog.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createAwsStores } from './src/aerobeat-vendor-aws/src/index.js';
import { bakeStoredVariant, variantHeuristicVersion } from './writer-9101214/service/src/pipeline/bake-stored-variant.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const { converter, pins } = JSON.parse(readFileSync(root + 'writer-9101214/pins.json'));
const { catalog, blobs, takedowns } = await createAwsStores({ bucket: 'aerobeat-charts-843645575621',
  tables: { catalog: 'aerobeat-catalog', queue: 'aerobeat-queue', takedowns: 'aerobeat-takedowns' }, ensure: false });

export function idle() {
  execFileSync('/usr/bin/python3', [root + 'idle.py'], { timeout: 15000 });
}

export async function bake({ mapId, chartKey, packageSha256 }, { selection, chartKey: expected }) {
  return bakeStoredVariant({ converter, chartKey, packageSha256, selection, blobs,
    catalog: await pinnedCatalog(catalog, takedowns, mapId, expected) });
}

if (process.argv[2] === '--daily') {
  for (const pin of pins) for (const target of pin.targets) {
    const { mode, knees, lane } = target.selection;
    if (mode !== 'mixed' || knees !== false || !['90', '360'].includes(lane)) throw Error('Unexpected Daily selector');
    idle();
    const before = await catalog.getChart(target.chartKey);
    if ((before?.packageSha256 ?? null) === target.existing) await bake(pin, target);
    const row = await catalog.getChart(target.chartKey);
    if (row?.baseChartKey !== pin.chartKey || row.basePackageSha256 !== pin.packageSha256 ||
        row.variantHeuristicVersion !== variantHeuristicVersion) throw Error('Unexpected Daily parent or version');
    const bytes = await blobs.get(row.packageBlobKey);
    const bundle = JSON.parse(gunzipSync(bytes));
    if (createHash('sha256').update(bytes).digest('hex') !== row.packageSha256 || !bundle.packages.length ||
        !bundle.packages.every(p => p.variantHeuristicVersion === variantHeuristicVersion && p.bsgenVersion === row.bsgenVersion)) {
      throw Error('Daily package verification failed');
    }
    console.log(JSON.stringify({ mapId: pin.mapId, lane, chartKey: row.chartKey, sha: row.packageSha256,
      packages: bundle.packages.length, heuristic: variantHeuristicVersion, bsgen: row.bsgenVersion }));
  }
}
