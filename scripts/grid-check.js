// @ts-check
// Read-only beat-grid check for bsgen's raw charts (athlete-score plan, slice 0).
//
// Question: do all five difficulties of one song share one beat grid, so the game can
// switch charts mid-song? For each song it reads the raw bsgen map (Info.dat v2.1 plus
// <Diff>Standard.dat v3) and reports tempo, offsets, grid phase, off-grid objects,
// longest walls/arcs and how many 8-bar boundaries are clear for an adjacent switch.
//
// Sources (read-only; nothing is written to S3 or the catalog):
//   S3:    node scripts/grid-check.js --count 20           (AWS_PROFILE/AWS_REGION from env)
//   local: node scripts/grid-check.js --dir <folder of raw .zip files>
// Options: --bucket <name> (default aerobeat-charts-<account>), --count N (0 = all),
//          --no-tables (summary only).
// Prints markdown to stdout. Needs the `aws` CLI for S3 and the `unzip` CLI.

import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const DIFFS = ["Easy", "Normal", "Hard", "Expert", "ExpertPlus"];
const EPS = 1e-3; // grid tolerance, in grid units (1/48 or 1/16 beat)
const GAP_MS = 250; // switch gap rule
const SECTION = 32; // 8 bars of 4 beats
const SLIDE = 8; // T may slide to any whole beat in the next 8 beats

/** @param {string} flag */
function arg(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** @param {string} zip @param {string} entry */
async function unzipText(zip, entry) {
  const { stdout } = await run("unzip", ["-p", zip, entry], { maxBuffer: 256 * 1024 * 1024 });
  return stdout.replace(/^\uFEFF/, "");
}

/** Residual of x from the nearest integer, in (-0.5, 0.5]. @param {number} x */
const resid = (x) => x - Math.round(x);

/** Grid phase (in grid units) shared by most beats: mode of residuals at 1e-3. @param {number[]} beats */
function gridPhase(beats) {
  /** @type {Map<number, number>} */
  const hist = new Map();
  for (const b of beats) {
    const r = Math.round(resid(b * 48) * 1000) / 1000;
    hist.set(r, (hist.get(r) ?? 0) + 1);
  }
  let best = 0;
  let n = -1;
  for (const [r, c] of hist) if (c > n) [best, n] = [r, c];
  return best;
}

/** @param {number[]} beats @param {number} units @param {number} phase48 phase in 1/48 units */
const offGrid = (beats, units, phase48) =>
  beats.filter((b) => Math.abs(resid((b - phase48 / 48) * units)) >= EPS).length;

/** @param {string} zip @param {string} source */
async function analyse(zip, source) {
  const info = JSON.parse(await unzipText(zip, "Info.dat"));
  let gen = {};
  try {
    gen = JSON.parse(await unzipText(zip, "aerobeat-generation.json"));
  } catch {}
  const bpm = Number(info._beatsPerMinute);
  const set = (info._difficultyBeatmapSets ?? []).find((s) => s._beatmapCharacteristicName === "Standard");
  const maps = set?._difficultyBeatmaps ?? [];
  const missing = DIFFS.filter((d) => !maps.some((m) => m._difficulty === d));
  /** @type {any[]} */
  const diffs = [];
  for (const d of DIFFS) {
    const m = maps.find((x) => x._difficulty === d);
    if (!m) continue;
    const j = JSON.parse(await unzipText(zip, m._beatmapFilename));
    const notes = [...(j.colorNotes ?? []), ...(j.bombNotes ?? [])].map((o) => o.b).sort((a, b) => a - b);
    const walls = (j.obstacles ?? []).map((o) => [Math.min(o.b, o.b + o.d), Math.max(o.b, o.b + o.d)]);
    const arcs = (j.sliders ?? []).map((o) => [Math.min(o.b, o.tb), Math.max(o.b, o.tb)]);
    const chains = (j.burstSliders ?? []).map((o) => [Math.min(o.b, o.tb), Math.max(o.b, o.tb)]);
    const kinds = {
      notes: (j.colorNotes ?? []).map((o) => o.b),
      bombs: (j.bombNotes ?? []).map((o) => o.b),
      walls: (j.obstacles ?? []).map((o) => o.b),
      arcs: [...(j.sliders ?? []), ...(j.burstSliders ?? [])].map((o) => o.b),
    };
    const allB = [
      ...notes,
      ...(j.obstacles ?? []).map((o) => o.b),
      ...(j.sliders ?? []).map((o) => o.b),
      ...(j.burstSliders ?? []).map((o) => o.b),
    ];
    diffs.push({
      name: d,
      njs: m._noteJumpMovementSpeed,
      njsOffset: m._noteJumpStartBeatOffset,
      bpmEvents: JSON.stringify(j.bpmEvents ?? []),
      bpmEventCount: (j.bpmEvents ?? []).length,
      notes,
      spans: [...walls, ...arcs, ...chains],
      allB,
      kinds,
      counts: { notes: (j.colorNotes ?? []).length, bombs: (j.bombNotes ?? []).length, walls: walls.length, arcs: arcs.length, chains: chains.length },
      longestWall: Math.max(0, ...walls.map(([a, b]) => b - a)),
      longestArc: Math.max(0, ...arcs.map(([a, b]) => b - a)),
    });
  }
  // Grid: phase per difficulty, then one shared phase (mode over all difficulties).
  const shared = gridPhase(diffs.flatMap((d) => d.allB));
  for (const d of diffs) {
    d.phase = gridPhase(d.allB);
    d.off48Zero = offGrid(d.allB, 48, 0);
    d.off48 = offGrid(d.allB, 48, shared);
    d.off16 = offGrid(d.allB, 16, shared);
    d.offKinds = Object.fromEntries(Object.entries(d.kinds).map(([k, v]) => [k, offGrid(v, 48, shared)]));
  }
  const offNonBomb = diffs.reduce((s, d) => s + d.off48 - d.offKinds.bombs, 0);
  const offBomb = diffs.reduce((s, d) => s + d.offKinds.bombs, 0);
  const bpmEventsSame = diffs.every((d) => d.bpmEvents === diffs[0]?.bpmEvents);
  const phaseSame = diffs.every((d) => Math.abs(d.phase - shared) < EPS);

  // Switch boundaries every 32 beats from beat 0, inside the charted span.
  const w = (GAP_MS / 1000) * (bpm / 60);
  const end = Math.max(0, ...diffs.flatMap((d) => d.allB));
  const bounds = [];
  // Boundaries sit on the shared grid: beat 32k plus the grid phase (a few ms at most).
  for (let T = SECTION; T < end; T += SECTION) bounds.push(T + shared / 48);
  /** @param {any} d @param {number} T */
  const spans = (d, T) => d.spans.some(([a, b]) => a < T && T < b);
  /** @param {number[]} xs @param {number} lo @param {number} hi inclusive */
  const anyIn = (xs, lo, hi) => xs.some((b) => b >= lo - 1e-6 && b <= hi + 1e-6);
  /** old -> new switch at T: no span across T in either; old none in [T, T+w]; new none in [T-w, T). */
  const clear = (/** @type {any} */ o, /** @type {any} */ n, /** @type {number} */ T) =>
    !spans(o, T) && !spans(n, T) && !anyIn(o.notes, T, T + w) && !n.notes.some((b) => b >= T - w - 1e-6 && b < T - 1e-6);
  // Info only, looser rule: the spliced stream (old notes < T, new notes >= T) has a
  // >= 250 ms gap at the seam and no wall/arc crosses T.
  const seam = (/** @type {any} */ o, /** @type {any} */ n, /** @type {number} */ T) => {
    if (spans(o, T) || spans(n, T)) return false;
    const last = o.notes.filter((b) => b < T - 1e-6).at(-1) ?? -Infinity;
    const first = n.notes.find((b) => b >= T - 1e-6) ?? Infinity;
    return first - last >= w - 1e-6;
  };
  let seamHits = 0;
  // Seam rule with slide: T may move to boundary + k, k in [0, 8] beats (whole or half beats).
  const seamSlide = { whole: { pair: 0, all: 0 }, half: { pair: 0, all: 0 } };
  const seamTry = (/** @type {any} */ o, /** @type {any} */ n, /** @type {number} */ T, /** @type {number} */ step) => {
    for (let k = 0; k <= SLIDE + 1e-9; k += step) if (seam(o, n, T + k)) return true;
    return false;
  };
  /** @type {[any, any][]} */
  const pairs = [];
  for (let i = 0; i + 1 < diffs.length; i++) pairs.push([diffs[i], diffs[i + 1]], [diffs[i + 1], diffs[i]]);
  const blockers = { span: 0, oldAfter: 0, newBefore: 0 }; // at the fixed boundary, per directed pair
  let fixedHits = 0;
  let slideHits = 0;
  let fixedAll = 0;
  let slideAll = 0;
  for (const T of bounds) {
    let fa = true;
    let sa = true;
    for (const [mode, step] of /** @type {["whole" | "half", number][]} */ ([["whole", 1], ["half", 0.5]])) {
      let all = true;
      for (const [o, n] of pairs) {
        const ok = seamTry(o, n, T, step);
        seamSlide[mode].pair += ok ? 1 : 0;
        all &&= ok;
      }
      seamSlide[mode].all += all ? 1 : 0;
    }
    for (const [o, n] of pairs) {
      const f = clear(o, n, T);
      seamHits += seam(o, n, T) ? 1 : 0;
      if (spans(o, T) || spans(n, T)) blockers.span++;
      if (anyIn(o.notes, T, T + w)) blockers.oldAfter++;
      if (n.notes.some((b) => b >= T - w - 1e-6 && b < T - 1e-6)) blockers.newBefore++;
      let s = f;
      for (let k = 1; !s && k <= SLIDE; k++) s = clear(o, n, T + k);
      fixedHits += f ? 1 : 0;
      slideHits += s ? 1 : 0;
      fa &&= f;
      sa &&= s;
    }
    fixedAll += fa ? 1 : 0;
    slideAll += sa ? 1 : 0;
  }
  const denom = bounds.length * pairs.length || 1;
  const nb = bounds.length || 1;
  // Strict: every object on the shared 1/48 grid. Notes-only: bombs excused (see report).
  const ok = missing.length === 0 && bpmEventsSame && phaseSame && diffs.every((d) => d.off48 === 0);
  const okNotes = missing.length === 0 && bpmEventsSame && phaseSame && offNonBomb === 0;
  return {
    source,
    title: String(info._songName ?? "?").replace(/ \(bsgen\)$/, ""),
    mapId: gen?.source ? `${gen.source.provider}:${gen.source.mapId}` : "?",
    bpm,
    songTimeOffset: info._songTimeOffset ?? 0,
    missing,
    diffs,
    shared,
    bpmEventsSame,
    phaseSame,
    bounds: bounds.length,
    blockers: Object.fromEntries(Object.entries(blockers).map(([k, v]) => [k, v / denom])),
    seamPair: seamHits / denom,
    seamWholePair: seamSlide.whole.pair / denom,
    seamWholeAll: seamSlide.whole.all / nb,
    seamHalfPair: seamSlide.half.pair / denom,
    seamHalfAll: seamSlide.half.all / nb,
    clearPair: fixedHits / denom,
    clearPairSlide: slideHits / denom,
    clearAll: fixedAll / nb,
    clearAllSlide: slideAll / nb,
    ok,
    okNotes,
    offNonBomb,
    offBomb,
  };
}

const pct = (/** @type {number} */ x) => `${(100 * x).toFixed(0)}%`;
const fx = (/** @type {number} */ x, n = 2) => Number(x).toFixed(n);

/** @param {any} r */
function table(r) {
  const lines = [
    `### ${r.title} (${r.mapId}) — ${r.ok ? "shared grid" : r.okNotes ? "shared grid except bombs" : "NOT shared"}`,
    "",
    `Source: ${r.source}. BPM ${fx(r.bpm, 4)}, _songTimeOffset ${r.songTimeOffset}, shared grid phase ${fx(r.shared, 3)}/48 beat ` +
      `(${fx((r.shared / 48) * (60000 / r.bpm), 2)} ms). Difficulties missing: ${r.missing.length ? r.missing.join(", ") : "none"}. ` +
      `bpmEvents identical: ${r.bpmEventsSame ? "yes" : "NO"}; grid phase identical: ${r.phaseSame ? "yes" : "NO"}.`,
    "",
    "| Diff | NJS | NJS offset | bpmEvents | notes+bombs | walls | arcs/chains | phase (/48) | off 1/48 from beat 0 | off 1/48 (shared phase) | of which bombs | off 1/16 (shared phase) | longest wall (beats) | longest arc (beats) |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const d of r.diffs) {
    lines.push(
      `| ${d.name} | ${d.njs} | ${d.njsOffset} | ${d.bpmEventCount} | ${d.counts.notes + d.counts.bombs} | ${d.counts.walls} | ${d.counts.arcs}/${d.counts.chains} | ${fx(d.phase, 3)} | ${d.off48Zero}/${d.allB.length} | ${d.off48} | ${d.offKinds.bombs} | ${d.off16} | ${fx(d.longestWall)} | ${fx(d.longestArc)} |`,
    );
  }
  lines.push(
    "",
    `8-bar boundaries: ${r.bounds}. Clear per adjacent switch (8 directed pairs, averaged): ${pct(r.clearPair)}; with slide ≤${SLIDE} beats: ${pct(r.clearPairSlide)}. ` +
      `Clear for every adjacent switch at once: ${pct(r.clearAll)}; with slide: ${pct(r.clearAllSlide)}. ` +
      `Blocked at the boundary by: wall/arc across ${pct(r.blockers.span)}, old-chart note ≤250 ms after ${pct(r.blockers.oldAfter)}, new-chart note ≤250 ms before ${pct(r.blockers.newBefore)}. ` +
      `Info: seam gap ≥250 ms in the spliced stream at the boundary: ${pct(r.seamPair)}; ` +
      `sliding T to a whole beat in [boundary, +${SLIDE}]: ${pct(r.seamWholePair)} per pair, ${pct(r.seamWholeAll)} all 8 pairs; ` +
      `half beats: ${pct(r.seamHalfPair)} per pair, ${pct(r.seamHalfAll)} all 8 pairs.`,
    "",
  );
  return lines.join("\n");
}

async function main() {
  const dir = arg("--dir");
  const count = Number(arg("--count") ?? 20);
  const tables = !process.argv.includes("--no-tables");
  const work = await mkdtemp(join(tmpdir(), "grid-check-"));
  /** @type {any[]} */
  const results = [];
  const seen = new Set();
  try {
    /** @type {{zip: () => Promise<string>, source: string}[]} */
    let items;
    if (dir) {
      const files = (await readdir(dir)).filter((f) => f.endsWith(".zip")).sort();
      items = files.map((f) => ({ zip: async () => join(dir, f), source: `local ${join(dir, f)}` }));
    } else {
      const env = { ...process.env };
      let bucket = arg("--bucket");
      if (!bucket) {
        const { stdout } = await run("aws", ["sts", "get-caller-identity", "--query", "Account", "--output", "text"], { env });
        bucket = `aerobeat-charts-${stdout.trim()}`;
      }
      const { stdout } = await run(
        "aws",
        ["s3api", "list-objects-v2", "--bucket", bucket, "--prefix", "raw/", "--query", "Contents[].Key", "--output", "json"],
        { env, maxBuffer: 64 * 1024 * 1024 },
      );
      const keys = /** @type {string[]} */ (JSON.parse(stdout) ?? []).filter((k) => k.endsWith(".zip")).sort();
      // Spread the sample evenly over the (hash-ordered) key list.
      const n = count > 0 ? Math.min(keys.length, count) : keys.length;
      const order = [];
      for (let i = 0; i < n; i++) order.push(Math.floor((i * keys.length) / n));
      for (let i = 0; i < keys.length; i++) if (!order.includes(i)) order.push(i); // fallbacks for duplicates
      items = order.map((i) => ({
        zip: async () => {
          const local = join(work, basename(keys[i]));
          await run("aws", ["s3", "cp", `s3://${bucket}/${keys[i]}`, local, "--only-show-errors"], { env });
          return local;
        },
        source: `S3 ${keys[i]}`,
      }));
      process.stderr.write(`bucket ${bucket}: ${keys.length} raw zips\n`);
    }
    for (const it of items) {
      if (count > 0 && results.length >= count) break;
      const zip = await it.zip();
      let r;
      try {
        r = await analyse(zip, it.source);
      } catch (e) {
        r = { source: it.source, error: String(/** @type {any} */ (e)?.message ?? e), ok: false, title: "?", mapId: it.source };
      }
      if (r.mapId !== "?" && seen.has(r.mapId)) continue; // one entry per song
      seen.add(r.mapId);
      results.push(r);
      process.stderr.write(`${results.length} ${r.mapId} ${r.ok ? "ok" : "FAIL"}\n`);
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }

  const good = results.filter((r) => !r.error);
  const out = [`# Grid check: ${results.length} songs`, ""];
  out.push(
    "| Song | Source | BPM | offset | 5 diffs | bpmEvents same | phase (/48) same | off-grid notes/walls/arcs | off-grid bombs | boundaries | clear/pair | clear/pair +slide | clear all | clear all +slide | Verdict |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  );
  for (const r of results) {
    if (r.error) {
      out.push(`| ? | ${r.source} | | | | | | | | | | | | | ERROR: ${r.error} |`);
      continue;
    }
    out.push(
      `| ${r.title} (${r.mapId}) | ${r.source.startsWith("S3") ? "S3" : "local"} | ${fx(r.bpm, 3)} | ${r.songTimeOffset} | ${r.missing.length ? "missing " + r.missing.join(",") : "yes"} | ${r.bpmEventsSame ? "yes" : "NO"} | ${r.phaseSame ? "yes" : "NO"} (${fx(r.shared, 3)}) | ${r.offNonBomb} | ${r.offBomb} | ${r.bounds} | ${pct(r.clearPair)} | ${pct(r.clearPairSlide)} | ${pct(r.clearAll)} | ${pct(r.clearAllSlide)} | ${r.ok ? "shared" : r.okNotes ? "shared (bombs off)" : "FAIL"} |`,
    );
  }
  const mean = (/** @type {string} */ k) => good.reduce((s, r) => s + r[k], 0) / (good.length || 1);
  const fails = results.filter((r) => !r.ok);
  const hardFails = results.filter((r) => !r.okNotes);
  out.push(
    "",
    "## Summary",
    "",
    `- Songs: ${results.length} (${results.filter((r) => r.source.startsWith("S3")).length} from S3, ${results.filter((r) => r.source.startsWith("local")).length} local); errors: ${results.filter((r) => r.error).length}.`,
    `- Same BPM, _songTimeOffset, bpmEvents and grid phase in all five charts: ${good.filter((r) => !r.missing.length && r.bpmEventsSame && r.phaseSame).length}/${results.length}.`,
    `- Mean clear per adjacent switch: ${pct(mean("clearPair"))} at the boundary, ${pct(mean("clearPairSlide"))} with slide ≤${SLIDE} beats.`,
    `- Info (looser rule): spliced stream has a ≥250 ms seam gap and no wall/arc across, at the boundary: ${pct(mean("seamPair"))}.`,
    `- Seam rule with T sliding to a whole beat in [boundary, boundary+${SLIDE}]: ${pct(mean("seamWholePair"))} per pair, ${pct(mean("seamWholeAll"))} for all 8 pairs at once.`,
    `- Seam rule with T sliding to a half beat in [boundary, boundary+${SLIDE}]: ${pct(mean("seamHalfPair"))} per pair, ${pct(mean("seamHalfAll"))} for all 8 pairs at once.`,
    `- Mean clear for every adjacent switch at once: ${pct(mean("clearAll"))}, ${pct(mean("clearAllSlide"))} with slide.`,
    `- Mean blockers at the boundary (per directed pair; can overlap): wall/arc across ${pct(good.reduce((s, r) => s + r.blockers.span, 0) / (good.length || 1))}, ` +
      `old-chart note ≤250 ms after ${pct(good.reduce((s, r) => s + r.blockers.oldAfter, 0) / (good.length || 1))}, ` +
      `new-chart note ≤250 ms before ${pct(good.reduce((s, r) => s + r.blockers.newBefore, 0) / (good.length || 1))}.`,
    `- Strict verdict (every object incl. bombs on the shared 1/48 grid): ${fails.length === 0 ? "YES" : "NO"} (${results.length - fails.length}/${results.length}).`,
    `- Notes/walls/arcs verdict (bombs excused): ${hardFails.length === 0 ? "YES" : "NO"} (${results.length - hardFails.length}/${results.length}).`,
    `- Off-grid objects in total: ${good.reduce((s, r) => s + r.offNonBomb, 0)} notes/walls/arcs, ${good.reduce((s, r) => s + r.offBomb, 0)} bombs.`,
    "- Songs not strictly shared:",
  );
  for (const r of fails) {
    const why = r.error
      ? r.error
      : [
          r.missing.length && `missing ${r.missing.join(",")}`,
          !r.bpmEventsSame && "bpmEvents differ",
          !r.phaseSame && `grid phase differs (${r.diffs.map((/** @type {any} */ d) => `${d.name} ${fx(d.phase, 3)}`).join(", ")})`,
          r.diffs.some((/** @type {any} */ d) => d.off48) &&
            `off-grid objects: ${r.diffs
              .filter((/** @type {any} */ d) => d.off48)
              .map((/** @type {any} */ d) => `${d.name} ${Object.entries(d.offKinds).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join("+")}`)
              .join(", ")}`,
        ]
          .filter(Boolean)
          .join("; ");
    out.push(`  - ${r.title} (${r.mapId}): ${why}`);
  }
  out.push(
    "",
    "## Seam rule (looser)",
    "",
    `Spliced stream = old-chart notes+bombs with time < T plus new-chart notes+bombs with time >= T. ` +
      `Pass when the gap across T is >= ${GAP_MS} ms and no wall/arc/chain of either chart crosses T. ` +
      `T starts at each 8-bar boundary and may slide up to ${SLIDE} beats later. Per pair = mean over boundaries x 8 directed adjacent pairs; all = boundaries where all 8 pairs pass (each pair may pick its own T).`,
    "",
    "| Song | boundaries | at boundary /pair | whole-beat slide /pair | whole-beat slide all 8 | half-beat slide /pair | half-beat slide all 8 |",
    "|---|---|---|---|---|---|---|",
    ...good.map(
      (r) =>
        `| ${r.title} (${r.mapId}) | ${r.bounds} | ${pct(r.seamPair)} | ${pct(r.seamWholePair)} | ${pct(r.seamWholeAll)} | ${pct(r.seamHalfPair)} | ${pct(r.seamHalfAll)} |`,
    ),
    `| **Mean** | ${fx(mean("bounds"), 1)} | ${pct(mean("seamPair"))} | ${pct(mean("seamWholePair"))} | ${pct(mean("seamWholeAll"))} | ${pct(mean("seamHalfPair"))} | ${pct(mean("seamHalfAll"))} |`,
  );
  if (tables) out.push("", "## Per song", "", ...good.map(table));
  process.stdout.write(out.join("\n") + "\n");
}

main().catch((e) => {
  process.stderr.write(`grid-check failed: ${e?.stack ?? e}\n`);
  process.exit(1);
});
