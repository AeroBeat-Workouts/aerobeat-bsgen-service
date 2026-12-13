// Spark-only entry point. Keep the deployed worker and producer files untouched.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
const src = `${process.env.HOME}/aerobeat-prebake/src/aerobeat-vendor-aws/src`;
const worker = readFileSync(`${src}/worker.js`, 'utf8');
const hook = '  const out = await pipeline.processNext(processOptions)';
if (worker.split(hook).length !== 2) throw Error('Review changed worker loop before installing');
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
const path = `${src}/worker-idle.js`;
writeFileSync(`${path}.tmp`, 'let yielding = false;\n' + worker.replace(hook, gate + hook));
renameSync(`${path}.tmp`, path);
