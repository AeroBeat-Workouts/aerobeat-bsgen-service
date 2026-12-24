// Merge per-batch dry-run reports into one fcb summary.
//   node ops/stance-rerepair/merge-reports.mjs <out-dir> <batch report dir>...
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { reasonKind, versionGroup } from './rerepair-mixed.mjs';

const [outDir, ...dirs] = process.argv.slice(2);
const read = file => existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
mkdirSync(outDir, { recursive: true });
for (const name of ['results.jsonl', 'held.jsonl', 'ready.jsonl', 'samples.jsonl']) writeFileSync(join(outDir, name), '');
const groups = {}, ms = { ready: [], skip: [], held: [] }, folderProblems = [];
let samples = 0;
for (const dir of dirs) {
  const results = read(join(dir, 'results.jsonl'));
  for (const result of results) {
    const group = groups[versionGroup(result.publishedVersion)] ??= { rows: 0, ready: 0, skip: 0, held: 0, versions: {}, reasons: {} };
    group.rows++;
    group[result.outcome] = (group[result.outcome] ?? 0) + 1;
    group.versions[result.publishedVersion] = (group.versions[result.publishedVersion] ?? 0) + 1;
    if (result.reason) group.reasons[reasonKind(result)] = (group.reasons[reasonKind(result)] ?? 0) + 1;
    ms[result.outcome]?.push(result.ms);
  }
  appendFileSync(join(outDir, 'results.jsonl'), results.map(r => `${JSON.stringify(r)}\n`).join(''));
  for (const name of ['held.jsonl', 'ready.jsonl']) appendFileSync(join(outDir, name), read(join(dir, name)).map(r => `${JSON.stringify(r)}\n`).join(''));
  for (const sample of read(join(dir, 'samples.jsonl'))) if (samples < 5) { samples++; appendFileSync(join(outDir, 'samples.jsonl'), `${JSON.stringify(sample)}\n`); }
  const summary = existsSync(join(dir, 'summary.json')) ? JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')) : {};
  folderProblems.push(...(summary.folderProblems ?? []));
}
const stats = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), at = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return { n: sorted.length, meanMs: Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length), p50Ms: at(0.5), p95Ms: at(0.95), maxMs: sorted.at(-1) };
};
const total = Object.values(groups).reduce((sum, group) => ({ rows: sum.rows + group.rows, ready: sum.ready + group.ready,
  skip: sum.skip + group.skip, held: sum.held + group.held }), { rows: 0, ready: 0, skip: 0, held: 0 });
const summary = { batches: dirs.length, ...total, groups, timing: { ready: stats(ms.ready), skip: stats(ms.skip), held: stats(ms.held) },
  folderProblems };
writeFileSync(join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify({ ...summary, groups: undefined, folderProblems: folderProblems.length }));
