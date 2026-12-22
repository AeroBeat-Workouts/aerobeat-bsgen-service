import assert from 'node:assert/strict';
import {eligibility} from './cpu-stage.mjs';
import {observed} from './pilot-worker.mjs';
import {matchesCatalogObject} from './catalog-object.mjs';
import {readActiveFamily} from './verify-serving.mjs';

// One already-cleared CPU shard, never a generation queue or a serving check.
export async function runCpuShard({rows, spark, tier, repair = false, stores, provider, converter,
  prepareStoredFamily, stopped, log}) {
  assert(['a','b','c','d'].includes(spark) && ['daily','popular','rest'].includes(tier));
  assert(typeof repair === 'boolean' && rows.length > 0);
  const ids = new Set(), keys = new Set();
  for (const row of rows) {
    const {pin} = row;
    assert(row.spark === spark && row.tier === tier && row.mapId === pin?.mapId);
    assert(pin.provider === 'beatsaver' && pin.checkOnly === !repair);
    assert(/^[a-f0-9]{1,16}$/.test(pin.mapId) && /^[a-f0-9]{40}$/.test(pin.sourceVersionHash));
    assert(/^[a-f0-9]{64}$/.test(pin.chartKey) && /^[a-f0-9]{64}$/.test(pin.packageSha256));
    assert(!ids.has(pin.mapId) && !keys.has(pin.chartKey));
    ids.add(pin.mapId); keys.add(pin.chartKey);
  }
  for (const {pin} of rows) {
    if (stopped()) return;
    const mapId = pin.mapId;
    let unsafe = false, endpointFailure = false;
    const report = (failure, fatal) => {
      unsafe ||= fatal;
      endpointFailure = true;
      log({mapId, status:'endpoint-error', ...failure});
    };
    const db = observed(stores.catalog, 'dynamodb.catalog', report);
    const catalog = {
      async getChart(key) {
        const record = await db.getChart(key);
        if (record) assert(matchesCatalogObject(record, key), 'Unexpected catalog object');
        return record;
      },
      putChart:record=>db.putChart(record),
    };
    const blobs = observed(stores.blobs, 's3', report);
    const takedowns = observed(stores.takedowns, 'dynamodb.takedowns', report);
    let event;
    try {
      const out = await prepareStoredFamily({pin, repair, converter, stores:{catalog, blobs, takedowns},
        provider:observed(provider, 'beatsaver', report)});
      if (repair) await readActiveFamily(out, catalog, blobs);
      event = {mapId, status:repair ? 'switched' : 'inspected', needed:out.needed, repaired:out.repaired};
    } catch (error) {
      const missingCover = !repair && error.message === 'Missing verified BeatSaver ZIP for covers';
      const code = eligibility(error);
      const held = !unsafe && (endpointFailure || missingCover || code);
      log({mapId, status:held ? 'held' : 'stop', eligibility:code, reason:missingCover ? 'missing-cover' :
        endpointFailure ? 'endpoint' : held ? 'ineligible' : 'integrity-or-unknown'});
      if (!held) throw new Error('CPU shard requires reconciliation');
      continue;
    }
    log(event);
  }
}
