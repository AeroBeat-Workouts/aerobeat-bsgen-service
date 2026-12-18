import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'cover-once-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await copyFile(new URL('./cover-once.mjs', import.meta.url), join(cwd, 'generate.js'));
  await writeFile(join(cwd, 'package.json'), '{"type":"module"}');
  const real = new URL('../../src/pipeline/generate.js', import.meta.url);
  await writeFile(join(cwd, 'generate-base.js'), `
    import { createPipeline as real } from '${real}';
    export function createPipeline(deps) {
      if (process.env.OUTCOME !== 'success') return real(deps);
      return { async processNext(options) { await deps.queue.claim(options); return {jobId:'one',ok:true}; } };
    }`);
  const code = `
    import { appendFileSync } from 'node:fs';
    import { createPipeline } from './generate.js';
    const pipeline = createPipeline({ queue: {
      async claim() {
        appendFileSync('calls','claim;');
        if (process.env.OUTCOME === 'throw') throw Error('ambiguous');
        return process.env.OUTCOME === 'empty' ? null : {id:'one',leaseId:'lease'};
      },
      async fail() { appendFileSync('calls','fail;'); }
    }});
    await pipeline.processNext({provider:'beatsaver',purpose:'backfill',minPriority:0,maxPriority:Number(process.env.MAX ?? 0)}).catch(()=>{});
    appendFileSync('calls','continued;');`;
  async function run(outcome, extra = {}) {
    const env = { AWS_MAX_ATTEMPTS:'1', WORKER_POOL:'spark', NO_SHUTDOWN:'1', SPARK_COVER_CANARY_MARKER:join(cwd,'spent'), OUTCOME:outcome, ...extra };
    return promisify(execFile)(process.execPath, ['--preserve-symlinks','--input-type=module','-e',code], { cwd, env, timeout:5000 })
      .then(r => ({ ...r, code:0 }), e => e);
  }
  return { run, calls: () => readFile(join(cwd,'calls'),'utf8') };
}

for (const outcome of ['success', 'failure', 'throw', 'empty']) {
  test(`one-shot stops on ${outcome}, including restart`, async t => {
    const { run, calls } = await fixture(t);
    const first = await run(outcome);
    assert.equal(first.code, outcome === 'success' ? 0 : 1, first.stderr);
    assert.match((await run('success')).stderr, /EEXIST/);
    assert.equal(await calls(), outcome === 'failure' ? 'claim;fail;' : 'claim;');
  });
}
test('two concurrent processes share a single admission', async t => {
  const { run, calls } = await fixture(t);
  const results = await Promise.all([run('success'), run('success')]);
  assert.deepEqual(results.map(r => r.code).sort(), [0,1]);
  assert.equal(await calls(), 'claim;');
});
test('missing or unsafe launcher settings never reach claim', async t => {
  const { run, calls } = await fixture(t);
  for (const extra of [{SPARK_COVER_CANARY_MARKER:undefined},{SPARK_COVER_CANARY_MARKER:'relative'},
    {AWS_MAX_ATTEMPTS:undefined},{AWS_MAX_ATTEMPTS:'3'},{WORKER_POOL:'ec2'},{NO_SHUTDOWN:'0'},{SPARK_FIRST_WAIT_MS:'1'},{MAX:'1'}]) {
    assert.equal((await run('success', extra)).code, 1);
  }
  await assert.rejects(calls(), {code:'ENOENT'});
});
