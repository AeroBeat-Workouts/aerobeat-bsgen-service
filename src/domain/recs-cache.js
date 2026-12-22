const HOUR = 60 * 60 * 1000;
const utcDay = ms => new Date(ms).toISOString().slice(0, 10);
const dictionary = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// The injected reader returns decoded JSON for one UTC date, or null.
export function createRecsCache(readRecsSnapshot) {
  let cached;

  async function load(today, yesterday) {
    for (const date of [today, yesterday]) {
      try {
        const snapshot = await readRecsSnapshot(date);
        if (snapshot?.schemaVersion === 1 && snapshot.date === date &&
            typeof snapshot.builtAt === 'string' && Number.isFinite(Date.parse(snapshot.builtAt)) &&
            dictionary(snapshot.songs) && dictionary(snapshot.artists) && dictionary(snapshot.genres)) {
          return snapshot;
        }
      } catch {
        // An unreadable file is a miss, not a failed workout request.
      }
    }
    return null;
  }

  return async function getSnapshot(nowMs) {
    if (!readRecsSnapshot) return null;
    const today = utcDay(nowMs);
    const yesterday = utcDay(nowMs - 24 * HOUR);
    if (!cached || nowMs < cached.at || nowMs - cached.at >= HOUR) {
      // Share in-flight reads and negative results across requests on this instance.
      cached = { at: nowMs, result: load(today, yesterday) };
    }
    const snapshot = await cached.result;
    // A fallback can age out at midnight before the hourly recheck is due.
    return snapshot && (snapshot.date === today || snapshot.date === yesterday) ? snapshot : null;
  };
}
