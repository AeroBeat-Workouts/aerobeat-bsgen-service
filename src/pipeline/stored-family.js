import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { repairStoredFamily } from './bake-stored-variant.js';
import { ensureSongCovers } from './song-covers.js';

// Pin comes from an exact catalog read, never just a planner's map ID.
// A check-only pin cannot cause a provider fetch or a write.
export function assertPublicPin(pin) {
  if (pin?.provider !== 'beatsaver' || !/^[0-9a-f]{1,16}$/.test(pin.mapId) ||
      !/^[0-9a-f]{40}$/.test(pin.sourceVersionHash) || !/^[0-9a-f]{64}$/.test(pin.chartKey) ||
      !/^[0-9a-f]{64}$/.test(pin.packageSha256)) throw new Error('Invalid public pin');
}

export async function prepareStoredFamily({ pin, stores, provider, converter, repair = false }) {
  assertPublicPin(pin);
  const { catalog, blobs, takedowns } = stores;
  if (await takedowns.get('beatsaver', pin.mapId)) throw new Error('Taken down');
  const publish = repair === true && pin.checkOnly === false;
  const family = await repairStoredFamily({ catalog, blobs, converter, pin, repair: publish });
  const archive = async () => {
    const ref = { provider: 'beatsaver', mapId: pin.mapId };
    const meta = await provider.resolve(ref);
    if (meta.sourceVersionHash !== pin.sourceVersionHash || meta.archiveDigest !== family.record.inputDigest)
      throw new Error('Cover source changed');
    const handle = await provider.audio(ref, meta);
    try {
      const bytes = await readFile(handle.path);
      if (createHash('sha256').update(bytes).digest('hex') !== family.record.inputDigest)
        throw new Error('Cover archive digest mismatch');
      return bytes;
    } finally { await handle.dispose(); }
  };
  const covers = await ensureSongCovers(blobs, pin.mapId, pin.sourceVersionHash, publish ? archive : undefined);
  return { ...family, covers };
}
