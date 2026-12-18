import { randomUUID } from "node:crypto";
import { isTestAccount } from "./activity.js";
import { checkHandleName, currentBand } from "./friends.js";
import { getFriendsModeration } from "./friends-moderation.js";
import { ServiceError } from "./errors.js";

// Uniform selections have one canonical spelling, even when sent once per song.
function selection(value, allowed, count) {
  const parts = typeof value === "string" ? value.split(",") : [];
  if ((parts.length !== 1 && parts.length !== count) || parts.some(v => !allowed.includes(v)))
    throw new ServiceError("invalid_request", "invalid leaderboard selection");
  return new Set(parts).size === 1 ? parts[0] : value;
}

const validSong = id => typeof id === "string" && /^[A-Za-z0-9_:-][A-Za-z0-9_.:-]{0,127}$/.test(id);
const byPoints = (a, b) => b.points - a.points || a.sk.localeCompare(b.sk);

function addRow(rows, handle, { points, achievedAt }) {
  const previous = rows.at(-1);
  const rank = previous?.points === points ? previous.rank : rows.length + 1;
  rows.push({ rank, handle, points, ...(achievedAt ? { achievedAt } : {}) });
}

export function createLeaderboard({ social, athletes, playlists, uploadAccess, now = Date.now }) {
  async function access(id, viewer) {
    if (/[a-f0-9]{64}/i.test(id) || /^upload:/i.test(id)) return null;
    if (!/^upload-/i.test(id)) return "catalog";
    const scope = await uploadAccess?.(id, viewer);
    return scope === "public" || (scope === "personal" && viewer) ? scope : null;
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
    return { profile, eligible, enabled: eligible && Boolean(profile.globalEpoch) };
  }

  async function globalTop(key, prefix) {
    const rows = [];
    for (const best of (await social.query(key, prefix)).sort(byPoints)) {
      const { profile, enabled } = await current(best.athleteId);
      if (!enabled || profile.globalEpoch !== best.epoch) continue;
      addRow(rows, `${profile.handle}#${profile.number}`, best);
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
    async song(id, audience, viewer) {
      if (!validSong(id)) throw new ServiceError("invalid_request", "invalid song ID");
      const scope = await access(id, viewer);
      if (!scope || (scope === "personal" && audience !== "personal"))
        throw new ServiceError("provider_not_found", "song unavailable");
      const key = `song#${id}`;
      if (audience === "global") return globalTop(key, "global#");
      const rows = [];
      if (audience === "personal") {
        // Only the athlete can see finishes earned before an upload became public.
        const keys = scope === "catalog" ? [key] : [key, `song-private#${id}`];
        const [bests, lasts] = await Promise.all(["best", "latest"].map(type =>
          Promise.all(keys.map(k => social.get(k, `${type}#${viewer}`)))));
        const best = bests.filter(Boolean).sort(byPoints)[0];
        const latest = lasts.filter(Boolean).sort((a, b) => b.achievedAt.localeCompare(a.achievedAt))[0];
        if (best) addRow(rows, "Best", best);
        if (latest) addRow(rows, "Latest", latest);
        return { rows };
      }
      if (audience !== "friends" || !await activeFriend(viewer)) throw new ServiceError("forbidden_tier", "Friends must be enabled and unrestricted");
      const edges = await social.query(`ath#${viewer}`, "friend#");
      const bests = await Promise.all([viewer, ...edges.map(e => e.sk.slice(7))].map(async owner => {
        const best = await social.get(key, `best#${owner}`);
        if (!best) return null;
        if (owner === viewer) return { ...best, handle: "You" };
        const p = await activeFriend(owner);
        if (!p?.share?.bests || !p.handle || !p.number || !await social.get(`ath#${owner}`, `friend#${viewer}`) ||
            await social.get(`ath#${owner}`, `block#${viewer}`) || await social.get(`ath#${viewer}`, `block#${owner}`)) return null;
        return { ...best, handle: `${p.handle}#${p.number}` };
      }));
      for (const best of bests.filter(Boolean).sort(byPoints)) addRow(rows, best.handle, best);
      return { rows };
    },

    async preference(id, update) {
      const { profile, eligible, enabled } = await current(id);
      if (update === undefined) return { enabled, eligible };
      if (typeof update?.enabled !== "boolean" || (update.enabled && !eligible))
        throw new ServiceError("invalid_request", "eligible adult profile and explicit choice required");
      // A new opt-in never revives scores from a previous period of sharing.
      if (Boolean(profile?.globalEpoch) !== update.enabled) {
        const next = { ...profile };
        if (update.enabled) next.globalEpoch = randomUUID();
        else delete next.globalEpoch;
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
        if (event.athleteId === "admin-token" || !validSong(run.id) || !Number.isInteger(points) ||
            !event.song || (event.song !== run.id && event.song.slice(event.song.indexOf(":") + 1) !== run.id)) return false;
        const scope = await access(run.id, event.athleteId);
        if (!scope || (scope === "catalog" && /^upload:/i.test(event.song))) return false;
        if (scope === "personal")
          return social.recordSong(`song-private#${run.id}`, event.athleteId, event.completionId, points, event.at, null);
        const { profile, enabled } = await current(event.athleteId);
        return social.recordSong(`song#${run.id}`, event.athleteId, event.completionId, points, event.at, enabled ? profile.globalEpoch : null);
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
      return social.recordGlobal(key, event.athleteId, event.completionId, points, profile.globalEpoch);
    },

    async top(id, choices) {
      const { key } = await board(id, choices);
      return globalTop(key, "best#");
    },
  };
}
