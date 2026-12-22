import { canonicalSongKey, isTestAccount, popularity } from './activity.js';
import { buildRecsSnapshot, completedAthleteCounts } from './recs-snapshot.js';
import { nextWave, rankSongs } from './recs-rank.js';
import { v1Seeds } from './for-you-service.js';
import { canBuildWorkout, rankV1 } from './for-you-workout.js';
import { replayMetrics } from './recs-metrics.js';

const DAY = 86_400_000;

function insufficient(ranking) {
  const first = nextWave(ranking);
  if (canBuildWorkout(first, 'for-you-v2')) return false;
  const second = nextWave(ranking, new Set(first.map(row => row.id)));
  return !second.length || !canBuildWorkout([...first, ...second], 'for-you-v2');
}

// The caller supplies catalog metadata as of the split and a 30-day activity
// window. The exclusive end makes adjacent windows and midnight unambiguous.
export function replayRecommendations({ catalog, songInfo, events, picks = [], saves = [], endMs }) {
  const start = endMs - 30 * DAY, split = endMs - 7 * DAY, at = split - 1;
  const asOf = new Date(at).toISOString();
  const training = [], histories = new Map();
  for (const event of events) {
    const ms = Date.parse(event.at);
    if (!(ms >= start && ms < endMs) || !event.athleteId || isTestAccount(event) ||
        event.kind !== 'song_play' || !/^beatsaver:[a-f0-9]{1,16}$/i.test(event.song)) continue;
    if (!histories.has(event.athleteId)) histories.set(event.athleteId, { plays: [], test: [], library: [], saves: [], seen: new Set() });
    const history = histories.get(event.athleteId);
    const song = canonicalSongKey(event.song.toLowerCase());
    if (ms < split) {
      const play = { ...event, song };
      training.push(play);
      history.plays.push(play);
      history.seen.add(song);
    } else if (event.completed === true) history.test.push({ song, ms });
  }
  for (const [rows, field] of [[picks, 'library'], [saves, 'saves']]) {
    for (const row of rows) {
      // The adapter attaches the partition owner when flattening per-user lists.
      const owner = row.athlete ?? row.athleteId;
      if (!owner) throw new TypeError('Replay library signals require an owner');
      const timestamp = row.addedAt ?? row.at;
      const ms = Date.parse(timestamp);
      if (ms >= start && ms < split) histories.get(owner)?.[field].push({ ...row, at: timestamp });
    }
  }
  const snapshot = buildRecsSnapshot({ catalog, songInfo, date: asOf.slice(0, 10), builtAt: asOf,
    athleteCounts: completedAthleteCounts(training) });
  const known = new Map(Object.entries(snapshot.songs));
  const popular = popularity(training);
  const cold = rankSongs({ snapshot, nowMs: at });
  const popularTop = cold.ranked.slice(0, 25).map(row => row.id);
  const popularInsufficient = insufficient(cold);
  const rows = [];
  for (const { plays, test, library, saves, seen } of histories.values()) {
    if (!test.length) continue;
    const fresh = [];
    for (const { song } of test.sort((a, b) => a.ms - b.ms)) {
      if (!seen.has(song)) fresh.push(song);
      seen.add(song);
    }
    function measure(top, insufficient) {
      return { top, insufficient, hits: test.filter(row => top.includes(row.song)).length,
        newHits: fresh.filter(song => top.includes(song)).length };
    }
    const candidates = v1Seeds({ known, events: plays, popularity: popular, library, at }).map(id => {
      const song = known.get(id);
      return { ...song, tags: songInfo.get(id).tags, eligible: true, visibility: 'public',
        charts: [{ characteristic: 'Standard', difficulty: song.npsDifficulty, nps: song.nps }] };
    });
    const v1 = rankV1({ candidates, events: plays, library, popular, asOf }).catalog;
    const v2 = rankSongs({ snapshot, events: plays, picks: library.filter(p => !p.via || p.via === 'pick'), saves, nowMs: at });
    rows.push({ completions: test.length, newSongs: fresh.length,
      v1: measure(v1.map(row => row.id), !canBuildWorkout(v1, 'for-you-v1')),
      v2: measure(v2.ranked.slice(0, 25).map(row => row.id), insufficient(v2)),
      popularity: measure(popularTop, popularInsufficient) });
  }
  return replayMetrics(rows, cold.ranked.length);
}
