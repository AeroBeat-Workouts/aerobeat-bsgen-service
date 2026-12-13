// node ops/spark-prebake/inventory.mjs [directory] — repeat to resume an interrupted crawl.
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

export function eligible(map) {
  const seconds = map.metadata?.duration;
  return typeof map.id === 'string' && /^[a-f0-9]+$/i.test(map.id) && !map.deletedAt && !map.nsfw &&
    Number.isFinite(seconds) && seconds >= 1 && seconds <= 480 &&
    map.versions?.some(version => version.state === 'Published');
}

async function page(before, request, wait) {
  const url = new URL('https://api.beatsaver.com/maps/latest?sort=FIRST_PUBLISHED&automapper=true&pageSize=100');
  if (before) url.searchParams.set('before', before);
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await request(url, { headers: { 'User-Agent': 'AeroBeat-Catalog/1.0' }, signal: AbortSignal.timeout(30000) });
      if (response.ok) return (await response.json()).docs;
      await response.body?.cancel();
      throw new Error(`BeatSaver HTTP ${response.status}`);
    } catch (error) {
      if (attempt >= 6 || (response && !response.ok && response.status < 500 && ![408, 429].includes(response.status))) throw error;
      const retry = response?.headers.get('retry-after');
      const delay = Number.isFinite(Number(retry)) ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
      const ms = Math.max(delay || 0, 2000 * 2 ** attempt) + Math.random() * 1000;
      console.warn(`${error.message}; retry in ${Math.ceil(ms / 1000)}s`);
      await wait(ms);
    }
  }
}

async function atomic(path, text) {
  await writeFile(`${path}.tmp`, text);
  await rename(`${path}.tmp`, path);
}

export async function inventory(dir, { request = fetch, wait = sleep, maxPages = 10000 } = {}) {
  await mkdir(dir, { recursive: true });
  const checkpoint = join(dir, 'checkpoint.json');
  let state = { pages: 0, before: null, ids: [] };
  try { state = JSON.parse(await readFile(checkpoint, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const ids = new Set(state.ids);
  let { before, pages } = state;
  const save = () => atomic(checkpoint, JSON.stringify({ pages, before, ids: [...ids] }));
  try {
    for (let i = 0; i < maxPages; i++) {
      if (pages) await wait(1000);
      const docs = await page(before, request, wait);
      if (!Array.isArray(docs)) throw new Error('Missing BeatSaver docs');
      if (!docs.length) {
        if (!ids.size) throw new Error('Empty inventory');
        await atomic(join(dir, 'inventory.txt'), [...ids].join('\n') + '\n');
        await unlink(checkpoint);
        return { complete: true, pages, count: ids.size };
      }
      // Preserve submillisecond precision. Overlap the oldest timestamp on full
      // pages so a group tied across the boundary isn't silently truncated.
      const oldest = docs.at(-1).uploaded;
      const next = docs.length < 100 ? oldest : docs.findLast(d => d.uploaded !== oldest)?.uploaded;
      if (!Number.isFinite(Date.parse(next)) || (before && (next === before || Date.parse(next) > Date.parse(before)))) throw new Error(`Invalid or stalled cursor: ${next}`);
      for (const map of docs) if (eligible(map)) ids.add(map.id.toLowerCase());
      before = next;
      pages++;
      if (pages === 1 || pages % 10 === 0) {
        await save();
        console.log(new Date().toISOString(), { pages, before, count: ids.size });
      }
    }
    await save();
    return { complete: false, pages, count: ids.size };
  } catch (error) {
    await save();
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await inventory(process.argv[2] ?? '.tmp/prebake/inventory');
  console.log(result);
  if (!result.complete) process.exitCode = 1;
}
