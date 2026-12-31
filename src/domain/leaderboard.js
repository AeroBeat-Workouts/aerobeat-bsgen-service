import { randomUUID } from "node:crypto";
import { BEATSAVER_MAP_ID, canonicalMapId, isTestAccount } from "./activity.js";
import { checkHandleName, currentBand } from "./friends.js";
import { getFriendsModeration } from "./friends-moderation.js";
import { ServiceError } from "./errors.js";
import { publicAppearance } from "./profile-appearance.js";
import { stationTotals, stationRows } from './radio-stats.js';

// Uniform selections have one canonical spelling, even when sent once per song.
function selection(value, allowed, count) {
  const parts = typeof value === "string" ? value.split(",") : [];
  if ((parts.length !== 1 && parts.length !== count) || parts.some(v => !allowed.includes(v)))
    throw new ServiceError("invalid_request", "invalid leaderboard selection");
  return new Set(parts).size === 1 ? parts[0] : value;
}

// cylm5 (Derrick, Dec 31): verified adults are on Global by default. An explicit opt-out is
// stored; an explicit opt-in mints a fresh epoch so withdrawn scores never return.
const DEFAULT_EPOCH = "default";
export const globalEpochOf = profile => profile?.globalEpoch ?? (profile?.globalOptOut === true ? null : DEFAULT_EPOCH);

const validSong = id => typeof id === "string" && /^[A-Za-z0-9_:-][A-Za-z0-9_.:-]{0,127}$/.test(id);
const byPoints = (a, b) => b.points - a.points || a.sk.localeCompare(b.sk);

function songDetails({ grade, accuracy, feverKept }) {
  return {
    ...(grade !== undefined ? { grade } : {}),
    ...(accuracy !== undefined ? { accuracy } : {}),
    ...(feverKept !== undefined ? { feverKept } : {}),
  };
}

function addRow(rows, handle, { points, achievedAt }, athlete) {
  const previous = rows.at(-1);
  const rank = previous?.points === points ? previous.rank : rows.length + 1;
  rows.push({ rank, handle, points, ...(achievedAt ? { achievedAt } : {}), ...publicAppearance(athlete) });
}

export function createLeaderboard({ social, athletes, playlists, uploadAccess, now = Date.now }) {
  async function access(id, viewer) {
    if (/[a-f0-9]{64}/i.test(id) || /^upload:/i.test(id)) return null;
    if (!/^upload-/i.test(id)) return "catalog";
    return await uploadAccess?.(id, viewer) === "public" ? "upload" : null;
  }

  async function board(id, choices) {
    const p = await playlists.get(id);
    if (p?.status !== "scheduled" || !p.date || p.date > await playlists.today() || !p.songs?.length)
      throw new ServiceError("provider_not_found", "playlist unavailable");
    const n = p.songs.length;
    const mode = selection(choices?.mode, ["flow", "boxing", "mixed"], n);
    const difficulty = selection(choices?.difficulty, ["auto", "1", "2", "3", "4", "5"], n);
    const provider = selection(choices?.provider, ["aerobeat", "beatsaver"], n);
    return { key: `global#${id}#${mode}#${difficulty}#${provider}`, songs: p.songs, levels: difficulty.split(",") };
  }

  async function current(id) {
    const [profile, athlete, moderation] = await Promise.all([
      social.getProfile(id), athletes.get(id), getFriendsModeration(social, id),
    ]);
    let eligible = Boolean(athlete && !isTestAccount(athlete) && !moderation.restricted &&
      currentBand(profile, now()) === "adult" && /^\d{4}$/.test(profile.number));
    if (eligible) {
      try { checkHandleName(profile.handle); } catch { eligible = false; }
    }
    return { profile, athlete, eligible, enabled: eligible && Boolean(globalEpochOf(profile)) };
  }

  async function globalTop(keys, prefix) {
    const rows = [], shown = new Set();
    const boards = await Promise.all(keys.map(key => social.query(key, prefix)));
    for (const best of boards.flat().sort((a, b) => byPoints(a, b) || (a.achievedAt ?? '').localeCompare(b.achievedAt ?? ''))) {
      if (shown.has(best.athleteId)) continue;
      const { profile, athlete, enabled } = await current(best.athleteId);
      if (!enabled || globalEpochOf(profile) !== best.epoch) continue;
      shown.add(best.athleteId);
      addRow(rows, `${profile.handle}#${profile.number}`, best, athlete);
      if (rows.length === 10) break;
    }
    return { rows };
  }

  async function activeFriend(id) {
    const p = await social.getProfile(id);
    if (!p?.enabled || !["teen", "adult"].includes(currentBand(p, now())) ||
        (await getFriendsModeration(social, id)).restricted) return null;
    return p;
  }

  return {
    async recordStation(event) {
      const { athleteId, stationId, completionId, at, durationSec, completed, feverSec, score } = event;
      if (athleteId === 'admin-token' || !completionId || !(durationSec > 0)) return;
      const { profile, enabled } = await current(athleteId);
      // checkRadioPlay supplies the canonical station/date/slot ID, even on retries.
      await social.putIfAbsent(`station#${stationId}`, `play#${athleteId}#${completionId}`, {
        athleteId, at, durationSec, completed, points: score?.points ?? 0,
        ...(score?.accuracy !== undefined ? { accuracy: score.accuracy } : {}),
        ...(feverSec !== undefined ? { feverSec } : {}),
        ...(enabled && !isTestAccount(event) ? { epoch: globalEpochOf(profile) } : {}),
      });
    },

    async station(id, viewer, tz) {
      const time = now(), plays = new Map();
      for (const play of await social.query(`station#${id}`, 'play#')) {
        if (!plays.has(play.athleteId)) plays.set(play.athleteId, []);
        plays.get(play.athleteId).push(play);
      }
      const mine = stationTotals(plays.get(viewer) ?? [], time, tz);
      const friends = [], global = [];
      const edges = await activeFriend(viewer) ? await social.query(`ath#${viewer}`, 'friend#') : null;
      const contacts = new Set(edges?.map(edge => edge.sk.slice(7)));
      for (const [athleteId, records] of plays) {
        const self = edges && athleteId === viewer;
        const shared = records.some(play => play.epoch);
        if (!self && !shared && !contacts.has(athleteId)) continue;
        if (athleteId !== viewer && (await social.get(`ath#${viewer}`, `block#${athleteId}`) ||
            await social.get(`ath#${athleteId}`, `block#${viewer}`))) continue;
        let friendName = self ? 'You' : null;
        if (!self && contacts.has(athleteId)) {
          const p = await activeFriend(athleteId);
          if (p?.share?.bests && p.handle && p.number && await social.get(`ath#${athleteId}`, `friend#${viewer}`)) {
            friendName = `${p.handle}#${p.number}`;
          }
        }
        if (!friendName && !shared) continue;
        const state = shared ? await current(athleteId) : null;
        const athlete = state ? state.athlete : await athletes.get(athleteId);
        const { profileIconId } = publicAppearance(athlete);
        if (friendName) friends.push({ athleteId, name: friendName, profileIconId, ...(self ? mine : stationTotals(records, time, tz)) });
        if (state?.enabled) {
          const { profile } = state;
          const visible = records.filter(play => play.epoch === globalEpochOf(profile));
          if (visible.length) global.push({ athleteId, name: `${profile.handle}#${profile.number}`, profileIconId, ...stationTotals(visible, time, tz) });
        }
      }
      return { ...mine, leaderboards: { friends: stationRows(friends, viewer), global: stationRows(global, viewer) } };
    },

    async song(id, audience, viewer) {
      if (!validSong(id)) throw new ServiceError("invalid_request", "invalid song ID");
      if (!await access(id, viewer ?? null))
        throw new ServiceError("provider_not_found", "song unavailable");
      // Search previously wrote uppercase hex IDs while readiness used lowercase.
      const aliases = BEATSAVER_MAP_ID.test(id) ? new Set([id.toLowerCase(), id.toUpperCase(), id]) : [id];
      const keys = Array.from(aliases, alias => `song#${alias}`);
      if (audience === "global") return globalTop(keys, "global#");
      async function score(owner, kind) {
        const records = await Promise.all(keys.map(key => social.get(key, `${kind}#${owner}`)));
        return records.filter(Boolean).sort((a, b) => kind === 'latest'
          ? b.achievedAt.localeCompare(a.achievedAt)
          : b.points - a.points || a.achievedAt.localeCompare(b.achievedAt))[0];
      }
      const rows = [];
      if (audience === "personal") {
        const [best, latest] = await Promise.all([score(viewer, 'best'), score(viewer, 'latest')]);
        if (best) {
          addRow(rows, "Best", best);
          Object.assign(rows[0], songDetails(best));
        }
        if (latest) addRow(rows, "Latest", latest);
        return { rows };
      }
      if (audience !== "friends" || !await activeFriend(viewer)) throw new ServiceError("forbidden_tier", "Friends must be enabled and unrestricted");
      const edges = await social.query(`ath#${viewer}`, "friend#");
      const bests = await Promise.all([viewer, ...edges.map(e => e.sk.slice(7))].map(async owner => {
        const best = await score(owner, 'best');
        if (!best) return null;
        if (owner === viewer) return { ...best, handle: "You", athlete: await athletes.get(owner) };
        const p = await activeFriend(owner);
        if (!p?.share?.bests || !p.handle || !p.number || !await social.get(`ath#${owner}`, `friend#${viewer}`) ||
            await social.get(`ath#${owner}`, `block#${viewer}`) || await social.get(`ath#${viewer}`, `block#${owner}`)) return null;
        return { ...best, handle: `${p.handle}#${p.number}`, athlete: await athletes.get(owner) };
      }));
      for (const best of bests.filter(Boolean).sort(byPoints)) addRow(rows, best.handle, best, best.athlete);
      return { rows };
    },

    async preference(id, update) {
      const { profile, eligible, enabled } = await current(id);
      if (update === undefined) return { enabled, eligible };
      if (typeof update?.enabled !== "boolean" || (update.enabled && !eligible))
        throw new ServiceError("invalid_request", "eligible adult profile and explicit choice required");
      // A new opt-in never revives scores from a previous period of sharing.
      if (profile && Boolean(globalEpochOf(profile)) !== update.enabled) {
        const next = { ...profile };
        if (update.enabled) { next.globalEpoch = randomUUID(); delete next.globalOptOut; }
        else { delete next.globalEpoch; next.globalOptOut = true; }
        if (!await social.putProfile(id, next, profile)) throw new ServiceError("input_stale", "reload profile");
      }
      return { enabled: update.enabled, eligible };
    },

    async record(event, body) {
      const run = body.leaderboard;
      if (!run || !event.completionId || body.completed !== true || body.partial !== false ||
          isTestAccount(event) || (event.context && event.context !== "workout")) return false;
      if (event.kind === "song_play") {
        const points = event.score?.points;
        if (event.athleteId === "admin-token" || !validSong(run.id) || !Number.isInteger(points) || !event.song) return false;
        const id = event.song.startsWith('beatsaver:') ? canonicalMapId(run.id) : run.id;
        if (event.song !== id && event.song.slice(event.song.indexOf(":") + 1) !== id) return false;
        const scope = await access(id, event.athleteId);
        if (!scope || (scope === "catalog" && /^upload:/i.test(event.song))) return false;
        const { profile, enabled } = await current(event.athleteId);
        const details = /^(beatsaver|aerobeat):/.test(event.song) ? songDetails(event.score) : {};
        return social.recordSong(`song#${id}`, event.athleteId, event.completionId, points, event.at, enabled ? globalEpochOf(profile) : null, details);
      }
      if (event.kind !== "playlist_play" || event.playlist !== body.playlist) return false;
      const { profile, enabled } = await current(event.athleteId);
      if (!enabled) return false;
      const { key, songs, levels } = await board(event.playlist, run);
      if (!Array.isArray(run.songs) || run.songs.length !== songs.length) return false;
      let points = 0, seconds = 0;
      for (const [i, song] of songs.entries()) {
        const result = run.songs[i];
        if (!result || result.id !== (song.mapId ?? song.id) || !Number.isInteger(result.points) || result.points < 0) return false;
        if ((levels[i] ?? levels[0]) === "auto" && ![1, 2, 3, 4, 5].includes(result.difficulty)) return false;
        points += result.points;
        seconds += Number(song.seconds) || 0;
      }
      if (points > 1e9 || points !== body.score?.points || !Number.isInteger(body.durationSec) || body.durationSec <= 0 ||
          body.durationSec > 21600 || (seconds && (body.durationSec < seconds * 0.8 || body.durationSec > seconds * 1.2))) return false;
      return social.recordGlobal(key, event.athleteId, event.completionId, points, globalEpochOf(profile));
    },

    /**
     * Workout-history removal (bfbg.50): take one deleted run off this athlete's boards and rebuild
     * from what remains. Only rows the removed run produced change; other athletes are untouched.
     * Finish rows written since bfbg.50 store their board, points, time, epoch and details. Older
     * finish rows store only the run id, so (documented limits, nothing is invented):
     * - song boards: an older remaining run is rebuilt from its own song_play event (points, time,
     *   details); its sharing epoch was never stored, so it can refill best#/latest# but not global#;
     * - playlist boards: an older removed run's board is found by scanning that playlist's boards for
     *   this athlete's best at the removed points (a full social-table scan, only for old rows); older
     *   remaining runs are not candidates because their board was never stored.
     * @param {string} athleteId @param {any[]} removed @param {any[]} remaining
     */
    async forgetRun(athleteId, removed, remaining) {
      for (const e of removed) {
        if (e.context === 'radio' && e.stationId && e.completionId) await social.del(`station#${e.stationId}`, `play#${athleteId}#${e.completionId}`);
      }
      const gone = new Set(removed.map(e => e.completionId).filter(Boolean));
      if (!gone.size || !social.listFinishes || !social.removeFinish) return;
      const firstOf = (events, kind, completionId) => events.filter(e => e.kind === kind && e.completionId === completionId)
        .sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0)[0];

      // Song boards.
      const songBoards = song => {
        const id = String(song).slice(String(song).indexOf(':') + 1);
        return BEATSAVER_MAP_ID.test(id) ? [...new Set([id.toLowerCase(), id.toUpperCase(), id])].map(x => `song#${x}`) : [`song#${id}`];
      };
      const candidate = (f, events) => {
        if (f.board) return { boards: [f.board], points: f.points, achievedAt: f.achievedAt, epoch: f.epoch ?? null, details: songDetails(f) };
        const e = firstOf(events, 'song_play', f.completionId);
        if (!e?.song || !Number.isInteger(e.score?.points)) return null;
        return { boards: songBoards(e.song), points: e.score.points, achievedAt: e.at, epoch: undefined,
          details: /^(beatsaver|aerobeat):/.test(e.song) ? songDetails(e.score) : {} };
      };
      const [songs, globals] = await Promise.all([social.listFinishes('song', athleteId), social.listFinishes('global', athleteId)]);
      const left = songs.filter(f => !gone.has(f.completionId)).map(f => candidate(f, remaining)).filter(Boolean);
      /** @type {Map<string, Set<string>>} board → removed achievedAt values */
      const touched = new Map();
      for (const f of songs.filter(f => gone.has(f.completionId))) {
        const c = candidate(f, removed);
        for (const board of c?.boards ?? []) (touched.get(board) ?? touched.set(board, new Set()).get(board)).add(c.achievedAt);
      }
      for (const [board, removedAt] of touched) {
        const pool = left.filter(c => c.boards.includes(board));
        for (const kind of ['best', 'latest', 'global']) {
          const sk = `${kind}#${athleteId}`;
          const row = await social.get(board, sk);
          // Only a row this run wrote changes; a row from an unreadable older run is left as it is.
          if (!row || !removedAt.has(row.achievedAt)) continue;
          const options = kind === 'global' ? pool.filter(c => c.epoch && c.epoch === row.epoch) : pool;
          const pick = options.reduce((p, c) => !p ? c : kind === 'latest'
            ? (c.achievedAt > p.achievedAt ? c : p)
            : (c.points > p.points || (c.points === p.points && c.achievedAt < p.achievedAt) ? c : p), null);
          if (!pick) { await social.del(board, sk); continue; }
          await social.put(board, sk, { athleteId, points: pick.points, achievedAt: pick.achievedAt, epoch: pick.epoch ?? null, sk,
            ...(kind === 'best' ? pick.details : {}) });
        }
      }

      // Playlist global boards: one best per athlete, board and sharing epoch.
      const kept = globals.filter(f => !gone.has(f.completionId));
      const oldPoints = (k, playlist) => {
        const e = firstOf(remaining, 'playlist_play', k.completionId);
        return e?.playlist === playlist ? e.score?.points : undefined;
      };
      for (const f of globals.filter(f => gone.has(f.completionId))) {
        const e = firstOf(removed, 'playlist_play', f.completionId);
        const playlist = e?.playlist, points = f.board ? f.points : e?.score?.points;
        if (!Number.isInteger(points) || (!f.board && !playlist)) continue;
        // An older remaining run of this playlist at the same points may own the row: keep it.
        if (playlist && kept.some(k => !k.board && oldPoints(k, playlist) === points)) continue;
        const rows = f.board ? [{ pk: f.board, sk: `best#${athleteId}#${f.epoch}` }]
          : (await social.scan(`global#${playlist}#`)).filter(r => r.athleteId === athleteId && String(r.sk).startsWith(`best#${athleteId}#`) && r.points === points);
        for (const { pk: board, sk } of rows) {
          const row = await social.get(board, sk);
          if (!row || row.points > points) continue; // absent, or another run holds this best
          const best = kept.filter(k => k.board === board && k.epoch === row.epoch && Number.isInteger(k.points))
            .reduce((p, k) => !p || k.points > p.points ? k : p, null);
          if (best) await social.put(board, sk, { athleteId, points: best.points, epoch: row.epoch });
          else await social.del(board, sk);
        }
      }
      // Finish rows last: a retried removal after a failure still finds them and rebuilds the same way.
      for (const f of songs) if (gone.has(f.completionId)) await social.removeFinish('song', athleteId, f.completionId);
      for (const f of globals) if (gone.has(f.completionId)) await social.removeFinish('global', athleteId, f.completionId);
    },

    async top(id, choices) {
      const { key } = await board(id, choices);
      return globalTop([key], "best#");
    },
  };
}
