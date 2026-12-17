// Only for the Daily metadata backfill. Do not reuse for package eligibility.
export function matchesBackfillMetadata(data, id, hash) {
  return data?.id === id &&
    (!Object.hasOwn(data, 'nsfw') || data.nsfw === false) &&
    data.versions?.[0]?.hash === hash && Boolean(data.versions[0].downloadURL);
}
