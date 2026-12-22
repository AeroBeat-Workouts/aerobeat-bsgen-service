#!/usr/bin/env python3
# Priority join overlay (xyquq.5) for an esbuild Lambda index.mjs. Changes only joinLive and enqueueFor.
# Source: service review/xyquq-player-join @ e88e8af + vendor review/xyquq-priority-join @ 24beb35.
# Usage: overlay.py <in index.mjs> <out index.mjs>
import sys, subprocess
from pathlib import Path
src, dst = Path(sys.argv[1]), Path(sys.argv[2])
b = src.read_text()
def patch(old, new):
    global b
    n = b.count(old); assert n == 1, (n, old[:90]); b = b.replace(old, new)
patch('''    if (existing.state !== "queued" || priority <= existing.priority || existing.leaseId != null) return existing;
''', '''    const joinable = existing.state === "leased" || existing.state === "queued" && existing.leaseId == null;
    if (!joinable || priority <= existing.priority) return existing;
''')
patch('"#s = :q AND priority < :p AND (attribute_not_exists(leaseId) OR leaseId = :nil)"',
      '"priority < :p AND (#s = :l OR (#s = :q AND (attribute_not_exists(leaseId) OR leaseId = :nil)))"')
patch('{ ":q": "queued", ":p": priority, ":nil": null }', '{ ":q": "queued", ":l": "leased", ":p": priority, ":nil": null }')
patch('\n    findByKey,\n', '\n    findByKey,\n    joinLive,\n')
i = b.index('  function enqueueFor(p3, priority, purpose) {'); j = b.index('    if (!isSelected(p3.recipe)) return enqueue();', i)
body = b[i:j]
patch(body, '''  function enqueueFor(p3, priority, purpose) {
    const enqueue = async (known = null) => {
      const live = known ?? await findActiveWork(p3);
      const item = live ? await queue.joinLive(live, priority) : await queue.enqueue({
        intermediateKey: p3.intermediate,
        provider: p3.ref.provider,
        mapId: p3.ref.mapId,
        inputDigest: p3.meta.archiveDigest,
        priority,
        payload: { recipe: p3.baseRecipe, chartKey: isSelected(p3.recipe) ? p3.baseKey : p3.key, purpose }
      });
      if (!item) throw new ServiceError("compute_unavailable", "work disappeared during join");
      if (item.state === "failed") throw new ServiceError("generation_failed", "generation failed during join");
      if (item.state === "done") {
        const base = await catalog.getChart(item.payload?.chartKey ?? p3.baseKey);
        if (!base) throw new ServiceError("compute_unavailable", "completed chart unavailable");
        await assertNotTakenDown(base);
        const record = isSelected(p3.recipe) ? await deriveSelected(base, chartKey(item.intermediateKey, p3.cfp), p3.cfp, normalizeRecipe({ ...item.payload.recipe, musicalVariants: p3.recipe.musicalVariants })) : base;
        return { state: "done", record: await sourceAudio.ensure(record), joinedExisting: true };
      }
      return { ...item, joinedExisting: Boolean(live) };
    };
''')
dst.write_text(b)
subprocess.run(['node', '--check', str(dst)], check=True)
print('priority join overlay ok', dst)
