// Only a deliberately recorded unknown qualifies; never override an explicit flag.
const ALLOW_UNKNOWN = true;

export function allowsForYouRating(info) {
  if (info?.explicit === 'unknown') return ALLOW_UNKNOWN && info.nsfw === undefined;
  return info?.explicit === false && info.nsfw === false;
}
