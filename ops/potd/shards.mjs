// node ops/potd/shards.mjs N prints JSON: fleet slots -> journeys -> ordered song cells.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { cells } from './coverage.mjs';

export function shards(table, slotCount) {
  if (!Number.isSafeInteger(slotCount) || slotCount < 1) throw new RangeError('Expected a positive integer slot count');
  const slots = Array.from({ length: slotCount }, () => []);
  let next = 0;
  for (const playlist of table.playlists) {
    const songs = [...cells(playlist, table)];
    for (let i = 0; i < songs.length; i += 4) {
      slots[next].push(songs.slice(i, i + 4));
      next = (next + 1) % slotCount;
    }
  }
  return slots;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const table = JSON.parse(readFileSync(new URL('./coverage.json', import.meta.url), 'utf8'));
  console.log(JSON.stringify(shards(table, Number(process.argv[2]))));
}
