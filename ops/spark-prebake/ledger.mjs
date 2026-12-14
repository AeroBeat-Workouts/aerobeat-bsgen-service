// Run with AWS_PROFILE=aerobeat from the directory containing both ID lists.
import { readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import * as recipe from '../../src/pipeline/bake-stored-variant.js';
import { variantProgress } from './variant-progress.mjs';

function ids(text) {
  const values = text.split('\n').map(line => line.trim().toLowerCase()).filter(Boolean);
  if (values.some(id => !/^[a-f0-9]+$/.test(id))) throw new Error('Expected one hexadecimal BeatSaver ID per line');
  return new Set(values);
}

export async function buildLedger(inventory, popular, scan) {
  const eligible = ids(inventory);
  const ranked = [...ids(popular)].filter(id => eligible.has(id));
  const statuses = Object.fromEntries([...ranked, ...eligible].map(id => [id, 'missing']));
  const variantsPending = {};
  const progress = variantProgress(recipe);
  let heldBaseIdentity;
  // Apply success over any job history, and current takedowns over everything.
  for (const table of ['queue', 'catalog', 'takedowns']) {
    const queue = table === 'queue';
    const stones = table === 'takedowns';
    let cursor;
    do {
      const page = await scan({
        TableName: `aerobeat-${table}`, Limit: 100, ExclusiveStartKey: cursor,
        ConsistentRead: stones,
        FilterExpression: '#provider = :provider' + (stones ? ' AND sk = :stone' : ''),
        ExpressionAttributeNames: { '#provider': 'provider', ...(queue && { '#state': 'state' }) },
        ExpressionAttributeValues: { ':provider': 'beatsaver', ...(stones && { ':stone': 'tombstone' }) },
        ProjectionExpression: queue ? 'mapId, #state' : stones ? 'mapId' :
          'mapId, chartKey, packageSha256, createdAt, bsgenVersion, recipe.musicalAnalysisVersion, recipe.musicalVariants, selectedMusicalProfile, variantHeuristicVersion, baseChartKey, basePackageSha256',
      });
      for (const row of page.Items ?? []) {
        const id = row.mapId?.toLowerCase();
        if (!eligible.has(id)) continue;
        if (stones) {
          statuses[id] = 'takedown';
          delete variantsPending[id];
        } else if (!queue) {
          statuses[id] = 'ready';
          if (row.selectedMusicalProfile || row.recipe?.musicalVariants?.profile === 'selected-v1') {
            progress.observe(id, row);
            continue;
          }
          // 26gnh: preserve the held base's exact spelling without changing normalized pins.
          if (id === '32b4b' && row.chartKey === '1b9c493ddcf34f05975b0d4fd05aba36a5590abc2a262bfac9ad5a5cf760f39d') {
            heldBaseIdentity = { mapId: row.mapId, chartKey: row.chartKey };
          }
          if (row.recipe?.musicalAnalysisVersion === '1.0.0' && row.chartKey && row.packageSha256 &&
              (!variantsPending[id] || row.createdAt > variantsPending[id].createdAt)) {
            const { chartKey, packageSha256, createdAt, bsgenVersion } = row;
            variantsPending[id] = { chartKey, packageSha256, createdAt, bsgenVersion };
          }
        }
        else if (row.state === 'queued' || row.state === 'leased') statuses[id] = 'active';
        else if (row.state === 'failed' && statuses[id] !== 'active') statuses[id] = 'failed';
      }
      cursor = page.LastEvaluatedKey;
    } while (cursor);
  }
  const counts = { total: eligible.size, ready: 0, takedown: 0, active: 0, failed: 0, missing: 0 };
  for (const status of Object.values(statuses)) counts[status]++;
  // Object keys that look like integers would lose popularity order.
  const missing = [...new Set([...ranked, ...eligible])].filter(id => statuses[id] === 'missing');
  const popularMissing = ranked.filter(id => statuses[id] === 'missing').length;
  const unresolvedBases = [...eligible].filter(id => statuses[id] === 'ready' && !variantsPending[id]);
  for (const [id, base] of Object.entries(variantsPending)) {
    const remaining = progress.remaining(id, base);
    if (!remaining.length) delete variantsPending[id];
    else if (remaining.length < recipe.variantSelections.length) base.remaining = remaining;
  }
  counts.variantsPending = Object.keys(variantsPending).length;
  counts.regenPending = counts.variantsPending + unresolvedBases.length;
  const summary = `Catalog ${counts.total - counts.takedown}; converted ${counts.ready}; remaining ${counts.active + counts.missing} (${counts.active} queued or running); failed ${counts.failed}; variant regeneration pending ${counts.regenPending} (${counts.variantsPending} analyzed bases, ${unresolvedBases.length} unresolved).`;
  return { asOf: new Date().toISOString(), counts, summary, popularMissing, missing, statuses,
    ...(heldBaseIdentity && statuses['32b4b'] === 'ready' && { heldBaseIdentity }),
    variantHeuristicVersion: recipe.variantHeuristicVersion, variantsPending, unresolvedBases };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const require = createRequire(new URL('../../../.paired-014-recordings-aws/package.json', import.meta.url));
  const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient, ScanCommand } = require('@aws-sdk/lib-dynamodb');
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({ profile: 'aerobeat' }));
  const ledger = await buildLedger(await readFile('inventory.txt', 'utf8'),
    await readFile('backfill-ids.txt', 'utf8'), params => db.send(new ScanCommand(params)));
  const temp = `ledger.json.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify(ledger) + '\n');
  await rename(temp, 'ledger.json');
  console.log(ledger.summary);
}
