// Only for an isolated, drained Spark worker tree. Stage this as pipeline/generate.js
// beside the real implementation renamed generate-base.js. Never install fleet-wide.
import { mkdirSync, writeSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { createPipeline as createBase } from './generate-base.js';
export * from './generate-base.js';

const { WORKER_POOL, NO_SHUTDOWN, SPARK_FIRST_WAIT_MS, SPARK_COVER_CANARY_MARKER: marker } = process.env;
if (WORKER_POOL !== 'spark' || NO_SHUTDOWN !== '1' || Number(SPARK_FIRST_WAIT_MS ?? 0) !== 0 ||
    process.env.AWS_MAX_ATTEMPTS !== '1' || !marker || !isAbsolute(marker)) throw Error('Invalid one-shot Spark environment');

export function createPipeline(deps) {
  const pipeline = createBase(deps);
  return { ...pipeline, async processNext(options) {
    // Never return or reject into the installed wrapper's catch-and-continue loop.
    let status = 1;
    try {
      if (options?.provider !== 'beatsaver' || options.purpose !== 'backfill' ||
          options.minPriority !== 0 || options.maxPriority !== 0) throw Error('Unexpected claim filters');
      // Atomic across workers/restarts. Retain even for an empty or ambiguous claim.
      mkdirSync(marker, { mode: 0o700 });
      const result = await pipeline.processNext(options);
      const { mapId, chartKey, packageSha256 } = result?.record ?? {};
      writeSync(2, JSON.stringify({ coverOnce: result?.jobId ?? null, ok: result?.ok === true,
        code: result?.code, mapId, chartKey, packageSha256 }) + '\n');
      if (result?.ok === true) status = 0;
    } catch (error) {
      writeSync(2, `coverOnce stopped: ${error.code ?? error.name}\n`);
    } finally {
      process.exit(status);
    }
  } };
}
