// @ts-check
// Account achievements derive from immutable, retry-stable workout completions.
// No client grant route and no guessed historical/browser-storage backfill.
import { createHash } from "node:crypto";
import { marksDay } from "./athlete-stats.js";

const CATALOG = [
  { id: "first-steps", name: "First Steps", requirement: { completedWorkouts: 1 } },
  { id: "aero", name: "Aero", requirement: { completedWorkouts: 5 }, reward: { kind: "theme", id: "frutiger-aero" } },
  { id: "winter-visitor", name: "Winter Visitor", window: { fromDate: "12-18", toDate: "12-26" }, reward: { kind: "theme", id: "winter-holidays" } },
  { id: "midnight-mover", name: "Midnight Mover", window: { fromDate: "12-28", toDate: "01-02" }, reward: { kind: "theme", id: "new-years" } },
];
const LEVEL_BADGES = [
  { level: 10, name: "Finding My Rhythm" },
  { level: 25, name: "On Beat" },
  { level: 50, name: "Half Century" },
  { level: 75, name: "Headliner" },
  { level: 100, name: "Centurion" },
];
const STATION_BADGES = [
  { id: 'tuned-in', name: 'Tuned In', stations: 3 },
  { id: 'channel-surfer', name: 'Channel Surfer', stations: 8 },
  { id: 'full-dial', name: 'Full Dial', stations: 16 },
];
const MINUTE_BADGES = [
  { id: 'on-air', name: 'On Air', minutes: 60 },
  { id: 'regular-listener', name: 'Regular Listener', minutes: 300 },
  { id: 'superfan', name: 'Superfan', minutes: 1000 },
  { id: 'radio-legend', name: 'Radio Legend', minutes: 3000 },
];

/** @param {any[]} awards */
function radioBadges(awards) {
  // Count historical stations even if they have since left the dial.
  const stations = awards.filter(r => r.sk.startsWith('radiostation#'));
  let seconds = 0;
  const plays = awards.filter(r => r.sk.startsWith('radioplay#')).map(r => {
    seconds += r.durationSec;
    return { at: r.at, seconds };
  });
  return [
    ...STATION_BADGES.map(({ id, name, stations: target }) => ({
      id, name, requirement: { radioStations: target }, progress: stations.length,
      earnedAt: stations[target - 1]?.at ?? null,
    })),
    ...MINUTE_BADGES.map(({ id, name, minutes }) => ({
      id, name, requirement: { radioMinutes: minutes }, progress: Math.floor(seconds / 60),
      earnedAt: plays.find(p => p.seconds >= minutes * 60)?.at ?? null,
    })),
  ];
}
const PK = (a) => `achievements#${a}`;
const completionKey = (id) => `completion#${createHash("sha256").update(id).digest("hex")}`;

/** Older Settings clients display the current or next UTC range with an exclusive end. */
function displayWindow({ fromDate, toDate }, now) {
  const today = new Date(now).toISOString();
  const endYear = Number(today.slice(0, 4)) + Number(today.slice(5, 10) > toDate);
  const startYear = fromDate > toDate ? endYear - 1 : endYear;
  const from = new Date(`${startYear}-${fromDate}T00:00:00Z`).toISOString();
  const to = new Date(Date.parse(`${endYear}-${toDate}T00:00:00Z`) + 86400000).toISOString();
  return { fromDate, toDate, from, to };
}

/** Both dates are inclusive. Existing completions retain their original UTC day. */
function inWindow({ fromDate, toDate }, row) {
  const date = (row.localDate ?? row.at).slice(5, 10);
  return fromDate <= toDate ? date >= fromDate && date <= toDate : date >= fromDate || date <= toDate;
}

const awardKey = (id) => `award#${id}`;
/** @param {any[]} rows */
const sortByTime = (rows) => rows.filter(r => Number.isFinite(Date.parse(r.at))).sort((a, b) => a.at.localeCompare(b.at));
/** Catalog earn times: computed from completion# rows, or a permanent award# row (bfbg.50), whichever is earlier.
 * @param {any[]} chronological */
function catalogEarned(chronological) {
  const rows = chronological.filter(r => r.sk.startsWith('completion#'));
  return CATALOG.map((item) => {
    const computed = (item.requirement ? rows[item.requirement.completedWorkouts - 1] : rows.find((r) => inWindow(item.window, r)))?.at;
    const award = chronological.find((r) => r.sk === awardKey(item.id))?.at;
    return { item, earnedAt: [computed, award].filter(Boolean).sort()[0] ?? null };
  });
}

// Compare calendar dates, not elapsed hours: DST weeks can be 167 or 169 hours.
/** @param {string} timeZone */
function dayIn(timeZone) {
  const calendar = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" });
  return (/** @type {number} */ ms) => {
    const [month, day, year] = calendar.format(ms).split("/").map(Number);
    return Date.UTC(year, month - 1, day) / 86400000;
  };
}

/** @param {string} timeZone @param {string} at */
function activityDay(timeZone, at) {
  const ms = Date.parse(at);
  try { return dayIn(timeZone)(ms); }
  catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return dayIn("UTC")(ms);
  }
}

/** Existing SocialItems plus one conditional insert (same local/Dynamo contract).
 * @param {{social:any, now?:()=>number}} options */
export function createAchievements({ social, now = Date.now }) {
  return {
    /** Completion remains validated client-reported activity, not physical/anti-cheat proof.
     * @param {string} athlete @param {any} event @param {string} [timeZone] */
    async onActivity(athlete, event, timeZone = "UTC") {
      // enm7: a combined playlist finish is built from songs that already counted; never a workout.
      if (event.combined === true) return { counted: false };
      // checkRadioPlay has validated the station/day/slot and capped live seconds.
      if (event.kind === 'song_play' && event.context === 'radio' && event.stationDate) {
        const { stationId, stationDate, slot, durationSec, at } = event;
        await social.putIfAbsent(PK(athlete), `radioplay#${stationId}#${stationDate}#${slot}`, { at, durationSec });
        if (event.completed === true && event.partial === false && event.joinedAtSec === 0) {
          await social.putIfAbsent(PK(athlete), `radiostation#${stationId}`, { at });
        }
      }
      if (event.completed !== true || event.partial === true) return { counted: false };
      // Legacy song producers send completed without context or partial.
      if (event.kind === "song_play" && (!event.context || event.context === "workout" || (event.context === "radio" && event.partial === false && event.joinedAtSec === 0))) {
        // A song marks the day, but only a playlist can count as a completed workout.
        // A bad optional zone must not fail an already recorded activity.
        const day = activityDay(timeZone, event.at);
        await social.putIfAbsent(PK(athlete), `day#${day}`, { at: event.at });
      }
      if (event.kind !== "playlist_play" || event.partial !== false || !event.completionId || event.context !== "workout") return { counted: false };
      // The first server timestamp wins even if a retry crosses a holiday boundary.
      const localDate = new Date(activityDay(timeZone, event.at) * 86400000).toISOString().slice(0, 10);
      const inserted = await social.putIfAbsent(PK(athlete), completionKey(event.completionId), { at: event.at, localDate });
      return { counted: inserted };
    },
    /** @param {string} athlete @param {string} timeZone */
    async progress(athlete, timeZone) {
      const localDay = dayIn(timeZone);
      const instant = now(), today = localDay(instant);
      const monday = today - (new Date(today * 86400000).getUTCDay() + 6) % 7;
      const days = Array(7).fill(false);
      // Preserve days already earned from playlists; a song and its summary share one flag.
      const [workouts, songs] = await Promise.all([
        social.query(PK(athlete), "completion#"), social.query(PK(athlete), "day#"),
      ]);
      for (const row of [...workouts, ...songs]) {
        const at = Date.parse(row.at);
        if (!Number.isFinite(at) || at > instant || instant - at > 8 * 86400000) continue;
        const index = localDay(at) - monday;
        if (index >= 0 && index < 7) days[index] = true;
      }
      return { goalDays: null, completedDays: days.filter(Boolean).length, level: null, points: null, days };
    },
    /** @param {string} athlete @param {string} tier @param {Record<number,string>} [crossings] */
    async view(athlete, tier, crossings = {}) {
      const awards = await social.query(PK(athlete), "");
      const chronological = sortByTime(awards);
      const rows = chronological.filter(r => r.sk.startsWith('completion#'));
      const at = now();
      const achievements = catalogEarned(chronological).map(({ item, earnedAt }) => ({
        ...item, earnedAt, ...(item.window ? { window: displayWindow(item.window, at) } : {}),
      }));
      const badges = [];
      for (const { level, name } of LEVEL_BADGES) {
        const key = `level#${level}`;
        let earnedAt = awards.find((r) => r.sk === key)?.at ?? null;
        if (!earnedAt && crossings[level]) {
          // Remember the first award even if the scoring curve changes later.
          earnedAt = crossings[level];
          if (!await social.putIfAbsent(PK(athlete), key, { at: earnedAt })) {
            earnedAt = (await social.get(PK(athlete), key))?.at ?? earnedAt;
          }
        }
        badges.push({ id: `level-${level}`, name, requirement: { level }, earnedAt });
      }
      return { completedWorkouts: rows.length, earnedThemeIds: achievements.filter((a) => a.earnedAt && a.reward).map((a) => a.reward.id),
        canEquipRewards: tier === "paid" || tier === "admin", achievements: [...achievements, ...badges, ...radioBadges(chronological)],
        grandfathering: { status: "no_reliable_server_evidence" } };
    },
    /**
     * History removal (bfbg.50): drop the run's completion# row, and a day# row the run wrote only
     * when no remaining activity marks that day (days counted in `timeZone`; pass the tz used on POST).
     * A removed run never takes back a badge or theme: first, every catalog achievement already earned
     * gets a permanent award# row (insert-only), and level# and radio rows are never touched.
     * @param {string} athlete @param {any[]} removed @param {any[]} remaining @param {string} [timeZone]
     */
    async forgetRun(athlete, removed, remaining, timeZone = "UTC") {
      for (const { item, earnedAt } of catalogEarned(sortByTime(await social.query(PK(athlete), "")))) {
        if (earnedAt) await social.putIfAbsent(PK(athlete), awardKey(item.id), { at: earnedAt });
      }
      for (const id of new Set(removed.filter((e) => e.kind === "playlist_play" && e.completionId).map((e) => e.completionId))) {
        await social.del(PK(athlete), completionKey(id));
      }
      let localDay;
      try { localDay = dayIn(timeZone); } catch (error) { if (!(error instanceof RangeError)) throw error; localDay = dayIn("UTC"); }
      // The day row keeps the first marking play's time, which may be an earlier removed run.
      const removedAt = new Set(removed.map((e) => e.at));
      const removedDays = new Set(removed.filter(marksDay).map((e) => localDay(Date.parse(e.at))));
      for (const row of await social.query(PK(athlete), "day#")) {
        const day = Number(row.sk.slice(4));
        if (!removedAt.has(row.at) && !removedDays.has(day)) continue;
        if (!remaining.some((e) => marksDay(e) && localDay(Date.parse(e.at)) === day)) await social.del(PK(athlete), row.sk);
      }
    },
    /** Account deletion only; turning Friends off must retain account awards. */
    async forget(athlete) { for (const row of await social.query(PK(athlete), "")) await social.del(PK(athlete), row.sk); },
  };
}
