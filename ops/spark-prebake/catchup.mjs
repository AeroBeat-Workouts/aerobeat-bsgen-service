// Spark-only catch-up entry. No base lease path until both hosts reconcile.
import { readdirSync, renameSync, unlinkSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { bake, idle } from './variants.mjs';
import { variantSelections, variantHeuristicVersion } from './writer-9101214/service/src/pipeline/bake-stored-variant.js';
import { readFileSync } from 'node:fs';
const root = process.env.HOME + '/aerobeat-prebake/';
const pending = root + 'variants-ready/';
let waiting = false;
for (;;) {
  try {
    const file = readdirSync(pending).find(name => name.endsWith('.json'));
    if (!file) { await delay(10000); continue; }
    idle();
    const active = pending + file + '.running';
    renameSync(pending + file, active);
    waiting = false;
    const batch = JSON.parse(readFileSync(active));
    if (batch.variantHeuristicVersion !== variantHeuristicVersion) throw Error('Variant version mismatch');
    for (const pin of batch.pins) {
      try {
        for (const selection of pin.remaining ?? variantSelections) {
          for (;;) {
            try { idle(); break; } catch { await delay(10000); }
          }
          await bake(pin, { selection });
        }
        console.log(new Date().toISOString(), 'variants done', pin.mapId);
      } catch (error) {
        console.error(new Date().toISOString(), 'variants unresolved', pin.mapId, error.message);
      }
    }
    unlinkSync(active);
  } catch (error) {
    if (!waiting) console.log(new Date().toISOString(), 'yielding', error.message);
    waiting = true;
    await delay(10000);
  }
}
