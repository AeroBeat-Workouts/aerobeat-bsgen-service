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

export function createLeaderboard({ social, athletes, playlists, now = Date.now }) {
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

  return {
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
      if (!run || event.kind !== "playlist_play" || !event.completionId || body.completed !== true || body.partial !== false ||
          event.playlist !== body.playlist || isTestAccount(event) || (event.context && event.context !== "workout")) return false;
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
      const bests = await social.query(key, "best#");
      const rows = [];
      for (const best of bests.sort((a, b) => b.points - a.points || a.sk.localeCompare(b.sk))) {
        const { profile, enabled } = await current(best.athleteId);
        if (!enabled || profile.globalEpoch !== best.epoch) continue;
        const previous = rows.at(-1);
        const rank = previous?.points === best.points ? previous.rank : rows.length + 1;
        rows.push({ rank, handle: `${profile.handle}#${profile.number}`, points: best.points });
        if (rows.length === 10) break;
      }
      return { rows };
    },
  };
}
