// Pure recommendation over an adapter-supplied catalog. No stores, clocks or I/O.
export const FOR_YOU_ALGORITHM = "for-you-v1";
const POOL_SIZE = 24;
const DAY = 86_400_000;
const text = (v) => typeof v === "string" ? v.trim() : "";
const norm = (v) => text(v).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const number = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const list = (v) => Array.isArray(v) ? v : [];
// Require an explicit zone: host-local time must never change a recommendation.
const instant = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v) ? Date.parse(v) : NaN;
const tags = (v) => [...new Set(list(v).map(norm).filter(Boolean))].sort(compare);
const identity = (v) => {
  const s = text(v), match = /^beatsaver:([^:\s]+)$/i.exec(s);
  return match ? `beatsaver:${match[1].toLowerCase()}` : null;
};
// Ignore common title-version annotations, not arbitrary words in a song title.
const titleKey = (v) => norm(text(v).replace(/\([^)]*\)|\[[^\]]*\]/g, "")
  .replace(/\s+-\s+.*(?:remix|mix|edit|version|remaster|live|cover).*$/i, "")
  .replace(/\s+(?:(?:radio|extended|original|album|single)\s+(?:edit|mix|version)|(?:\d{4}\s+)?remaster(?:ed)?|remix|live|cover)\s*$/i, ""));

/**
 * composeForYouWorkout({ candidates, events?, library?, popular?, asOf })
 *
 * candidates: [{provider:"beatsaver", mapId, title, artist, tags?:string[],
 *   seconds:number, eligible:true, visibility:"public", private?:boolean,
 *   removed?:boolean, upload?:boolean,
 *   charts:[{characteristic:"Standard", difficulty:"Expert"|"Hard", nps:number}],
 *   beatSaverPlays?:number, beatSaverDownloads?:number}]
 * The adapter attests current availability, supported playable charts, safety and
 * removal eligibility via eligible:true. It supplies ONLY current-version source
 * charts. Expert presence forbids falling back to Hard even if Expert NPS is bad.
 * Only public BeatSaver is supported in v1; public AeroBeat publication has no
 * established contract yet. Uploads, YouTube, curated playlists and shares are not
 * candidate sources. Flags cannot override the provider/public requirements.
 *
 * events: existing activity rows {kind:"song_play", song:"beatsaver:id", at:ISO,
 *   completed:true}; only completed plays in the last 30 days count. library:
 * [{song:"beatsaver:id"}]. Metadata for these signals is resolved from candidates;
 * unknown songs cannot invent affinity. popular: existing 30-day popularity rows
 * [{kind:"song", id:"beatsaver:id", athletes:number}]. Provider plays/downloads are
 * actual cumulative BeatSaver stats, not inferred ratings. Zero is valid for each
 * independent metric, never a reason to replace it with another. Missing popularity
 * contributes nothing. asOf and event times use ISO timestamps with explicit time
 * zones; asOf is required and supplied by the caller.
 *
 * Rank: normalized artist affinity (2x) + average tag affinity, then prefer songs
 * not completed in the last 7 days, then AeroBeat unique athletes, then BeatSaver
 * plays, then downloads, then canonical ID. Each library song weighs 1, each
 * completed play 2.
 * Feature counts divide by total signal weight so catalog tag counts cannot boost
 * affinity. Physical performance, scores and capture data are never consulted.
 *
 * Search all sequences of 3–4 in the top 24 ranked unique identities (at most
 * 24*23*22*21 four-song leaves). Duration/curve validity precedes preference.
 * Prefer a sequence with an unfamiliar artist matching a top tag, then maximize
 * mean affinity, fresh fraction, mean AeroBeat popularity, mean provider
 * plays, mean downloads, then count; sequence identity breaks ties. This bounded
 * pool may miss a valid workout outside it. insufficient_catalog means none in this search, not proof
 * that no possible combination exists in the full provider catalog.
 *
 * Returns {state:"ready"|"insufficient_catalog", basis:"taste"|"popular-fallback",
 *   workout:null|{title, songs:[{provider,mapId,title,artist,seconds,nps,npsDifficulty}],
 *   totalSeconds, algorithmVersion}}. No input mutation or private metadata output.
 */
export function composeForYouWorkout({ candidates, events = [], library = [], popular = [], asOf } = {}) {
  const { catalog, basis } = rankV1({ candidates, events, library, popular, asOf });
  return buildWorkout(catalog.slice(0, POOL_SIZE), basis, FOR_YOU_ALGORITHM);
}

export function rankV1({ candidates, events = [], library = [], popular = [], asOf }) {
  const now = instant(asOf);
  if (!Number.isFinite(now)) throw new TypeError("asOf must be an ISO date/time");
  const eligible = [];
  for (const c of list(candidates)) {
    if (!c || c.provider !== "beatsaver" || c.eligible !== true || c.visibility !== "public"
      || c.private === true || c.removed === true || c.upload === true) continue;
    const id = identity(`beatsaver:${text(c.mapId)}`);
    const artist = norm(c.artist), title = titleKey(c.title);
    const standard = list(c.charts).filter((d) => d?.characteristic === "Standard");
    const expert = standard.filter((d) => d.difficulty === "Expert");
    const hard = standard.filter((d) => d.difficulty === "Hard");
    const chosen = expert.length ? expert : hard.length ? hard : standard.filter((d) => d.difficulty === "ExpertPlus");
    // Ambiguous duplicate difficulty metadata fails closed, rather than picking a row.
    if (!id || !artist || !title || !number(c.seconds) || c.seconds <= 0 || c.seconds > 1500
      || chosen.length !== 1 || !number(chosen[0].nps) || chosen[0].nps > 6) continue;
    eligible.push({ id, duplicate: `${artist}\0${title}`, artistKey: artist, tags: tags(c.tags),
      plays: number(c.beatSaverPlays) ? c.beatSaverPlays : 0,
      downloads: number(c.beatSaverDownloads) ? c.beatSaverDownloads : 0,
      song: { provider: "beatsaver", mapId: id.slice(10), title: text(c.title), artist: text(c.artist),
        seconds: c.seconds, nps: chosen[0].nps, npsDifficulty: chosen[0].difficulty } });
  }
  // Conflicting duplicate identities are omitted; exact duplicates are harmless.
  const grouped = new Map();
  for (const c of eligible) {
    const rows = grouped.get(c.id) ?? [];
    rows.push(c); grouped.set(c.id, rows);
  }
  const catalog = [...grouped.values()].filter((rows) => rows.every((c) => JSON.stringify(c) === JSON.stringify(rows[0])))
    .map((rows) => rows[0]);
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const artists = new Map(), tagCounts = new Map(), recent = new Set();
  let weight = 0;
  const signal = (id, w) => {
    const c = byId.get(identity(id)); if (!c) return;
    weight += w;
    artists.set(c.artistKey, (artists.get(c.artistKey) ?? 0) + w);
    for (const tag of c.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + w);
  };
  for (const id of new Set(list(library).map((l) => identity(l?.song)).filter(Boolean))) signal(id, 1);
  const seenEvents = new Set();
  for (const e of list(events)) {
    if (e?.kind !== "song_play" || e.completed !== true) continue;
    const at = instant(e.at);
    if (!Number.isFinite(at) || at > now || now - at > 30 * DAY) continue;
    // Stored event IDs deduplicate retries; distinct plays without IDs still count.
    if (text(e.id)) { if (seenEvents.has(e.id)) continue; seenEvents.add(e.id); }
    signal(e.song, 2);
    if (now - at <= 7 * DAY) recent.add(identity(e.song));
  }
  const popularity = new Map();
  for (const p of list(popular)) if (p?.kind === "song" && identity(p.id) && number(p.athletes))
    popularity.set(identity(p.id), Math.max(popularity.get(identity(p.id)) ?? 0, p.athletes));
  const basis = weight ? "taste" : "popular-fallback";
  const favoriteWeight = Math.max(0, ...tagCounts.values());
  for (const c of catalog) {
    c.discovery = !artists.has(c.artistKey) && c.tags.some(tag => tagCounts.get(tag) === favoriteWeight);
    const affinity = weight ? (2 * (artists.get(c.artistKey) ?? 0)
      + (c.tags.reduce((sum, t) => sum + (tagCounts.get(t) ?? 0), 0) / Math.max(1, c.tags.length))) / weight : 0;
    c.preference = [affinity, recent.has(c.id) ? 0 : 1, popularity.get(c.id) ?? 0, c.plays, c.downloads];
  }
  catalog.sort((a, b) => -tupleCompare(a.preference, b.preference) || compare(a.id, b.id));
  return { catalog, basis };
}

function tupleCompare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return compare(a[i], b[i]);
  return 0;
}

// Input is the checked subset, never the entire ranked snapshot.
export function composeRankedWorkout({ ranked, basis }) {
  const pool = ranked.slice(0, POOL_SIZE).map(({ id, song, score, discovery, reason }) => {
    const { provider, mapId, title, artist, seconds, nps, npsDifficulty, artistKeys, genres } = song;
    return { id, artistKeys, genres, discovery, preference: [score],
      song: { provider, mapId, title, artist, seconds, nps, npsDifficulty, reason } };
  });
  return buildWorkout(pool, basis, 'for-you-v2');
}

// Replay only needs feasibility, not the highest-scoring order.
export function canBuildWorkout(pool, algorithmVersion) {
  const rows = pool.slice(0, POOL_SIZE);
  return buildWorkout(algorithmVersion === 'for-you-v2' ? rows.map(row => ({ ...row, artistKeys: row.song.artistKeys })) : rows,
    null, algorithmVersion, true).state === 'ready';
}

function buildWorkout(pool, basis, algorithmVersion, firstOnly = false) {
  const ranked = algorithmVersion === 'for-you-v2';
  let best = null, bestScore = null, bestKey = "";
  const visit = (sequence, seconds) => {
    if (sequence.length >= 3 && seconds >= 900) {
      const values = sequence.map((c) => c.song.nps);
      if (values.filter((n) => n < values[0]).length <= 1 && values.at(-1) < Math.max(...values)) {
        if (firstOnly) { best = sequence; return; }
        const score = sequence[0].preference.map((_, i) => sequence.reduce((sum, c) => sum + c.preference[i], 0) / sequence.length);
        // Reserve one spot only when the whole workout fits. No bonus for more.
        const discoveries = sequence.filter(c => c.discovery);
        if (ranked && basis === 'popular-fallback') {
          score.unshift(new Set(sequence.map(c => c.genres?.[0]).filter(Boolean)).size);
        } else if (ranked) {
          score.unshift(discoveries.length ? 1 : 0, Math.max(...discoveries.map(c => c.preference[0])), -discoveries.length);
        } else score.unshift(discoveries.length ? 1 : 0);
        score.push(sequence.length);
        const key = sequence.map((c) => c.id).join("|");
        const cmp = bestScore ? tupleCompare(score, bestScore) : 1;
        if (cmp > 0 || (cmp === 0 && compare(key, bestKey) < 0)) {
          best = [...sequence]; bestScore = score; bestKey = key;
        }
      }
    }
    if (sequence.length === 4) return;
    for (const c of pool) {
      if (seconds + c.song.seconds > 1500 || sequence.some(s => s.id === c.id ||
        (ranked ? s.artistKeys.some(key => c.artistKeys.includes(key)) : s.duplicate === c.duplicate))) continue;
      const step = c.song.nps - (sequence.at(-1)?.song.nps ?? c.song.nps);
      if ((ranked ? Math.abs(step) : step) > 1.6 + 1e-12) continue;
      visit([...sequence, c], seconds + c.song.seconds);
      if (firstOnly && best) return;
    }
  };
  visit([], 0);
  // Only the best eligible song occupies the discovery slot. Other matches
  // can still be necessary to complete the workout curve.
  const discovery = ranked && !firstOnly && best?.filter(c => c.discovery)
    .sort((a, b) => b.preference[0] - a.preference[0] || compare(a.id, b.id))[0];
  return { state: best ? "ready" : "insufficient_catalog", basis, workout: best ? {
    title: "For You", songs: best.map(c => ({ ...c.song, ...(c === discovery ? { discovery: true } : {}) })),
    totalSeconds: best.reduce((sum, c) => sum + c.song.seconds, 0), algorithmVersion,
  } : null };
}
