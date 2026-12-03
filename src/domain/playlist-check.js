// @ts-check
// Mechanical playlist checks, run by the curator before submitting and again by the
// reviewer before approving. The report is stored on the playlist; submission and approval
// need a passing report. Taste and theme are judged by the agents, not here.

import { songKey } from "./playlists.js";
import { chartSanity } from "./chart-sanity.js";

const EXPLICIT = /\b(fuck|shit|bitch|nigg|cunt|porn|sex|nsfw|hentai)\b/i;

/**
 * @param {{playlist: any, settings: Record<string, unknown>, lookupChart: (song: {provider: string, mapId: string}) => Promise<{hit: boolean, difficulties?: string[], bundle?: any}>,
 *   songInfo: (song: string) => Promise<{title?: string, artist?: string, bpm?: number, seconds?: number, nsfw?: boolean, available?: boolean, nps?: number | null, npsDifficulty?: string | null} | null>,
 *   recentSongs: Set<string>}} o
 */
export async function checkPlaylist({ playlist, settings, lookupChart, songInfo, recentSongs }) {
  /** @type {{rule: string, ok: boolean, detail?: string}[]} */ const results = [];
  const add = (/** @type {string} */ rule, /** @type {boolean} */ ok, /** @type {string} */ detail = "") => results.push({ rule, ok, ...(detail ? { detail } : {}) });
  const songs = playlist.songs ?? [];
  const minSongs = Number(settings["daily.minSongs"] ?? 3), maxSongs = Number(settings["daily.size"] ?? 4);
  add("song count", songs.length >= minSongs && songs.length <= maxSongs, `${songs.length} (want ${minSongs}–${maxSongs})`);

  // Independent songs share the HTTP budget. Promise.all retains playlist order
  // even when upstream requests finish out of order; only emit rows afterwards.
  const infos = await Promise.all(songs.map(async (s) => {
    const key = songKey(s);
    const [lookup, info] = await Promise.all([
      lookupChart(s).then((chart) => ({ chart, failed: false }), () => ({ chart: { hit: false }, failed: true })),
      songInfo(key).catch(() => null),
    ]);
    return { key, info, s, ...lookup };
  }));
  for (const { key, info, s, chart, failed } of infos) {
    add(`${key}: chart ready`, chart.hit && (chart.difficulties?.length ?? 0) >= 5, failed ? "chart lookup failed; retry check" : chart.hit ? `${chart.difficulties?.length ?? 0} difficulties` : "not generated");
    if (chart.bundle) { const v = chartSanity(chart.bundle); add(`${key}: notes within audio, no empty difficulty`, v.ok, v.problems.slice(0, 2).join("; ")); }
    const knownNps = typeof info?.nps === "number" && Number.isFinite(info.nps) && info.nps >= 0
      && ["Expert", "Hard"].includes(info.npsDifficulty ?? "");
    add(`${key}: NPS known`, knownNps, knownNps ? `Standard ${info.npsDifficulty}: ${info.nps} NPS` : "missing Standard Expert (or Hard if no Expert) NPS; source metric unavailable");
    if (knownNps) add(`${key}: NPS maximum`, info.nps <= 6, `${info.nps} NPS (max 6.0)`);
    add(`${key}: audio available`, Boolean(info?.available), info ? "" : "source lookup failed");
    add(`${key}: not explicit`, !info?.nsfw && !EXPLICIT.test(`${info?.title ?? ""} ${info?.artist ?? ""} ${s.title ?? ""}`));
    add(`${key}: not used in the last 12 weeks`, !recentSongs.has(key));
  }
  const seconds = infos.reduce((t, x) => t + (x.info?.seconds ?? 0), 0);
  const minM = Number(settings["daily.minMinutes"] ?? 15), maxM = Number(settings["daily.maxMinutes"] ?? 25);
  const celebration = playlist.celebration === true;
  add("length", (celebration || seconds >= minM * 60) && seconds <= maxM * 60, celebration
    ? `${Math.round(seconds / 60)} min (max ${maxM}); approved celebration exception: minimum duration waived`
    : `${Math.round(seconds / 60)} min (want ${minM}–${maxM})`);
  const artists = infos.map((x) => (x.info?.artist ?? "").toLowerCase()).filter(Boolean);
  add("no repeated artist", celebration || new Set(artists).size === artists.length, celebration ? "approved celebration exception: repeated artist/composer allowed" : "");
  const bpms = infos.map((x) => x.info?.bpm ?? 0);
  if (bpms.length < 2) {
    // Order and spread rules need at least two songs.
  } else if (bpms.every((b) => b > 0)) {
    const sorted = [...bpms].sort((a, b) => a - b);
    add("BPM spread", sorted.at(-1) - sorted[0] >= 10, `${sorted[0]}–${sorted.at(-1)}`);
  } else add("BPM known", false, "missing BPM for a song");
  // Difficulty ordering is independent of tempo. Never substitute BPM or zero
  // for a missing source metric, including on approved celebration playlists.
  const nps = infos.map((x) => x.info?.nps);
  if (nps.length >= 2 && results.filter((r) => r.rule.endsWith(": NPS known")).every((r) => r.ok)) {
    const sorted = [...nps].sort((a, b) => a - b);
    add("warm-up first", nps[0] <= sorted[1], `first ${nps[0]}, second-lowest ${sorted[1]} NPS`);
    for (let i = 1; i < nps.length; i++) {
      // Compare the endpoint to avoid binary rounding rejecting e.g. 4.4 -> 6.0.
      add(`${infos[i - 1].key} → ${infos[i].key}: NPS upstep`, nps[i] <= nps[i - 1] + 1.6, `${nps[i - 1]} → ${nps[i]} NPS (max upward difference 1.6)`);
    }
    add("hardest not last", nps.at(-1) < sorted.at(-1), `last ${nps.at(-1)}, max ${sorted.at(-1)} NPS`);
  }
  return { at: new Date().toISOString(), passed: results.every((r) => r.ok), results };
}
