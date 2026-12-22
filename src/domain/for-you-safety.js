// Legacy rows without explicit are unknown, even when nsfw defaults to false.
const ALLOW_UNKNOWN = true;

export function allowsForYouRating(info) {
  if (!info || info.explicit === true || info.nsfw === true) return false;
  return info.explicit === false || ALLOW_UNKNOWN;
}
