// @ts-check
// Friends, slice 4: what friends see. Plan: aerobeat-web-assembly/.plans/2026-12-01-friends-design.md §3–§5.
//
// Each athlete with a friends profile keeps one `summary` item, updated on every activity
// post: streak, this week's minutes, playlist bests, the last 20 workouts and 26 weeks of
// totals (for paid trend charts). Friends read only summaries, filtered by the owner's
// share switches, and never see times: only "today", "this week" or "earlier".
//
// A playlist best is the total points of one full play: a finished playlist_play that is
// not partial (no skips or rewinds). Comparisons are friendly: no ranks, no positions.

export const REACTIONS = ["thumbs_up", "hundred", "high_five", "heart", "fire"]; // 👍 💯 🙌 ❤️ 🔥
import { createHash } from "node:crypto";
import { getFriendsModeration } from "./friends-moderation.js";
import { isPrivateActivityKey } from "./activity.js";

// Filter on read: older summaries and the owner's own history retain private keys.
const shareableWorkout = (/** @type {any} */ r) => !isPrivateActivityKey(r.playlist) && !isPrivateActivityKey(r.song);
const sharedBests = (/** @type {any} */ s) => Object.entries(s?.bests ?? {}).filter(([key]) => !isPrivateActivityKey(key));

// Activity ids start with the exact timestamp, so friends get an opaque workout id instead.
export const workoutId = (/** @type {string} */ eventId) => createHash("sha256").update(String(eventId)).digest("base64url").slice(0, 12);
const RECENT = 20, WEEKS = 26, BESTS = 50;
const err = (/** @type {string} */ code, /** @type {string} */ m) => Object.assign(new Error(m), { code });

// Day boundary shared with the daily playlist: 05:00 UTC (midnight US Eastern).
export const dayOf = (/** @type {number} */ t) => new Date(t - 5 * 3_600_000).toISOString().slice(0, 10);
/** ISO week key "2026-W49" (Monday start) for a day string. @param {string} d */
export function weekOf(d) {
  const t = new Date(`${d}T00:00:00Z`); const dow = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - dow + 3); // Thursday of this week decides the year
  const y = t.getUTCFullYear(), first = new Date(Date.UTC(y, 0, 4));
  const w = 1 + Math.round(((t.getTime() - first.getTime()) / 86_400_000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(w).padStart(2, "0")}`;
}
const addDays = (/** @type {string} */ d, /** @type {number} */ n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** "today", "this week" or "earlier": the only time friends ever see. @param {string} d @param {number} now */
export function when(d, now) {
  const today = dayOf(now);
  if (d === today) return "today";
  return weekOf(d) === weekOf(today) ? "this week" : "earlier";
}

/** Fold one activity event into a summary. Pure. @param {any} s @param {any} e */
export function applyEvent(s, e) {
  const out = { streakDays: 0, lastDay: null, weeks: {}, bests: {}, recent: [], ...(s ?? {}) };
  out.weeks = { ...out.weeks }; out.bests = { ...out.bests }; out.recent = [...out.recent];
  if (e.kind !== "song_play" && e.kind !== "playlist_play") return out;
  const t = Date.parse(e.at), d = dayOf(t), wk = weekOf(d);
  const minutes = Math.round((e.durationSec ?? 0) / 6) / 10, points = Number(e.score?.points ?? 0);
  if (e.kind === "song_play") {
    const w = { minutes: 0, songs: 0, points: 0, ...(out.weeks[wk] ?? {}) };
    out.weeks[wk] = { minutes: Math.round((w.minutes + minutes) * 10) / 10, songs: w.songs + 1, points: w.points + points };
    if (e.completed !== false) {
      if (out.lastDay !== d) out.streakDays = out.lastDay === addDays(d, -1) ? out.streakDays + 1 : 1;
      out.lastDay = d > (out.lastDay ?? "") ? d : out.lastDay;
    }
    if (!e.playlist) out.recent.unshift({ id: workoutId(e.id), song: e.song, minutes, points, day: d });
  }
  if (e.kind === "playlist_play" && e.completed === true) {
    out.recent.unshift({ id: workoutId(e.id), playlist: e.playlist, minutes, points, day: d, ...(e.partial ? { partial: true } : {}) });
    const cur = out.bests[e.playlist];
    if (e.partial !== true && points > 0 && (!cur || points > cur.points)) out.bests[e.playlist] = { points, day: d };
  }
  out.recent = out.recent.slice(0, RECENT);
  out.weeks = Object.fromEntries(Object.entries(out.weeks).sort(([a], [b]) => b.localeCompare(a)).slice(0, WEEKS));
  out.bests = Object.fromEntries(Object.entries(out.bests).sort(([, a], [, b]) => /** @type {any} */ (b).day.localeCompare(/** @type {any} */ (a).day)).slice(0, BESTS));
  return out;
}

/**
 * The summary that folding these events in time order gives (bfbg.50 history removal). Pure.
 * Same fold as onActivity; failed radio loads were never folded, so they are skipped here too.
 * @param {any[]} events
 */
export function rebuildFriendSummary(events) {
  const ordered = events.filter((e) => !e.loadFailed).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return ordered.reduce((s, e) => applyEvent(s, e), applyEvent(null, {}));
}

/** The streak as of now (0 once a whole day was missed). @param {any} s @param {number} now */
export const liveStreak = (s, now) => (s?.lastDay && s.lastDay >= addDays(dayOf(now), -1) ? s.streakDays : 0);

/**
 * What a friend may see of a summary, per the owner's share switches. No times, no ids of
 * other athletes, no calories, ratings or input.
 * @param {any} s @param {any} profile @param {number} now @param {number | null} score
 */
export function sharedView(s, profile, now, score) {
  const sh = profile?.share ?? {}; const wk = weekOf(dayOf(now));
  return {
    ...(sh.streak ? { streakDays: liveStreak(s, now) } : {}),
    ...(sh.week ? { week: { minutes: s?.weeks?.[wk]?.minutes ?? 0, songs: s?.weeks?.[wk]?.songs ?? 0 } } : {}),
    ...(sh.bests ? { bests: Object.fromEntries(sharedBests(s).map(([p, b]) => [p, { points: /** @type {any} */ (b).points, when: when(/** @type {any} */ (b).day, now) }])) } : {}),
    ...(sh.workouts ? { workouts: (s?.recent ?? []).filter(shareableWorkout).map((/** @type {any} */ r) => ({ id: r.id, ...(r.playlist ? { playlist: r.playlist } : { song: r.song }), minutes: r.minutes, points: r.points, when: when(r.day, now) })) } : {}),
    ...(sh.score && score !== null ? { score } : {}),
  };
}

/**
 * @param {{social: import("./friend-graph.js").SocialItems & {getProfile: (a: string) => Promise<any>},
 *   score?: (a: string) => Promise<number | null>, playlistTitle?: (id: string) => Promise<string | null>, now?: () => number}} o
 */
export function createFriendActivity({ social, score, playlistTitle, now = Date.now }) {
  const P = (/** @type {string} */ a) => `ath#${a}`;
  const getSummary = (/** @type {string} */ a) => social.get(P(a), "summary");
  const scoreOf = async (/** @type {string} */ a) => (score ? score(a).catch(() => null) : null);
  /** @param {string} a */
  async function mustBeActive(a) {
    const p = await social.getProfile(a);
    if (!p?.ageBand) throw err("age_required", "age is required first");
    if (!p.enabled) throw err("invalid_request", "turn Friends on first");
    return p;
  }
  /** Friends who are active, with profile, summary and handle. @param {string} a */
  async function circle(a) {
    const ids = (await social.query(P(a), "friend#")).map((x) => String(x.sk).slice(7));
    const rows = await Promise.all(ids.map(async (id) => {
      const p = await social.getProfile(id);
      if (!p?.ageBand || !p.enabled || (await getFriendsModeration(social, id)).restricted) return null;
      return { id, p, s: await getSummary(id), handle: p.handle ? `${p.handle}#${p.number}` : null };
    }));
    return /** @type {{id: string, p: any, s: any, handle: string | null}[]} */ (rows.filter(Boolean));
  }
  /** Reactions on an owner's workouts: Map eventId → [{from, emoji}]. @param {string} owner */
  async function reactionsOn(owner) {
    /** @type {Map<string, {from: string, emoji: string}[]>} */ const m = new Map();
    for (const r of await social.query(P(owner), "react#")) {
      const [, ev, from] = /** @type {RegExpMatchArray} */ (String(r.sk).match(/^react#(.+)#([^#]+)$/));
      if (!(await getFriendsModeration(social, from)).restricted) (m.get(ev) ?? m.set(ev, []).get(ev))?.push({ from, emoji: r.emoji });
    }
    return m;
  }

  return {
    /** Update the summary for a new activity event (only athletes with a friends profile). @param {any} e */
    async onActivity(e) {
      if (e.kind !== "song_play" && e.kind !== "playlist_play") return;
      const p = await social.getProfile(e.athleteId);
      if (!p?.ageBand) return;
      await social.put(P(e.athleteId), "summary", applyEvent(await getSummary(e.athleteId), e));
    },

    /**
     * Workout-history removal (bfbg.50): rebuild the summary from the remaining events and drop
     * reactions on the removed workouts. Only events since the Friends profile was created count,
     * as onActivity only started folding then (profiles without createdAt fold everything).
     * @param {string} a @param {any[]} removed @param {any[]} remaining
     */
    async forgetRun(a, removed, remaining) {
      const p = await social.getProfile(a);
      if (!p?.ageBand || !(await getSummary(a))) return;
      const since = typeof p.createdAt === "string" ? p.createdAt : "";
      await social.put(P(a), "summary", rebuildFriendSummary(remaining.filter((e) => e.at >= since)));
      const ids = new Set(removed.map((e) => workoutId(e.id)));
      for (const r of await social.query(P(a), "react#")) if (ids.has(String(r.sk).split("#")[1])) await social.del(P(a), r.sk);
    },

    /** Friends' shared summaries plus the weekly card (self first, then most recent play; no ranks). @param {string} a */
    async friendsView(a) {
      const me = await mustBeActive(a); const t = now(); const wk = weekOf(dayOf(t));
      const mine = await getSummary(a);
      const c = await circle(a);
      const cards = await Promise.all(c.map(async (f) => ({ athleteId: f.id, handle: f.handle, ...sharedView(f.s, f.p, t, f.p.share?.score ? await scoreOf(f.id) : null) })));
      const rows = c.filter((f) => f.p.share?.week).map((f) => ({ athleteId: f.id, handle: f.handle, minutes: f.s?.weeks?.[wk]?.minutes ?? 0, last: f.s?.lastDay ?? "" }));
      rows.sort((x, y) => y.last.localeCompare(x.last));
      const self = { athleteId: a, handle: me.handle ? `${me.handle}#${me.number}` : null, minutes: mine?.weeks?.[wk]?.minutes ?? 0, self: true };
      const total = Math.round((self.minutes + rows.reduce((n, r) => n + r.minutes, 0)) * 10) / 10;
      return { cards, week: { total, rows: [self, ...rows.map(({ last: _l, ...r }) => r)] } };
    },

    /** Friends' bests on one playlist, most recent first (no ranks). @param {string} a @param {string} playlist */
    async playlist(a, playlist) {
      await mustBeActive(a); const t = now();
      const mine = (await getSummary(a))?.bests?.[playlist] ?? null;
      const friends = isPrivateActivityKey(playlist) ? [] : (await circle(a)).filter((f) => f.p.share?.bests && f.s?.bests?.[playlist])
        .map((f) => ({ athleteId: f.id, handle: f.handle, points: f.s.bests[playlist].points, day: f.s.bests[playlist].day }))
        .sort((x, y) => y.day.localeCompare(x.day)).map(({ day, ...r }) => ({ ...r, when: when(day, t) }));
      return { playlist, mine: mine ? { points: mine.points, when: when(mine.day, t) } : null, friends };
    },

    /** Feed: friends' and own recent workouts, newest first, with reactions. @param {string} a @param {number} [limit] */
    async feed(a, limit = 50) {
      const me = await mustBeActive(a); const t = now();
      const items = [];
      const mine = await getSummary(a); const myReacts = await reactionsOn(a);
      const handles = new Map();
      const c = await circle(a);
      for (const f of c) handles.set(f.id, f.handle);
      for (const r of mine?.recent ?? []) {
        const rs = myReacts.get(r.id) ?? [];
        items.push({ athleteId: a, self: true, handle: me.handle ? `${me.handle}#${me.number}` : null, ...r, reactions: rs.map((x) => ({ handle: handles.get(x.from) ?? null, emoji: x.emoji })).filter((x) => x.handle) });
      }
      for (const f of c) {
        if (!f.p.share?.workouts) continue;
        const rx = await reactionsOn(f.id);
        for (const r of f.s?.recent ?? []) {
          if (!shareableWorkout(r)) continue;
          const rs = (rx.get(r.id) ?? []).filter((x) => x.from === a || handles.has(x.from));
          const counts = Object.fromEntries(REACTIONS.map((k) => [k, rs.filter((x) => x.emoji === k).length]).filter(([, n]) => n));
          items.push({ athleteId: f.id, handle: f.handle, ...r, counts, mine: rs.find((x) => x.from === a)?.emoji ?? null });
        }
      }
      items.sort((x, y) => y.day.localeCompare(x.day) || String(y.id).localeCompare(String(x.id)));
      return { items: items.slice(0, limit).map(({ day, ...r }) => ({ ...r, when: when(day, t) })) };
    },

    /** React to a friend's workout (one per friend per workout; replaces). @param {string} a @param {string} owner @param {string} eventId @param {string | null} emoji */
    async react(a, owner, eventId, emoji) {
      await mustBeActive(a);
      if (emoji === null) { await social.del(P(owner), `react#${eventId}#${a}`); return { reaction: null }; }
      if ((await getFriendsModeration(social, a)).restricted) throw err("forbidden_tier", "Friends reactions are restricted after three confirmed moderation strikes.");
      if (owner === a) throw err("invalid_request", "you can't react to your own workout");
      if (!(await social.get(P(a), `friend#${owner}`))) throw err("provider_not_found", "no such workout");
      const op = await social.getProfile(owner); const s = await getSummary(owner);
      if (!op?.enabled || !op?.share?.workouts || (await getFriendsModeration(social, owner)).restricted || !(s?.recent ?? []).some((/** @type {any} */ r) => r.id === eventId && shareableWorkout(r))) throw err("provider_not_found", "no such workout");
      if (!REACTIONS.includes(emoji)) throw err("invalid_request", `reaction must be one of ${REACTIONS.join(", ")}`);
      const n = await social.bump(`reacts#${a}#${dayOf(now())}`, 2 * 86_400);
      if (n > 200) throw err("rate_limited", "too many reactions today");
      await social.put(P(owner), `react#${eventId}#${a}`, { emoji, at: new Date(now()).toISOString() });
      return { reaction: emoji };
    },

    /** Up to 5 news lines for Home and Results. Structured; the game words them. @param {string} a */
    async news(a) {
      const me = await mustBeActive(a); const t = now(); const week = weekOf(dayOf(t));
      const mine = await getSummary(a); const myBests = mine?.bests ?? {};
      const c = await circle(a); const out = [];
      const title = async (/** @type {string} */ id) => (playlistTitle ? await playlistTitle(id).catch(() => null) : null);
      for (const f of c) {
        if (!f.p.share?.bests) continue;
        for (const [pl, b] of sharedBests(f.s)) {
          const mb = myBests[pl]; if (!mb) continue;
          const fb = /** @type {any} */ (b);
          if (fb.points > mb.points && weekOf(fb.day) === week) out.push({ kind: "friend_beat_your_best", handle: f.handle, playlist: pl, title: await title(pl), day: fb.day });
          else if (mb.points > fb.points && weekOf(mb.day) === week && mb.day >= fb.day) out.push({ kind: "you_beat_friend_best", handle: f.handle, playlist: pl, title: await title(pl), day: mb.day });
        }
        const st = f.p.share?.streak ? liveStreak(f.s, t) : 0;
        if (st >= 7) out.push({ kind: "friend_streak", handle: f.handle, days: st, day: f.s.lastDay });
      }
      out.sort((x, y) => y.day.localeCompare(x.day));
      const lines = out.slice(0, 4).map(({ day, ...r }) => ({ ...r, when: when(day, t) }));
      const sharing = c.filter((f) => f.p.share?.week);
      if (sharing.length) {
        const total = (mine?.weeks?.[week]?.minutes ?? 0) + sharing.reduce((n, f) => n + (f.s?.weeks?.[week]?.minutes ?? 0), 0);
        lines.unshift({ kind: "group_week", minutes: Math.round(total) });
      }
      void me;
      return { lines: lines.slice(0, 5) };
    },

    /** Weekly totals for 26 weeks (paid trend charts). @param {string} a */
    async trends(a) {
      const s = await getSummary(a);
      return { weeks: Object.entries(s?.weeks ?? {}).sort(([x], [y]) => x.localeCompare(y)).map(([week, w]) => ({ week, .../** @type {any} */ (w) })) };
    },

    /** Remove reactions between two athletes (friend removed or blocked). @param {string} a @param {string} b */
    async unreact(a, b) {
      for (const [owner, from] of [[a, b], [b, a]]) for (const r of await social.query(P(owner), "react#")) if (String(r.sk).endsWith(`#${from}`)) await social.del(P(owner), r.sk);
    },
    /** Account deletion: own summary and reactions given and received. @param {string} a */
    async forget(a) {
      for (const r of await social.query(P(a), "react#")) await social.del(P(a), r.sk);
      await social.del(P(a), "summary");
    },
  };
}
