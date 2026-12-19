import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const suffixes = ['256.png', '128.ktx2', '256.ktx2', '512.ktx2'];

// Called only on worker conversion, never on menu requests or chart reads.
export async function ensureSongCovers(blobs, mapId, version, archive) {
  if (!/^[0-9a-f]{1,16}$/i.test(mapId) || !/^[0-9a-f]{40}$/i.test(version)) throw new Error('Missing BeatSaver cover version');
  const stem = `playlist-covers/${mapId.toLowerCase()}-${version.toLowerCase()}`;
  const missing = [];
  for (const suffix of suffixes) if (!await blobs.has(`${stem}.${suffix}`)) missing.push(suffix);
  if (!missing.length) return;
  const dir = await mkdtemp(join(tmpdir(), 'aerobeat-cover-'));
  try {
    await run(process.env.PYTHON || 'python3', [fileURLToPath(new URL('./bake-cover.py', import.meta.url)), archive, dir]);
    for (const suffix of missing) {
      const contentType = suffix.endsWith('.png') ? 'image/png' : 'image/ktx2';
      await blobs.put(`${stem}.${suffix}`, await readFile(join(dir, suffix)), { ifAbsent: true, contentType });
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
