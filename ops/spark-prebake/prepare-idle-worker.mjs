// Spark-only entry point. Keep the deployed worker and producer files untouched.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
const src = `${process.env.HOME}/aerobeat-prebake/src/aerobeat-vendor-aws/src`;
const worker = readFileSync(`${src}/worker.js`, 'utf8');
const hook = '  const out = await pipeline.processNext(processOptions)';
const result = '  if (out) {';
if (worker.split(hook).length !== 2 || worker.split(result).length !== 2) throw Error('Review changed worker loop before installing');
const gate = `  try {
    await run('/usr/bin/python3', [env.HOME + '/aerobeat-prebake/idle.py'], { timeout: 15000 });
    if (yielding) log('resuming catalog');
    yielding = false;
  } catch (e) {
    if (!yielding) log('yielding catalog: ' + (e.stderr || e.message).trim());
    yielding = true;
    idleSince = Date.now();
    await new Promise(r => setTimeout(r, 10000));
    continue;
  }
`;
// Use only after both catch-up shards reconcile. Each pass through the gate
// admits one selector or one base, never both. Keep failed selectors visible
// in the catalog join; do not fail or regenerate the already successful base.
const imports = `import { bake } from '../../../variants.mjs';
import { variantSelections } from '../../../writer-9101214/service/src/pipeline/bake-stored-variant.js';
let yielding = false, base;
const pending = [];
`;
const next = `  if (pending.length) {
    const selection = pending.shift();
    try {
      await bake(base, { selection });
    } catch (error) {
      log('variants unresolved ' + base.mapId + ' ' + JSON.stringify(selection) + ' ' + error.message);
    }
    idleSince = Date.now();
    continue;
  }
`;
const after = `  if (out?.ok) {
    base = out.record;
    if (base?.provider !== 'beatsaver' || !base.mapId || !base.chartKey || !base.packageSha256) {
      throw Error('Missing exact public base after successful Spark job');
    }
    pending.push(...variantSelections);
  }
`;
const path = `${src}/worker-idle.js`;
writeFileSync(`${path}.tmp`, imports + worker.replace(hook, gate + next + hook).replace(result, after + result));
renameSync(`${path}.tmp`, path);
