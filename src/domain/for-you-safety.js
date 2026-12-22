// Only a deliberately recorded unknown is eligible for a future policy change.
// Missing legacy ratings and contradictory flags are not provider confirmation.
const ALLOW_UNKNOWN = false;

export function allowsForYouRating(info) {
  if (info?.explicit === 'unknown') return ALLOW_UNKNOWN && info.nsfw === undefined;
  return info?.explicit === false && info.nsfw === false;
}
