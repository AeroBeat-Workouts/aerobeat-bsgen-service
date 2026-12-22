// Player jobs and stored-family work must never share a queue key: enqueueing
// a finished key reopens it, which would send player polls back to queued.
export async function queueFamilyBackfill(queue, base) {
  if (base.provider !== 'beatsaver' || base.recipe?.musicalVariants ||
      base.recipe?.musicalAnalysisVersion !== '1.0.0') return null;
  const {provider, mapId, sourceVersionHash, chartKey, packageSha256, inputDigest, packageBlobKey} = base;
  if (!/^[a-f0-9]{1,16}$/.test(mapId) || !/^[a-f0-9]{40}$/.test(sourceVersionHash) ||
      ![chartKey, packageSha256, inputDigest].every(value => /^[a-f0-9]{64}$/.test(value)) || !packageBlobKey) {
    throw new Error('Missing family backfill pin');
  }
  const intermediateKey = `family:${chartKey}:${packageSha256}:${sourceVersionHash}`;
  const prior = await queue.findByKey(intermediateKey);
  // A repeat delivery must not reopen completed or quarantined work.
  if (prior) return prior;
  return queue.enqueue({intermediateKey, provider, mapId, inputDigest, priority: 0,
    payload: {purpose: 'family', pin: {provider, mapId, sourceVersionHash, chartKey, packageSha256, packageBlobKey}}});
}
