// Run beside pilot-worker.mjs with the isolated Spark service and vendor trees.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {normalizeRecipe} from '../service/src/domain/identity.js';
import {createLocalBlobStore} from '../service/src/local/blob-store.js';
import {bakeJobVariants} from '../service/src/pipeline/bake-stored-variant.js';
import {createFamilyPublisher} from '../vendor/src/family-transaction.js';
import {stageNewFamily} from './gpu-stage.mjs';

const baseKey = 'b'.repeat(64);
const bundle = {audioManifest:{musicalAnalysis:{algorithmVersion:'1.0.0'}},
  packages:['Easy','Normal','Hard','Expert','ExpertPlus'].map(difficulty => ({difficulty}))};
const converter = {converterVersion:'fixture-v1', profileHash:'p'};
const snapshot = root => join(root,'catalog.json');
const rows = async root => JSON.parse(await readFile(snapshot(root),'utf8'));
const blobsAt = root => createLocalBlobStore({root:join(root,'blobs')});
const tombstone = {mapRef:'beatsaver#A014', sk:'tombstone'};

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(),'gpu-publication-'));
  t.after(() => rm(root,{recursive:true,force:true}));
  await writeFile(snapshot(root),'[]');
  return root;
}

async function validate(root) {
  const active = await rows(root);
  assert.equal(active.length,19);
  assert.equal(new Set(active.map(r => r.chartKey)).size,19);
  const base = active.find(r => r.chartKey === baseKey);
  assert.ok(base);
  const selections = new Set();
  for (const record of active) {
    const body = await blobsAt(root).get(record.packageBlobKey);
    assert.equal(createHash('sha256').update(body).digest('hex'),record.packageSha256);
    if (record === base) continue;
    assert.equal(record.baseChartKey,baseKey);
    assert.equal(record.basePackageSha256,base.packageSha256);
    const {mode,lane,knees} = record.recipe.musicalVariants;
    selections.add(`${mode}/${lane}/${knees}`);
  }
  for (const mode of ['boxing','flow','mixed']) for (const lane of ['360','90','off']) {
    for (const knees of [true,false]) assert.ok(selections.has(`${mode}/${lane}/${knees}`));
  }
}

async function publish(root, phase) {
  const catalog = {getChart:async key => (await rows(root)).find(r => r.chartKey === key) ?? null};
  if (await catalog.getChart(baseKey)) {
    await validate(root);
    return 'reused';
  }
  function interrupt(point) {
    if (phase === point) process.kill(process.pid,'SIGKILL');
  }
  // Only emulate the create-only GPU transaction. The rename is the visibility
  // boundary; a killed caller cannot tell whether the write was acknowledged.
  const doc = {async send(command) {
    const items = command.input.TransactItems;
    const puts = items.filter(i => i.Put).map(i => i.Put);
    assert.equal(puts.length,19);
    const active = await rows(root);
    for (const {Put,ConditionCheck} of items) {
      let conflict;
      if (Put) {
        assert.equal(Put.TableName,'catalog');
        assert.equal(Put.ConditionExpression,'attribute_not_exists(chartKey)');
        conflict = active.some(r => r.chartKey === Put.Item.chartKey);
      } else {
        assert.equal(ConditionCheck.TableName,'takedown');
        assert.equal(ConditionCheck.ConditionExpression,'attribute_not_exists(mapRef)');
        const {mapRef,sk} = ConditionCheck.Key;
        conflict = active.some(r => r.mapRef === mapRef && r.sk === sk);
      }
      if (conflict) throw Object.assign(new Error('concurrent change'),{name:'TransactionCanceledException'});
    }
    const pending = join(root,'pending.json');
    await writeFile(pending,JSON.stringify([...active,...puts.map(p => p.Item)]));
    interrupt('during');
    await rename(pending,snapshot(root));
    interrupt('after');
    return {};
  }};
  const stage = stageNewFamily(catalog,createFamilyPublisher({doc,catalogTable:'catalog',takedownTable:'takedown'}));
  const blobs = blobsAt(root);
  const packageBlobKey = `converted/${baseKey}.json.gz`;
  const {sha256:packageSha256} = await blobs.put(packageBlobKey,gzipSync(JSON.stringify(bundle)));
  const base = {provider:'beatsaver', mapId:'a014', chartKey:baseKey, packageBlobKey, packageSha256,
    inputDigest:'c'.repeat(64), sourceVersionHash:'e'.repeat(40),
    recipe:normalizeRecipe({bsgenVersion:'1.5.3', weightsHash:'a'.repeat(64), stars:[3], musicalAnalysisVersion:'1.0.0'})};
  await stage.catalog.putChart(base);
  let uploads = 0, completed = 0;
  const put = blobs.put;
  blobs.put = async (...args) => {
    // Hold later writes if the baker stages variants concurrently.
    if (phase === 'upload' && ++uploads > 9) return new Promise(() => {});
    const result = await put(...args);
    if (phase === 'upload' && ++completed === 9) interrupt('upload');
    return result;
  };
  const variants = await bakeJobVariants({catalog:stage.catalog, blobs, base, converter, bundle:structuredClone(bundle),
    annotate:async (bundle, selection) => { bundle.musicalVariants = {selection}; },
  });
  assert.deepEqual(await rows(root),[]);
  interrupt('before');
  if (phase === 'pointer' || phase === 'takedown') {
    const rival = {...variants[8],packageBlobKey:'converted/rival',packageSha256:'f'.repeat(64)};
    await writeFile(snapshot(root),JSON.stringify([phase === 'pointer' ? rival : tombstone]));
  }
  await stage.commit();
  return 'published';
}

if (process.argv[2] === 'publish-child') {
  await publish(process.argv[3],process.argv[4]);
} else {
  for (const phase of ['upload','before','during','after']) {
    test(`GPU family SIGKILL: ${phase}; restart sees zero or all 19`,async t => {
      const root = await fixture(t);
      const child = spawnSync(process.execPath,[fileURLToPath(import.meta.url),'publish-child',root,phase],
        {timeout:30000,encoding:'utf8'});
      assert.ifError(child.error);
      assert.equal(child.signal,'SIGKILL',child.stderr || `did not interrupt ${phase}`);
      assert.equal((await blobsAt(root).list('converted/')).length,phase === 'upload' ? 10 : 19);
      if (phase === 'after') await validate(root);
      else assert.deepEqual(await rows(root),[]);
      if (phase === 'during') assert.equal(JSON.parse(await readFile(join(root,'pending.json'),'utf8')).length,19);
      const prior = await rows(root);
      assert.equal(await publish(root),phase === 'after' ? 'reused' : 'published');
      await validate(root);
      if (phase === 'after') assert.deepEqual(await rows(root),prior);
    });
  }
  for (const phase of ['pointer','takedown']) {
    test(`GPU family refuses concurrent ${phase} without partial publication`,async t => {
      const root = await fixture(t);
      await assert.rejects(publish(root,phase),{name:'TransactionCanceledException'});
      const active = await rows(root);
      assert.equal(active.length,1);
      if (phase === 'pointer') assert.equal(active[0].packageBlobKey,'converted/rival');
      else assert.deepEqual(active[0],tombstone);
    });
  }
}
