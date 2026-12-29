# Proposal: publish the BeatSaver original charts that passed the rerun

December 29, 2026 • Approved with changes, publishing • Backend3 `pico/session-ddfe8229-ee45-4ebc-a769-5b38c96c8df0` • z5u1d #2419, ij51i #2428

## Decisions and status (updated 4:52 PM ET Dec 29)

Derrick's decisions, relayed by bb75, changed this proposal in four ways:

1. **Palette review is not a hold.** The theme or avatar sets the colors in AeroBeat, so the 100-chart palette sample in section 2 is dropped. Charts held only for palette publish with the strict passes.
2. **Fix bad data the way Beat Saber does** (Bead acea9). Converter `199f3098`, from 1916, drops zero- and negative-length arcs and chains, uses each difficulty's default jump speed, and reads "Expert+" as ExpertPlus. With that converter, all 393 failed charts now convert. 164 of them on 110 songs are publishable; the rest keep their usual timing, tempo or custom-event holds. One chart stays held: 3601f ExpertPlus, where an arc tail sits off the grid.
3. **Easy is included.** Easy charts are built and indexed now. They serve once the route accepts Easy (Bead `aerobeat-web-assembly-4397v`, owner 1916).
4. **Two publish sets:**
   - Set 1 is 6,810 charts on 3,662 songs: the strict passes plus the palette-only holds (`z5u1d/publish-set-1.jsonl`, b8ba76ef).
   - Set 2 is the 164 acea9 charts (`z5u1d/acea9/publish-set-2.jsonl`, d2948ba0).
   - 22 songs have levels in both sets. They publish as one bundle per song.

**What was done:**
- **Offline checks:** bundles are rebuilt to the Dec 17 format byte for byte, checked against 28 live bundles, and served through the unchanged `stored-original.js`.
- **Canary (2:20 PM ET):** 20 songs and 45 charts went live, and all 42 non-Easy charts served correctly.
- **Quest 2 playback (5ba9, 2:36–2:43 PM ET):** 1082 Normal, 102d0 Expert and 1181f ExpertPlus all played the original chart, with no fallback and no page errors.
- **bb75 GO (2:44 PM ET):** publish the rest in batches of about 300 charts, with the same checks.

**How each batch runs** (`.e5-recovery/originals-publish/publish-batch.py`, loop `aerobeat-obp-loop`):
1. Check every staged bundle's package hash against the publish sets.
2. Upload create-only with a checksum, and read each object back.
3. Back up the index to S3, then swap it with an ETag condition.
4. After 35 s, fetch every non-Easy chart live.

The loop stops at the first failure and retries nothing.

**Progress at 4:52 PM ET:** batches 1–4 are live, 636 songs and 1,135 charts counting the canary. The index has 7,983 songs, and every batch served with 0 bad. Batches continue as Spark A builds; set 1 should finish building around 10–11 PM ET, followed by set 2 and the merged songs.

Sections 1–3 below are the original proposal, kept for the record.

## What we have

We converted each song's own BeatSaver chart offline (an "original"), with no AI-generated notes. This used the corrected originals converter: authoring `0fe0727` on service `c96786b`. Every one of the 11,529 screened charts was checked exactly once. Nothing has been published. The results file is `.e5-recovery/z5u1d/ij51i-0fe0727-c96786b.jsonl` (SHA prefix 58dc6588).

- **3,745 charts on 2,184 songs passed both checks.**
  - The first check confirms that every note, bomb, wall, arc and chain survives conversion.
  - The strict check repeats the conversion and requires identical package, input and chart hashes, with no open review items.
  - By level: 196 Easy, 310 Normal, 734 Hard, 1,277 Expert, 1,597 ExpertPlus, and 1 labelled "Expert+".
  - None of these 2,184 songs has an original in the live index today (7,347 entries), so every one is new. The generated AeroBeat versions of these songs are unaffected.
- **7,391 converted charts are held for review.** A chart can be held for more than one reason:
  - palette review: 6,405
  - timing review: 4,048
  - tempo review: 1,695
  - legacy timing: 238
  - custom events: 149
  - 3,065 charts on 1,495 songs pass the first check and are held only for palette review.
- **393 charts on 259 songs failed to convert:** 287 `generation_failed`, 94 TypeError, 11 `spawn_timing_njs_invalid` and 1 assertion. 85 of these songs have another level that did convert. 174 have no usable level at all.

## 1. Publishing the 3,745 strict passes

**How:**
1. Use the existing originals publish path from December 17 (b05ce, #1881), which put 7,342 maps live. It publishes a chart record and its package, then adds the song and level to the original index that Preview reads.
2. Run it from Spark A's frozen October archive with the same pins. There are no new downloads.
3. Install the ij51i converter (`0fe0727`/`c96786b`) on the publishing worker first. Prove it with the six isolated canaries already passed on A, including 1181f and 11d4d ExpertPlus.
4. Run a canary of 20 songs first, 4 per level. For each one, confirm:
   - the package hash matches the rerun;
   - the served bytes match, with no fallback;
   - the song plays in Latest on Quest 3, with Flow and the original chart selected.
5. Then publish the rest in serial batches of about 300 charts. Keep a single writer, with create-only object writes and the same 429/503 and failure stops as the generated uploads.
6. Schedule the batches between the planned C pauses, so they don't compete with generated uploads for D.
7. After each batch, do a read-only check of every published level.

**Two gaps to close before step 1:**
- The rerun did not read audio. The plan's earlier condition still applies: before publishing, check that each chart's audio metadata matches its trusted pin.
- The December 17 tool's exact index write needs to be confirmed against current code. I would do both checks offline first and report back.

**Rollback:**
- Package objects are content-addressed and create-only, so publishing never overwrites anything.
- Before the first batch, save the current original index (7,347 entries, `z5u1d/index-snapshot.json` taken on Dec 26, refreshed before publishing).
- To roll back, restore that index, or remove only the new song/level entries. Preview then stops offering them right away. Orphaned objects can stay or be deleted later.
- Generated charts are never touched.

**Cost (estimate):**
- Storage: each original package is one compressed chart, typically tens to a few hundred KB and under the 8 MB scan limit. 3,745 charts is roughly 0.2–1 GB, about $0.01–0.03 a month on S3.
- Database writes: about 4,000 records plus index updates, a few cents on demand.
- Requests: under $1.
- Spark time: about 2–3 hours of serial CPU work on A and D, fitted around the C pauses.
- This is well inside the $3/day limit.

## 2. Reviewing held charts, starting with palette review

**Scope:** 3,065 charts on 1,495 songs pass the first check and are held only for palette review. Clearing that one hold would nearly double the publishable set, without touching the timing or tempo holds.

**What palette review checks:** the original's note and light colors are mapped to AeroBeat's lane and hand colors, and those colors must still read correctly in play.

**Sample:** 100 charts, stratified as 20 per level and spread across mappers and song lengths. For each one:
- capture the original BeatSaver colors and AeroBeat's mapped colors;
- record about 15 seconds of Latest gameplay. Take one capture on Quest 3; the rest can come from the local build.

**Decision rule:**
- If none of the 100 shows a wrong or unreadable color, release all 3,065 under the same publish path. With 0 failures in 100, the true failure rate is very likely under 3%.
- If any fail, classify the failure. Fix the mapping or keep that category held, then sample again.

**Who reviews:**
- A QA Lead for the captures and first verdict. 4a82, which did the sv949 Latest QA, is a natural fit.
- Derrick for a final spot check of 10 side-by-side pairs, since color readability is a judgment call.

**Effort:** about half a day of QA time plus a 10-minute review from Derrick.

**Later:** timing review (4,048) and tempo review (1,695) need audio-synced playback checks. Each would be its own sample plan after palette review.

## 3. The 259 songs that failed

- They get no original chart. Their generated AeroBeat versions keep working unchanged, so players still have the song.
- 85 of them can still get originals for their other passing levels.
- File one Bead for the converter owner (1916, ij51i) to look at the 94 TypeErrors and 11 `spawn_timing_njs_invalid` failures. These look like converter bugs, not bad maps.
- The 287 `generation_failed` charts are mostly unsupported content. Leave them, unless the TypeError fix also clears some of them.
- No retries or manual edits.

## Decision needed from Derrick

1. Approve publishing the 3,745 strict passes, after the audio-metadata and index-path checks and a 20-song canary.
2. Approve the 100-chart palette sample review.
3. Agree that the 259 failed songs stay generated-only, with one Bead for the converter errors.
