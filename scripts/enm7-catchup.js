// @ts-check
// Catch-up for combined playlist completion (aerobeat-web-ui-enm7).
//
// Finds athletes who already finished every song of a released playlist across partial runs and
// prints, per athlete (id shortened to a hash), how many combined finishes it would write. It also
// counts older in-playlist finishes that cannot prove an S (accuracy 100 but no stored grade,
// stored before the server kept in-playlist grades).
//
// Inputs are JSON exports; the deployed DynamoDB stores are wired in aerobeat-vendor-aws, not here:
//   node scripts/enm7-catchup.js --events events.json --playlists playlists.json [--today YYYY-MM-DD]
//     [--takedowns takedowns.json] [--write --store <local data root>]
// events.json: array of activity events (any athletes). playlists.json: array of playlists
// ({id, status, date, title, songs:[{provider, mapId}]}); only scheduled ones released in the last
// 30 days count. takedowns.json: optional array of {provider, mapId}.
// Default is a dry run that writes nothing. --write adds only the combined finishes, through the
// local activity store's add() (the same add the POST handler uses). It writes only activity
// events: no leaderboard or Friends rows. Those readers that read activity (personal board, Recent) follow.
import { readFile } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { combinedFinish, inPlaylistFinish } from "../src/domain/combined-finish.js";
import { ACTIVITY_SCHEMA, canonicalMapId, isSongWorkout } from "../src/domain/activity.js";

/** @param {string} flag */
const arg = (flag) => { const i = process.argv.indexOf(flag); return i >= 0 ? process.argv[i + 1] : undefined; };
const read = async (/** @type {string} */ path) => JSON.parse(await readFile(path, "utf8"));

/**
 * Pure planning step, exported for tests.
 * @param {{events: any[], playlists: any[], today: string, takedowns?: any[]}} o
 */
export function plan({ events, playlists, today, takedowns = [] }) {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
  const released = playlists.filter((p) => p.status === "scheduled" && p.date && p.date <= today && p.date >= from && p.songs?.length && !isSongWorkout(p.id));
  const down = new Set(takedowns.map((t) => `${t.provider}:${canonicalMapId(String(t.mapId))}`));
  const isTakenDown = (/** @type {any} */ s) => down.has(`${s.provider}:${canonicalMapId(String(s.mapId))}`);
  /** @type {Map<string, any[]>} */ const byAthlete = new Map();
  for (const e of events) if (e?.athleteId) (byAthlete.get(e.athleteId) ?? byAthlete.set(e.athleteId, []).get(e.athleteId))?.push(e);
  const rows = [];
  for (const [athleteId, mine] of byAthlete) {
    const writes = [];
    for (const p of released) {
      const c = combinedFinish(mine, p, { isTakenDown });
      if (c) writes.push({ playlist: p.id, ...c });
    }
    const unproven = mine.filter((e) => released.some((p) => inPlaylistFinish(e, p.id)) && e.score?.accuracy === 100 && !e.score?.grade).length;
    if (writes.length || unproven) rows.push({ athleteId, writes, unproven });
  }
  return { released: released.length, rows };
}

/** @param {string} id */
const short = (id) => createHash("sha256").update(id).digest("hex").slice(0, 10);

async function main() {
  const eventsPath = arg("--events"), playlistsPath = arg("--playlists");
  if (!eventsPath || !playlistsPath) {
    console.error("usage: node scripts/enm7-catchup.js --events events.json --playlists playlists.json [--today YYYY-MM-DD] [--takedowns t.json] [--write --store <root>]");
    process.exit(2);
  }
  const write = process.argv.includes("--write"), store = arg("--store");
  if (write && !store) { console.error("--write needs --store <local data root>"); process.exit(2); }
  const today = arg("--today") ?? new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
  const takedownsPath = arg("--takedowns");
  const { released, rows } = plan({ events: await read(eventsPath), playlists: await read(playlistsPath), today,
    takedowns: takedownsPath ? await read(takedownsPath) : [] });
  const activity = write ? (await import("../src/local/settings-picks.js")).createLocalActivityStore({ root: /** @type {string} */ (store) }) : null;
  let total = 0, unproven = 0;
  console.log(`released playlists (last 30 days): ${released}; ${write ? "WRITE" : "dry run (nothing written)"}`);
  for (const row of rows) {
    total += row.writes.length; unproven += row.unproven;
    console.log(`athlete ${short(row.athleteId)}: combined finishes ${row.writes.length}, older in-playlist 100% without grade ${row.unproven}`);
    if (!activity) continue;
    for (const w of row.writes) {
      // At most one combined finish per playlist: a better total replaces the saved one.
      const old = (await activity.recent(row.athleteId, "0")).filter((e) => e.combined === true && e.playlist === w.playlist).map((e) => e.id);
      if (old.length) await activity.removeEvents(row.athleteId, old);
      const at = new Date().toISOString();
      await activity.add(/** @type {any} */ ({ athleteId: row.athleteId, at, id: `${at}#${randomBytes(3).toString("hex")}`, schema: ACTIVITY_SCHEMA, ...w.event }));
    }
  }
  console.log(`total: athletes ${rows.filter((r) => r.writes.length).length}, combined finishes ${total}, unprovable S plays ${unproven}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
