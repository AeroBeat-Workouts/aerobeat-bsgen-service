import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const encoder = fileURLToPath(new URL('./bake-cover.py', import.meta.url));
const suffixes = ['256.png', '128.ktx2', '256.ktx2', '512.ktx2'];

// Worker only. The caller pins the Published version and verifies the ZIP digest.
// The production blob adapter must enforce atomic ifAbsent writes.
export async function ensureSongCovers(blobs, mapId, version, archive) {
  if (typeof mapId !== 'string' || !/^[0-9a-f]{1,16}$/i.test(mapId) ||
      typeof version !== 'string' || !/^[0-9a-f]{40}$/i.test(version)) throw new Error('Missing BeatSaver cover version');
  const stem = `playlist-covers/${mapId.toLowerCase()}-${version.toLowerCase()}`;
  const dir = await mkdtemp(join(tmpdir(), 'aerobeat-cover-'));
  try {
    const covers = [];
    for (const suffix of suffixes) {
      const key = `${stem}.${suffix}`;
      const body = await blobs.get(key);
      const path = join(dir, suffix);
      if (body !== null) await writeFile(path, body);
      covers.push({ key, suffix, path, reused: body !== null });
    }
    if (covers.some(c => !c.reused)) {
      if (typeof archive === 'function') archive = await archive();
      if (!(archive instanceof Uint8Array) || !archive.length) throw new Error('Missing verified BeatSaver ZIP for covers');
      await writeFile(join(dir, 'map.zip'), archive);
    }
    // Validate cached siblings before publishing anything. Never repair an
    // occupied versioned key in place, even if its bytes are malformed.
    await run(process.env.PYTHON || 'python3', [encoder, join(dir, 'map.zip'), dir]);
    const results = [];
    for (const { key, suffix, path, reused } of covers) {
      const body = await readFile(path);
      const contentType = suffix.endsWith('.png') ? 'image/png' : 'image/ktx2';
      if (!reused) {
        await blobs.put(key, body, { ifAbsent: true, contentType });
        const returned = await blobs.get(key);
        if (!returned || !body.equals(returned)) throw new Error(`Cover readback mismatch: ${key}`);
      }
      const width = Number.parseInt(suffix, 10);
      results.push({ key, bytes: body.length, sha256: createHash('sha256').update(body).digest('hex'),
        contentType, width, height: width, reused });
    }
    return results;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
