import assert from 'node:assert/strict';

import {closeSync, fsyncSync, openSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

export async function wireFamilyPublisher(stores, doc, enabled, directory = process.cwd()) {
  if (enabled !== 'GO') return;
  const {createFamilyPublisher} = await import('../vendor/src/family-transaction.js');
  stores.checkpoint = saveStage.bind(null, directory);
  stores.publishFamily = createFamilyPublisher({doc, catalogTable:'aerobeat-catalog', takedownTable:'aerobeat-takedowns'});
}

// Keep the previous base checkpoint readable until all 19 pointers are durable.
export function saveStage(directory, i, row, leaseId, records) {
  const {id, mapId, inputDigest, intermediateKey} = row;
  const sourceVersionHash = row.sourceVersionHash ?? records[0].sourceVersionHash;
  assert(id && leaseId && mapId && inputDigest && intermediateKey && sourceVersionHash);
  assert.equal(records[0].inputDigest, inputDigest);
  assert.equal(records[0].sourceVersionHash, sourceVersionHash);
  assert.equal(records[0].mapId, mapId);
  const path = join(directory, `stage-${i}.json`);
  const data = {id, leaseId, mapId, inputDigest, intermediateKey, sourceVersionHash, records};
  writeFileSync(`${path}.tmp`, JSON.stringify(data), {mode:0o600, flag:'wx', flush:true});
  renameSync(`${path}.tmp`, path);
  const fd = openSync(directory, 'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

// This path owns new songs only. Never replace a concurrently created pointer.
export function stageNewFamily(catalog, publishFamily, checkpoint) {
  const records = [];
  let submitting = false;
  return {
    catalog: {
      ...catalog,
      async putChart(record) {
        assert(!submitting && records.length < 19);
        const base = records[0];
        if (!base) assert(!record.recipe?.musicalVariants && !record.baseChartKey);
        else {
          assert.equal(record.baseChartKey, base.chartKey);
          assert.equal(record.basePackageSha256, base.packageSha256);
          assert.equal(record.inputDigest, base.inputDigest);
          assert.equal(record.sourceVersionHash, base.sourceVersionHash);
          const {profile, mode, lane, knees} = record.recipe.musicalVariants;
          assert(profile === 'selected-v1' && ['boxing','flow','mixed'].includes(mode) &&
            ['360','90','off'].includes(lane) && typeof knees === 'boolean');
          assert(!records.slice(1).some(({recipe:{musicalVariants:v}}) =>
            v.mode === mode && v.lane === lane && v.knees === knees));
        }
        records.push(structuredClone(record));
        if (!base) await checkpoint?.(records.slice());
      },
    },
    async commit() {
      assert(!submitting && records.length === 19);
      submitting = true;
      await checkpoint?.(records.slice());
      await publishFamily({records, previous: records.map(() => null)});
    },
  };
}
