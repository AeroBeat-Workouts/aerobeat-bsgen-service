// Install in a private directory below ~/aerobeat-prebake, beside the pinned service tree.
// Run with the assigned CPU lock. Only getChart, takedowns.get and blobs.get touch AWS.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { hostname } from 'node:os';
import { createAwsStores } from '../src/aerobeat-vendor-aws/src/index.js';
import { bakeStoredVariant, variantHeuristicVersion } from './service/src/pipeline/bake-stored-variant.js';

const [file, index, count] = process.argv.slice(2);
const jobs = JSON.parse(readFileSync(file));
const workers = Number(count), slot = Number(index);
if (hostname() !== 'dgx-spark-c' || process.env.CUDA_VISIBLE_DEVICES !== '' || variantHeuristicVersion !== '1.2.8' ||
    !Number.isInteger(workers) || workers < 1 || workers > 8 || !Number.isInteger(slot) || slot < 0 || slot >= workers ||
    jobs.length > 1000 || new Set(jobs.map(j => j.mapId)).size !== jobs.length) throw Error('Invalid staging assignment');
const { converter } = JSON.parse(readFileSync('../writer-9101214/pins.json'));
const { catalog, blobs, takedowns } = await createAwsStores({ bucket: 'aerobeat-charts-843645575621',
  tables: { catalog: 'aerobeat-catalog', queue: 'aerobeat-queue', takedowns: 'aerobeat-takedowns' }, ensure: false });
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const save = (path, bytes) => writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 });
const excluded = new Set(['860','32b4b','66e6','567','238a','56fc']);
for (let i = slot; i < jobs.length; i += workers) {
  const { mapId, chartKey, packageSha256, targets } = jobs[i];
  if (!/^[a-f0-9]+$/.test(mapId) || excluded.has(mapId) || !/^[a-f0-9]{64}$/.test(packageSha256)) throw Error('Excluded or invalid base');
  const check = async () => { if (await takedowns.get('beatsaver', mapId)) throw Error('Takedown'); };
  await check();
  const base = await catalog.getChart(chartKey);
  if (base?.mapId !== mapId || base.provider !== 'beatsaver' || base.packageSha256 !== packageSha256 ||
      base.recipe?.bsgenVersion !== '1.5.3') throw Error('Base changed');
  const dir = `data/${mapId}/${packageSha256}`;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = `${dir}/base.json.gz`;
  if (!existsSync(path)) save(path, await blobs.get(base.packageBlobKey));
  const bytes = readFileSync(path);
  if (sha(bytes) !== packageSha256) throw Error('Base checksum mismatch');
  for (const selection of targets) {
    const mem = readFileSync('/proc/meminfo', 'utf8');
    if (Number(mem.match(/MemAvailable:\s+(\d+)/)[1]) < 0.11 * Number(mem.match(/MemTotal:\s+(\d+)/)[1])) throw Error('Yield to Spark memory pressure');
    const {mode, lane, knees} = selection;
    if (!['flow','boxing','mixed'].includes(mode) || !['off','90','360'].includes(lane) || typeof knees !== 'boolean') throw Error('Invalid selection');
    const name = `${dir}/${variantHeuristicVersion}-${mode}-${lane}-${Number(knees)}`;
    const receipt = `${name}.json`, output = `${name}.json.gz`;
    const verify = record => {
      const staged = readFileSync(output);
      const bundle = JSON.parse(gunzipSync(staged));
      if (sha(staged) !== record.packageSha256 || record.baseChartKey !== chartKey || record.basePackageSha256 !== packageSha256 ||
          record.mapId !== mapId || bundle.bsgenVersion !== '1.5.3' || bundle.variantHeuristicVersion !== variantHeuristicVersion ||
          !bundle.packages?.length || ['mode','lane','knees','profile'].some(k => record.recipe.musicalVariants[k] !== selection[k])) throw Error('Staged variant mismatch');
    };
    if (existsSync(receipt)) { verify(JSON.parse(readFileSync(receipt)).record); continue; }
    await bakeStoredVariant({ converter, chartKey, packageSha256, selection,
      blobs: { get: () => bytes, put: (_key, data) => { save(output, data); return {sha256: sha(data)}; } },
      catalog: { getChart: () => base, putChart: async record => {
        verify(record);
        await check();
        save(receipt, JSON.stringify({ status: 'staged', host: hostname(), path: `${process.cwd()}/${output}`, record }));
      } }
    });
  }
  console.log(JSON.stringify({ job: i, verified: targets.length }));
}
