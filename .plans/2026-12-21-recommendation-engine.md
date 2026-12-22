# Recommendation and discovery engine — architecture design

**Date:** 2026-12-21
**Status:** Phase 1 APPROVED (Derrick, 11:09 PM ET December 21: "Recommendation engine plan is also approved"). Build starts after #2092 lands on Latest. Radio Stations design (section 15) is in review.
**Last Updated:** 2026-12-21 10:36 PM ET
**Blocked Reason:** None
**Bead:** `aerobeat-web-assembly-4cfzk.2`, a child of the For You epic `4cfzk`. The Pro daily mix is `4cfzk.1` (#2092).
**Current Decision:** Phase 1 approved. Phase 1 Beads: `aerobeat-web-assembly-4cfzk.4` (nightly catalog job, API Lead a647; deployment needs bb75's GO) and `aerobeat-web-assembly-4cfzk.5` (ranker, For You Lead 992441ca; depends on 4cfzk.4). Both depend on #2092 (`4cfzk.1`) reaching Latest. Phases 2–4 still need their own approval.
**Next Acceptance Check:** after approval, the Phase 1 owner (1) measures how much of the playable catalog has song details and (2) runs the time-split replay test in section 9. The test must show Phase 1 finds athletes' next new songs better than plain popularity.
**Owners if approved:** the API Lead owns the nightly job, storage and Lambda settings. The covers/For You Lead owns the ranker and mix builder. Session IDs are at the end of this file. Each phase gets its own Bead.
**Dependencies:** the #2092 Pro daily mix and its unfamiliar-artist slot. Both are on review branches, not yet on `main`: `review/xyquq-song` in `aerobeat-bsgen-service` and `review/xyquq-song-storage` in `aerobeat-vendor-aws`. Phase 1 starts only after #2092 is on Latest, and extends its discovery flag.

Derrick, December 21, 10:17 PM ET (via bb75): "create a new task lead to design the architecture for a proper recommendation engine based on similar artists, genres, tags, and popularity, let's use YouTube and Spotify as inspirations for our recommendation and discovery engine".

---

## Goal

Pick songs each athlete will actually finish, and steadily introduce them to new artists. Use similar artists, genres, tags, popularity and co-play, on the existing AWS Lambda + DynamoDB stack, at near-zero running cost.

## Plain-word glossary

- **Map / song:** one BeatSaver chart for one song. AeroBeat plays only maps it has generated charts for, about 9,700 today, out of about 147,000 on BeatSaver. It never hosts BeatSaver audio.
- **Co-play:** two songs finished by the same athletes.
- **Taste profile:** an athlete's weighted favorite artists, genres and tags, from their own last 30 days.
- **Candidates:** the shortlist of songs considered before the final pick.
- **NPS:** notes per second, the game's difficulty measure.
- **Snapshot:** one file, built nightly, holding catalog facts and shared counts. It contains no athlete IDs.
- **Explore share:** a small random fraction of picks spent on unproven songs, so new artists get a fair chance.
- **Latest:** the review build of the game where Derrick approves work.

---

## 1. Summary

- **What it does.** Every night a batch job builds a small snapshot from the playable catalog: tags split into genre and style, a genre for every artist, a list of similar artists, and a smoothed popularity score. When a Pro athlete opens For You, the API reads their own plays and saves. It scores every playable song that has song details against them, instead of today's 24. The existing workout builder then makes the 3–4 song, 15–25 minute mix, with the same difficulty rules. One slot still goes to an artist the athlete hasn't played. That artist is now picked from artists similar to their favorites.
- **Why.** Today For You only ever looks at 24 songs, chosen mostly by recent plays and sorted IDs. Taste can't reach the rest of the catalog. YouTube and Spotify both solve this the same way: a cheap first step narrows the whole catalog, then a careful second step ranks the shortlist.
- **Honest scale note.** At today's athlete count, most of the gain comes from tags, genres and similar artists. Co-play needs at least 5 different athletes per song pair to protect privacy. That will rarely happen yet, so co-play waits for Phase 2.
- **For the athlete.** No new screens in Phase 1. The daily mix just gets better.
- **Cost.** Under $1 a month in AWS at today's scale, roughly $5 a month at 10,000 active athletes (section 10). The real cost is engineering time: about 1–2 Lead-weeks for Phase 1.
- **Recommendation.** Approve Phase 1 only. Don't buy data or use Spotify's API (section 6). Decide Phases 2–4 from Phase 1's measured results.

---

## 2. What exists today (checked in the repos)

- **Playable catalog.** `catalogMaps()` scans `aerobeat-catalog` (one row per generated chart) and caches the result for an hour per Lambda (`aerobeat-vendor-aws/src/lambda.js:137-147`). About 9,700 map versions have charts. A December 19 crawl on Spark-C listed 147,447 published BeatSaver IDs; it lives on Spark-C, not in AWS.
- **Song details.** `songinfo#beatsaver:<id>` rows in `aerobeat-meta` hold artist, title, tags, BPM, seconds, NPS, NSFW, availability, version hash and BeatSaver plays and downloads (`aerobeat-vendor-aws/src/song-info.js:48-53`). These rows exist **only for songs some request already looked up**. Catalog songs without one have no artist, tags, length or NPS, and the composer drops them (`src/domain/for-you-workout.js:78`). Mapper, upvotes and upload date are not captured. There is no genre field.
- **BeatSaver tags.** About 36 genre tags (Pop, Rock, Electronic, Anime, Video Game…) and 7 style tags (Tech, Speed, Dance Style, Fitness…), at most two of each per map ([tag list](https://context7.com/beatmaps-io/beatsaver-common-mp/llms.txt)). Many maps have none.
- **Athlete signals.** `song_play` events in the athlete's own partition of `aerobeat-activity` (completed, duration, mode, difficulty, context). Library picks. Saved playlists. There is no skip or "not for me" event. Test accounts are flagged and excluded from shared counts (`src/domain/activity.js:16-18`).
- **Popularity.** `pop#30d` counts unique athletes per song over 30 days. It is rebuilt on request when older than 24 hours (`src/api/handler.js:147-155`). It also feeds Popular, admin stats and `/v1/playlists/mine`.
- **Current ranking** (`for-you-v1`). Score is 2 × artist affinity plus average tag affinity. Ties go to songs not played in 7 days, then AeroBeat popularity, then BeatSaver plays and downloads. A pick counts 1, a completed play 2. The candidate pool is 24 songs, each probed live at BeatSaver (`src/domain/for-you-service.js:30-72`).
- **#2092 review branch.** It persists the first open each day, excludes the previous mix and keeps seven. Commit `edb2d2d` adds a `discovery` flag: an artist the athlete hasn't played that shares their top tag. Valid mixes containing one rank first. Mixes live in one `!for-you` item in the athlete's partition, so account export and deletion cover them.
- **Infrastructure.** us-east-1. `aerobeat-api` runs Node 22 on arm64 with 1 GB and a **29-second timeout** (`aerobeat-vendor-aws/ops/deploy.sh:132`). The nightly job runs inside that same function, triggered by EventBridge at 2:30 AM ET. Eight on-demand DynamoDB tables. One private S3 charts bucket. The activity `since()` read is a full-table scan (`aerobeat-vendor-aws/src/index.js:846`).
- **Not found:** artist-similarity data, a genre taxonomy, any MusicBrainz data, and the current count of active Pro athletes (the Phase 1 owner measures it read-only).

---

## 3. What we borrow from YouTube and Spotify

| Lesson | Source | How AeroBeat uses it |
| --- | --- | --- |
| Two stages: a cheap candidate step, then ranking | [YouTube, Covington et al. 2016](https://research.google/pubs/deep-neural-networks-for-youtube-recommendations/) | Score the whole playable catalog cheaply, then hand the top songs to the builder. No neural network; at 9,700 songs, simple scoring in memory is enough. |
| Optimize for watch time, not clicks; later "valued" watch time measured by surveys | same paper; [YouTube blog, 2021](https://blog.youtube/inside-youtube/on-youtubes-recommendation-system/) | Measure success by *songs finished* and saves, not mixes opened. |
| "Example age" stops a bias toward old videos | Covington et al. | *Inspired by* this: in Phase 3, once upload date is captured, judge BeatSaver popularity per day since upload, smoothed so a day-old map with a few plays doesn't spike. |
| Predict the next event from earlier ones only | Covington et al. | The offline test splits by time (section 9). |
| Engagement and satisfaction both matter; position biases clicks | [Zhao et al. 2019](https://research.google/pubs/recommending-what-video-to-watch-next-a-multitask-ranking-system/) | Count saves as well as plays. The order in which mix songs are played is already recorded. |
| Each video gets a chance based on fresh results | [YouTube Help](https://support.google.com/youtube/answer/16533387) | The discovery slot gives unplayed artists exposure. |
| Discover Weekly: a small, regular set builds a habit; a few familiar songs build trust | [Spotify Engineering 2015](https://engineering.atspotify.com/2015/11/what-made-discover-weekly-one-of-our-most-successful-feature-launches-to-date) | The daily mix is our Discover Weekly: mostly familiar-adjacent, one discovery slot. |
| A taste profile from plays, skips and saves; users can exclude items | [Spotify: Understanding recommendations](https://www.spotify.com/us/safetyandprivacy/understanding-recommendations) | Taste profile recomputed per request from the athlete's own 30 days. A "not for me" control is proposed for Phase 2. |
| Discover Weekly factorizes playlist co-occurrence | [Jacobson et al. 2016](https://dl.acm.org/doi/10.1145/2959100.2959120) | Our equivalent is co-play from sessions and saves (Phase 2, when there is enough data). |
| Popularity is a strong baseline; small factor models can lose to it | [Johnson 2014](https://stanford.edu/~rezab/nips2014workshop/submits/logmat.pdf) | In that paper popularity beat a small model, though fully trained models beat popularity. So Phase 1 must beat popularity before it ships, and learned models wait for Phase 4. |
| Radio: a seed song yields a station of related songs | [Spotify Radio](https://support.spotify.com/us/article/spotify-radio/) | The similar-artist lists can later power "more like this" (Phase 3, needs UI approval). |
| Release Radar: one song per artist, songs never heard | [Spotify for Artists](https://support.spotify.com/us/artists/article/getting-music-on-release-radar/) | Adapted: at most one song per artist per mix; avoid songs played in the last 7 days when possible. |
| Explore with a small random share and log each pick's probability (epsilon-greedy) | [Bart, McInerney et al. 2018](https://dl.acm.org/doi/10.1145/3240323.3240354) | Phase 2 uses the same simple method for the discovery slot (section 5). |
| Algorithmic listening was less diverse; broad listeners churned less (correlation) | [Anderson et al. 2020](https://www.cs.toronto.edu/~ashton/pubs/alg-effects-spotify-www2020.pdf) | Track each athlete's genre breadth and don't let it shrink. |

**What we don't copy:** deep networks, audio models and large A/B tests. They need millions of users.

---

## 4. Signals

| Signal | How it's computed | Phase |
| --- | --- | --- |
| **Tags** | BeatSaver tags normalized into genre and style through a small alias map ("hiphop" and "hip hop & rap" become one). Unknown tags stay as plain tags. | 1 |
| **Genres** | A map's genre is its BeatSaver genre tag. Untagged maps inherit their artist's most common genre across all that artist's maps. Artists with no tagged maps can get a genre from Wikidata. | 1 (Wikidata in 3) |
| **Similar artists** | For each artist, the top 20 by overlap of genre and style profiles, plus collaborations ("A feat. B", "A & B"). Co-play is added in Phase 2. | 1 |
| **Popularity** | AeroBeat 30-day unique athletes, plus BeatSaver plays and downloads, smoothed so tiny counts don't swing ranks. Per-day-since-upload and upvote ratio come in Phase 3, once those fields are captured. | 1 |
| **Intensity fit** | How close a song's NPS and length are to what this athlete usually finishes. In a workout game this likely predicts "finished" better than tags. | 1 |
| **Co-play** | Songs finished by the same athlete on the same day, or saved together. Normalized so hits don't pair with everything. A pair counts only with at least 5 distinct non-test athletes. | 2 |
| **Taste profile** (per athlete, per request) | Artist, genre, style and tag weights from the last 30 days. A completed play counts 2 and a pick 1, as today; a save to a playlist is new and counts 1. A song abandoned before half counts −1 for that song only (Phase 2). | 1 |

---

## 5. How a mix is built

### Stage 1 — candidates

Phase 1 scores **every** playable song with song details. That's about 9,700 songs, a few milliseconds in memory. A separate candidate step isn't needed yet. Extra candidate sources arrive later: co-play neighbors in Phase 2, fresh uploads in Phase 3 (they need upload date).

Every song must pass today's eligibility rules: public BeatSaver, generated chart for the **current** map version, not removed or taken down, not NSFW, NPS known and ≤ 6, length known.

### Stage 2 — ranking

Phase 1 uses an explainable weighted score, not a trained model:

`score = taste match (artist, similar artist, genre, style, tag) + intensity fit + smoothed popularity − recently played penalty`

Weights start hand-tuned and are checked by the replay test (section 9). Each score keeps its strongest reason, for example "similar to X". Showing that reason on screen is a UI change for Derrick, not part of Phase 1.

### Stage 3 — the mix (existing builder, rules unchanged)

The live-checked songs (below) go to today's builder: 3–4 songs, 15–25 minutes, NPS ≤ 6, a low opener, steps of at most 1.6 NPS, last song below the peak. The #2092 rules stay: persist on first open, exclude the previous mix, keep seven. Phase 1 adds one rule: **at most one song per artist per mix.** Phase 2 may add genre balance ([Steck 2018](https://dl.acm.org/doi/10.1145/3240323.3240372)) if mixes turn out too samey.

**Live checks.** The snapshot can be up to a day old, and takedowns can't wait. So the API live-checks takedown and availability for **12 songs in one parallel wave** (about 8 seconds worst case): the top 9 by score plus the top 3 discovery candidates, so the discovery slot can always fill. The builder works only from songs that pass. Duplicate artists are removed before choosing the 9. If no valid mix comes from them, a second wave checks the next 12. If that still fails, the builder retries once on every song already checked; past about 16 seconds total it returns today's `insufficient_catalog` state instead of starting more checks, staying well inside the 29-second API limit. Each athlete's mix is built once a day, so a slower first open is acceptable. That replaces today's up-to-24 probes.

### Exploration and discovery

- **Mostly familiar.** About three of four songs come from known taste. Discover Weekly shows that familiar-adjacent songs build trust.
- **One discovery slot.** Phase 1 extends the #2092 `discovery` flag. "Unplayed artist matching a favorite tag" becomes "unplayed artist **similar** to a favorite artist, or matching a favorite genre". The highest score wins.
- **Fair exploration (Phase 2).** For a small explore share, about 1 in 5 mixes, the discovery artist is picked at random from the top 10 discovery candidates. The rest of the time the best one is picked. This is the same epsilon-greedy method Spotify used on Home. Each pick's probability is easy to log, which makes later tuning fair. Results are pooled by genre, because per-artist counts will be tiny.
- **Never at the cost of the workout.** If the difficulty curve can't be met with a discovery song, a familiar song is used. A valid workout beats a forced discovery.

### Cold start

- **New athlete:** popular songs spread across several genres, rather than the four biggest hits, so the first finished song reveals taste. After one or two finished songs, similar artists and genres take over. An optional "pick three genres" onboarding is a Phase 2 UI proposal.
- **New map:** it rides on its tags, artist genre and intensity. The discovery slot gives it exposure.
- **Artist with no tags:** genre from Wikidata (Phase 3); otherwise "unknown genre".

---

## 6. External data and licensing

| Option | Verdict | Why |
| --- | --- | --- |
| BeatSaver metadata, tags and stats | **Use** (already used) | Phase 1 fills missing song details for playable maps once, from the December 19 crawl. Phase 3 adds upvotes, mapper and upload date. |
| Wikidata artist genres (P136) | **Use in Phase 3** | CC0, so commercial use is fine ([P136](https://www.wikidata.org/wiki/Property:P136)). One-off offline matching of artist names; ambiguous names are skipped. |
| MusicBrainz | Optional, aliases only | Core data is CC0, but its tags and genres are CC BY-NC-SA, non-commercial ([license](https://musicbrainz.org/doc/About/Data_License)). |
| Spotify related artists, recommendations, audio features | **Don't use** | Closed to new apps since November 27, 2024. Spotify data may not train models ([Spotify for Developers](https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api)). |
| Paid music data (Last.fm commercial, Gracenote…) | **Don't buy now** | Revisit only if Phase 1 shows artist similarity is the weak link. |

---

## 7. Data and privacy

- **Plays stay private.** An athlete's history is used only for their own recommendations, as today. Nothing shows another athlete's activity.
- **Phase 1 shared data is catalog-only, plus today's popularity counts.** The snapshot holds tags, genres, artist links and the same per-song athlete counts already in `pop#30d`. It has no athlete IDs.
- **Co-play (Phase 2) has a floor.** A song pair counts only when at least 5 distinct non-test athletes contributed. A pair rising from 5 to 6 overnight could in theory hint at one person's play; that is filed as an unlikely follow-up, not a blocker.
- **The taste profile is never stored.** It is recomputed per request from the athlete's own partition, which export and deletion already cover.
- **New stored data is tiny.** Each daily mix records which reason picked each song, and the pick probability once Phase 2 exists. It lives in the existing `!for-you` item, so export and deletion cover it.
- **Deletion.** Snapshots are rebuilt nightly. Only today's and yesterday's are kept, for fallback. A deleted athlete's contribution is gone from shared counts within 2 days.
- **The replay test runs inside AWS.** It is a read-only Lambda invocation (or the same nightly code in dry-run mode) that outputs only aggregate scores. No athlete history leaves AWS, and nothing runs on Pico. Wikidata matching uses artist names only.

---

## 8. How it fits the stack (batch versus online)

**Nightly batch — its own invocation, no new timer.** The current nightly job runs inside `aerobeat-api`, which has a 29-second timeout, and already shares it with backfill, referrals and DMCA. The snapshot build gets its own invocation instead: a second target with `{"job":"recs"}` on the same `aerobeat-nightly` EventBridge rule, isolated with its own error handling. It needs about 60–120 seconds: 9,700 song-detail rows read with BatchGet (about 100 calls), plus one activity scan. Two options for the API Lead:

- **(Recommended)** a small separate Lambda, `aerobeat-recs`, built from the same code with a 5-minute timeout. The API stays at 29 seconds.
- Raise `aerobeat-api` to 240 seconds, as the backfill runbook already plans. Simpler, but it ties API and batch limits together.

Steps:

1. Read the catalog, keeping the current version hash per map so a newer version without a chart is never recommended.
2. Read song details in batches. Missing ones are skipped, not fetched; the one-off fill from the crawl closes the gap.
3. Read 30-day completed plays, excluding test accounts, for popularity (Phase 2 adds co-play).
4. Build tags, genres, artist genres, similar artists, popularity and per-artist and per-genre song lists.
5. Write `recs/snapshot-<date>.json.gz` (a few MB) to the private S3 bucket. The API uses today's file, falling back to yesterday's. Older files are deleted.

The nightly job **does not** write the song-details cache (the current runbook rule) and does not replace today's on-request popularity rebuild. Popular, stats and `/v1/playlists/mine` keep working if the batch fails.

**Online** (the existing For You and daily-mix routes):

1. Load the snapshot from S3 once per Lambda instance and keep it in memory, rechecking at most hourly.
2. Read the athlete's 30-day plays and picks, as today.
3. Score all songs, live-check the top 9 plus top 3 discovery candidates, then run the builder (second wave, then v1, as fallbacks).
4. Persist the mix as #2092 does, plus the reason for each song.

**Fallbacks.** No snapshot: run today's `for-you-v1` unchanged. No history: the cold-start popular mix. The algorithm version becomes `for-you-v2`, so old mixes still replay.

**DynamoDB:** no new tables, indexes or TTL changes.

---

## 9. How success is measured

**Offline replay test (gates each phase).** It runs inside AWS and outputs aggregates only (section 7).

- **Time split.** Build the snapshot from days 1–23 only. Then predict each athlete's completed plays on days 24–30 from their own earlier history. Nothing from the test days leaks in.
- **Count new songs separately.** Many next plays are replays of songs already played, which flatter the favorite-artist signal. The headline metric is **new-song hit rate**: how often a song the athlete hadn't played before, and then finished, was in our top 25.
- **Baseline.** Plain popularity, and today's `for-you-v1`. Note that today's plays were partly shaped by what v1 served.
- **Pass rule.** Phase 1 ships if its new-song hit rate beats popularity and the lower end of a bootstrap 90% confidence range is above zero. A bootstrap range resamples athletes to show how much the result could be luck. The test needs at least 200 test-period completions across at least 30 athletes. With fewer, the result is "not enough data": ship only if Derrick accepts a qualitative check, and repeat the test monthly.
- Also report catalog coverage (the share of songs recommended to anyone) and the `insufficient_catalog` rate, which must not rise.

**Online, after shipping** (from mix records and existing play events):

| Metric | Why | Target |
| --- | --- | --- |
| Songs finished / songs served in mixes | Our "watch time" | ≥ today within 4 weeks |
| Full mixes finished through Results | Real satisfaction | ≥ today |
| Discovery-slot vs. familiar-slot finish rate | Is discovery working? | Discovery ≥ 70% of familiar |
| New artists finished per athlete per month | Discovery outcome | Rising |
| Genre breadth per athlete | Don't narrow taste | Not falling |
| Saves from For You | Satisfaction | Rising |
| Pro 7-day return | Habit | Watch, don't gate |
| p95 first-open latency | Stack health | Under 10 s first open, under 1 s replay |

With few athletes, A/B tests can't detect small changes. Compare 4-week windows before and after, with confidence ranges, and compare discovery and familiar slots within the same mixes.

---

## 10. Cost

Prices are us-east-1 on-demand: DynamoDB reads $0.125 and writes $0.625 per million ([DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/on-demand/)); Lambda arm64 $0.0000133 per GB-second and $0.20 per million requests ([Lambda pricing](https://aws.amazon.com/lambda/pricing/)).

| Item | Today | 10,000 active athletes |
| --- | --- | --- |
| Nightly build: 1 GB × ~2 min × 30 nights = 3,600 GB-s | $0.05 | assumes the scan was replaced by counters (see below): 1 GB × ~2.5 min × 30 = 4,500 GB-s ≈ $0.06 |
| Nightly reads: ~10k song rows + activity scan | cents | 30 days × 10k athletes × ~2 plays/day ≈ 600k events per scan × 30 nights ≈ 18M reads ≈ $2.25 (eventually consistent reads halve it) |
| Online scoring: ~0.2 s × 1 GB once per athlete-day | cents | 300k × 0.2 GB-s ≈ $0.80 |
| Live checks: ~12 per first open (today up to 24) | lower | lower |
| S3 snapshot | < $0.01 | < $0.10 |
| Mix records (already written by #2092) | ~0 | ~$0.20 |
| **Total AWS** | **< $1/month** | **≈ $3–5/month** (upper bound, before counters) |

The activity `since()` read scans all stored history, not just 30 days, so time grows with history. DynamoDB bills scans per 4 KB read, not per item, so the read figure above is probably high. The real limit is **scan time**, not dollars: when the nightly build passes about 2.5 minutes (half its timeout), replace the scan with running counters or a date-keyed read, whatever the athlete count.

Other costs:

- **Engineering:** about 1–2 Lead-weeks for Phase 1, including the replay test.
- **Phase 3 chart pre-generation (optional):** Spark GPU time in the existing nightly window, not AWS money. It needs Spark Center scheduling and Derrick's GPU approval.
- **Data purchases:** none.

---

## 11. Phased delivery

Each phase ships only after the previous one meets its checks. Each gets its own Bead.

**Phase 0 — in flight, not part of this plan.** #2092 Pro daily mix and its unfamiliar-artist slot.

**Phase 1 — smallest useful engine (no new screens, no new external data).**
1. Measure song-detail coverage of the playable catalog. Fill gaps once from the December 19 crawl. That crawl may hold only IDs and versions; if it lacks tags, NPS or length, do a one-off, rate-limited BeatSaver lookup through the normal song-details write path (this affects the time estimate, not the design).
2. Nightly snapshot: normalized tags, genre and style, artist genres, similar artists from tags plus collaborations, smoothed popularity.
3. Online: score all playable songs (taste + intensity fit + popularity − recently played), one song per artist, discovery flag extended to similar artists, live checks on the top 9 plus 3 discovery candidates, second wave then v1 as fallbacks.
4. Mix records gain the reason for each song.
5. Time-split replay test; online metrics from existing mix data.
6. Docs: `README.md`, `docs/for-you-workouts.md`, and the `aerobeat-docs` architecture page through the docs gardener.
- **Done when:** the replay test passes (or Derrick accepts "not enough data"), a Pro daily mix works end to end on Latest, and latency and `insufficient_catalog` don't regress.

**Phase 2 — feedback, co-play and fair exploration.**
- Co-play (5-athlete floor) feeding similar artists and a co-play candidate source.
- Epsilon-greedy discovery slot with logged probabilities.
- Songs abandoned before half count as a mild negative.
- Genre balance if mixes are too samey.
- Proposed UI for Derrick: a "not for me" control, a one-tap rating after a song, and an optional genre pick at onboarding.

**Phase 3 — richer catalog and Radio.**
- Capture BeatSaver upvotes, mapper and upload date. Add per-day-since-upload popularity and a "fresh uploads" source.
- Wikidata genres for untagged artists.
- Use the full ~147k BeatSaver metadata for artist genres and similarity, not only playable maps.
- Optional: pre-generate charts for highly recommended maps that aren't hosted yet (Spark GPU, needs approval).
- Optional UI: "more like this" Radio from any song.

**Phase 4 — learned ranking, only when the data supports it.**
Tune weights by logistic regression on logged mixes (served song → finished?). Consider implicit-feedback matrix factorization ([Hu, Koren, Volinsky 2008](https://yifanhu.net/PUB/cf.pdf)) or item2vec ([Barkan and Koenigstein 2016](https://arxiv.org/abs/1603.04259)) for co-play. Start only past about 500 active athletes and 20,000 completed plays in 30 days, and only if it beats Phase 1 offline. Replace the nightly scan with running counters.

---

## 12. Decisions for Derrick

1. **Approve Phase 1 as scoped?** Recommended: yes.
2. **Recommend maps AeroBeat hasn't generated charts for yet?** That widens discovery from ~9.7k to ~147k maps but costs Spark GPU time. Recommended: not before Phase 3.
3. **Phase 2 UI additions** ("not for me", post-song rating, onboarding genre pick): which, if any? Decide after Phase 1.

---

## 13. Tasks

1. **Complete — ground and research.** Read the For You plans and source, #2092 status and infrastructure. Two research workers gathered YouTube/Spotify sources and inventoried data and infrastructure. Bead `aerobeat-web-assembly-4cfzk.2` created.
2. **Complete — write this design** (draft `4dc8eba`).
3. **Complete — two independent reviews plus a fresh check of the revision; all fixes applied** (section 14).
4. **Deferred — documentation.** This plan is the design record. Project docs are updated in Phase 1, step 6.
5. **Pending — commit, push, report** a phone summary to bb75 and update the Bead.

No code changes, deployments, AWS writes or heavy jobs on Pico were made for this design.

---

## 14. Review log

**Review A — technical feasibility** (reviewer `ae4aa1a9`; read the For You, activity and handler code, vendor Lambda, song-info, nightly and deploy files, and both #2092 review branches). Four blocking items, all fixed:
- The nightly job has 29 seconds, not 15 minutes → separate `recs` invocation, recommended as its own Lambda (§8).
- Upload date is used in Phase 1 but not captured → per-day popularity and fresh uploads moved to Phase 3 (§4, §11).
- Song details cover only looked-up songs → Phase 1 step 1 measures coverage and fills gaps from the crawl (§11).
- A rotating nightly metadata refresh doesn't fit and breaks the runbook rule → removed (§8).
- Non-blocking, also applied: discovery code exists on the review branch, so Phase 1 extends it; the on-request popularity rebuild stays as a fallback; snapshots are keyed by current version hash; storage is simplified to today plus yesterday; the cost arithmetic is shown; live-check failure handling is stated.

**Review B — product, citations, privacy, clarity** (reviewer `565bc81f`; read the whole document, spot-checked seven citations). Four blocking items, all fixed:
- Upload-date dependency (same as A).
- Replay test leaked test-period data → time split, with new songs reported separately (§9).
- A "20% better" pass needed a sample size → minimum test events and a bootstrap confidence range (§9).
- Privacy contradictions (exporting data to a dev machine; 7 snapshots versus 24-hour deletion) → test runs inside AWS; two snapshots, 2-day deletion wording (§7).
- Non-blocking, also applied: co-play deferred to Phase 2 with an honest scale note; weights made consistent; Phase 1 pick-probability logging dropped; Bart corrected to epsilon-greedy; intensity fit added; Phase 1 trimmed; citation wording softened (Covington "inspired by", Johnson nuance, TastePaths removed, Release Radar labeled as adapted); cost total fixed; glossary added; session IDs moved to the end.

**Fresh check of the revision** (reviewer `54d25f00`; read the whole document, verified `discovery` at `review/xyquq-song` `for-you-workout.js:121,138`, re-did the cost arithmetic). Confirmed the section 14 fixes. Two blocking items, both fixed: the live-check pool was 12 in one place and 24 in another, and could starve the discovery slot → 9 top plus 3 discovery candidates, with second-wave and v1 fallbacks (§5, §8). Leftover Phase 2 upload-date wording → Phase 3 (§3, §4). Non-blocking, also applied: scan-time trigger at 2.5 minutes, per-4 KB billing note (§10); review-branch repos named, and Phase 1 waits for #2092 on `main`; "with song details" and the new save weight worded consistently. The replay test's top 25 is deliberately wider than the 12 checked songs; it measures ranking, not mix building.

**Final fresh check** (reviewer `624548ab`; read sections 1–14, confirmed the 29-second timeout, catalog cache and full-table scan in source, and how the docs describe the crawl). No blocking items. Five non-blocking items, all applied: fresh uploads moved to Phase 3 in §5; a 16-second total budget for live checks; the crawl may lack song details, so there's a rate-limited lookup fallback; the 10k cost row assumes the scan was replaced; duplicate artists are removed before choosing the 9 songs to check.

**Filed follow-up (unlikely):** a co-play pair crossing the 5-athlete floor overnight could hint at one athlete's play. Likelihood low, impact low. Recommendation: safe to leave until co-play ships in Phase 2, then consider adding small random noise to counts.

---

## 15. Radio Stations — design (not yet approved)

Derrick, December 21, 10:55 PM ET: "I also love the radio idea, that's absolutely killer. Since all of our charts and variants are prebaked, we can easily build a radio player that allows you to workout to stations that fits predecided themes. I think it would be the same songs served to everyone working out to the station. Thoughts?"

Derrick, 11:08 PM ET: "For radio and for multiplayer, I'm okay with the athlete joining mid song and not having to wait, they would see the notes and obstacles and bombs as translucent until the 3.. 2.. 1.. countdown completes and jump into the song along with other athletes. The radio would also be multiplayer lobbies since it's a shared experience. That would be a phase of the radio stations plan we can enable after the radio stations exist"

### 15.1 What it is

A **station** is a themed, never-ending workout, such as "80s Cardio", "Anime Boss Fights" or "Chill Flow". Everyone tuned to a station hears the **same song at the same moment**, like real radio. Opening a station drops you into the song currently playing. You see its notes, obstacles and bombs as see-through shapes during a 3-2-1 countdown, then play live from there. Each athlete plays their own difficulty and modifiers on the same song. A later phase turns each station into a multiplayer lobby: you see who else is tuned in and how they're scoring.

**My view on Derrick's question:** yes, the same songs for everyone is the right call. It is what makes it feel like radio and a shared class, and it's also the cheapest design. One schedule per station per day is built once and cached. Every player computes "what's playing now" from the clock alone, so v1 needs no real-time server.

### 15.2 The schedule: same songs for everyone, per station per day

- **Nightly build.** The same nightly recs job (section 8) writes `recs/stations/<date>.json`. That's one file listing each station's songs for the day, in order, with each song's exact length. A station day runs from the existing Playlist of the Day rollover hour (`daily.releaseHourUtc`, default 5 AM UTC).
- **A playlist that loops.** Each station gets about 2–3 hours of unique songs, which repeat through the day. Repeats are fine on radio; Release Radar-style rules keep them from feeling stale: no artist twice within 5 songs, and no song repeated within 2 hours.
- **"What's playing now" is arithmetic.** Position = (now − station day start) mod the loop's total length. That gives the song index and the second within the song. The client corrects its clock using the server's HTTP `Date` header, sampled a few times, so all players agree within about a quarter second. Radio doesn't need tighter than that; multiplayer (Phase R3) does.
- **Serving.** `GET /v1/stations` lists stations. `GET /v1/stations/:id/today` returns the day's schedule, with `Cache-Control` set until the next rollover. Every athlete gets the same response, so it caches at the edge and costs almost nothing.
- **Safety.** Every song in a schedule must pass today's eligibility rules and have a generated chart for its current version. Takedowns can't wait for tomorrow. The schedule route rechecks the takedown table on each read (it's small and already read per request) and marks a removed song "skip". Clients jump to the next song, and everyone stays aligned because the skipped slot's time still passes.
- **Workout shape.** Stations aren't 3–4 song mixes, so the For You difficulty curve doesn't apply. Each station has an intensity band instead, such as "Chill" (NPS 2–4) or "Peak" (NPS 4–6), and the order alternates harder and easier songs so it stays sustainable for an hour.

### 15.3 Joining mid-song with see-through notes

This matches the existing lobby design's mid-song join requirement (`aerobeat-web-assembly-lobby-plan/.plans/2026-12-03-lobby-multiplayer-architecture.md`, "Shared clock, mid-song joins and scoring") and reuses what the game already has:

1. **Tune in.** The client reads the schedule and computes the current song and position.
2. **Load.** It fetches the chart variant and the song audio. BeatSaver audio comes straight from BeatSaver to the browser, as today; AeroBeat never hosts it. While a song plays, the client prefetches the next song, so later songs start seamlessly.
3. **Preview, then countdown.** It seeks to a point about 3 seconds ahead plus loading time, then plays audio and shows the notes, obstacles and bombs **translucent**: visible and moving in time, but not interactive. Over that time the 3-2-1 countdown runs. The session coordinator already has a countdown (`aerobeat-web-gameplay/src/session-coordinator.js:147-150`) and seeking (`seekTo`, `:857-910`). Seeking already drops notes before the seek point, so a late join counts no false misses.
4. **Go live.** At "go" the notes turn solid and the athlete plays the rest of the song. The run is marked partial, and scoring and rating count only the part played, under today's rules.
5. **If the song is nearly over** (less than about 20 seconds left after loading), the athlete watches it out translucent and joins the next song from the start.

**New client work:** a "translucent, non-interactive" render state for notes, obstacles and bombs. The renderer has opacity today only for the track glass, dimmed equipment and hit remnants. Notes keep their left and right hand colors when translucent, so they stay readable. This is a visible change, so it needs Derrick's review on Latest.

### 15.4 Own difficulty and modifiers, same song

- The station schedule names only **songs and timing**. Each athlete's client requests their own variant of that song through today's package routes, with their own mode (Flow, Boxing or Mixed), turn setting (off, 90 or 360), knees and difficulty. The server already chooses the variant from the requester's recipe and checks access per song (`src/api/handler.js:638-646`), so no new chart work is needed.
- All variants of one song share the same audio and timeline, so everyone stays in sync whatever their difficulty.
- **Gap:** a song can enter a station before every variant of it has been generated. The nightly build includes only songs whose default variant is ready, and the station keeps a fallback order: athlete's choice → nearest generated variant → default Flow. The athlete sees which one they got. Generating missing variants for station songs is optional Spark GPU work in the existing nightly window.
- Station songs count as "served", like Playlist of the Day songs (`isServed`, `handler.js:641`), so they don't use up an athlete's daily pick allowance.

### 15.5 Station themes and curation

- **Hand-picked themes, auto-picked songs.** A human (Derrick or the playlist curator Lead) defines each station once: name, cover, intensity band, genre and style tags to include and exclude, and optional seed artists. The nightly job fills it automatically from the recommendation snapshot (section 8): songs matching the tags, artists similar to the seeds, popularity, intensity band and eligibility. This is Spotify Radio's approach: a seed defines the station and the engine finds the songs.
- **Playlist of the Day mixed in.** Each station includes that day's Playlist of the Day songs that fit its band, about one per hour. That promotes the daily and gives stations a fresh hook every day. The Playlist of the Day publication gate still applies to the daily itself, not to stations.
- **Station list v1:** about 6 stations covering the main BeatSaver genre tags and intensity bands, for example Pop Hits (mixed), Electronic Energy (peak), Rock & Metal (peak), Anime & Games (mixed), Chill Flow (chill) and Throwback (mixed). The final names and list are Derrick's call.
- **Curation checks.** A station config is a small JSON file in the repo, reviewed like code. The nightly build warns when a station has fewer than 2 hours of eligible songs.
- **Personalized "My Station"** (For You as an endless station) is possible later. It isn't shared radio, so it isn't in the first phases.

### 15.6 Free versus Pro

These follow today's entitlements, which make variants and boxing Pro-only:

| | Free | Pro |
| --- | --- | --- |
| Stations | 2–3 featured stations | All stations |
| How you play | Default Flow at automatic difficulty | Own mode, turns, knees, difficulty |
| Join mid-song | Yes | Yes |
| Multiplayer lobby (Phase R3) | See who's tuned in, play alongside | Plus live scores and leaderboard per song |
| My Station (later) | No | Yes |

Recommendation: keep a real free taste of radio, since it's the best demo of the product. The final split is Derrick's pricing call.

### 15.7 Phases

- **R1 — Solo stations (smallest useful).** Station config files; nightly schedule build; `/v1/stations` routes with takedown recheck; a station player in the existing menu; clock sync; prefetch; mid-song join with translucent countdown; own variant per athlete; Playlist of the Day mixed in; Free and Pro split. No real-time server. It needs the Phase 1 recommendation snapshot (`4cfzk.4`) for song picking. A simpler fallback is tag-only filtering from song details if R1 must ship first. New UI (station list, player, translucent state) goes to Latest for Derrick's review.
- **R2 — Station polish.** "Tuned in now" counts, from a lightweight heartbeat every 60 seconds to a counter with a 2-minute expiry; a mini-schedule ("up next"); favorites; variant generation for station songs in the Spark window; more stations.
- **R3 — Multiplayer lobbies per station.** This follows the existing lobby design (`2026-12-03-lobby-multiplayer-architecture.md`). Each station is a shared room; large stations split into rooms of about 20. It adds API Gateway WebSocket presence, tighter clock sync (within 100 ms), and live scores per song sent about once a second. Friends appear first. The lobby design's age-based sharing defaults, privacy notices, mute, block and report, and the UK Online Safety Act review all apply. Voice chat is a separate later decision, not part of R3.
- **R4 — Later options.** Avatars or ghosts of others in VR, a personalized My Station, live hosted events.

### 15.8 Cost

Prices: [API Gateway WebSocket](https://aws.amazon.com/api-gateway/pricing/) $1.00 per million messages and $0.25 per million connection-minutes; Lambda and DynamoDB as in section 10.

| Item | R1/R2 at 1,000 daily station listeners × 45 min | R3 at the same use |
| --- | --- | --- |
| Nightly schedule build | ~seconds inside the recs job, ~$0 | same |
| Schedule reads (cached, 1 per tune-in) | ~$0.01/month | same |
| Chart and package reads (existing routes) | same as playing those songs today | same |
| Audio | $0 to AeroBeat (BeatSaver serves it to the browser) | same |
| R2 tuned-in heartbeat (1/min) | 1.35M Lambda + DynamoDB requests ≈ $1–2/month | replaced by WebSocket presence |
| R3 WebSocket: 1.35M connection-minutes | — | ≈ $0.34/month |
| R3 live scores, 1 message/s each way through a fan-out Lambda | — | ~81M messages in + room broadcasts ≈ $80–150/month, mainly messages and Lambda. Batching scores to once every 2 seconds and sending only rank changes cuts it to about $20–40. |
| **Total** | **≈ $1–3/month** | **≈ $25–150/month, depending on update rate** |

Engineering: R1 about 2–3 Lead-weeks (backend schedule about 1 week; client player, clock and translucent join about 1–2 weeks). R3 is the big one, about 4–6 Lead-weeks, because real-time presence, sync and safety are new to the stack.

### 15.9 How Radio success is measured

- **Minutes per station session**, and full songs finished per session.
- **Join-to-live success:** the share of tune-ins that reach "go" within 6 seconds, and the share of partial songs finished after joining.
- **Sync:** reported clock offset across clients; R1 target within 250 ms.
- **Return:** listeners who come back within 7 days; Free-to-Pro conversion from station users.
- **Safety:** zero taken-down songs played after the takedown reaches the table.

### 15.10 Decisions for Derrick

1. Approve R1 (solo stations with mid-song join)? Recommended: yes, after recommendation Phase 1's snapshot exists, or with the tag-only fallback if Radio should come first.
2. The v1 station list and names.
3. The Free versus Pro split in 15.6.
4. R3 multiplayer is a separate approval after R1 ships, and includes the lobby design's safety review.

### 15.11 Review log

_(filled in as reviews complete)_

---

## Session references

- Design Lead: `pico/session-7de80da2-45ec-4dac-bff1-c32bd56ba72e`
- Coordinator bb75: `pico/session-bb753827-0df8-4e8c-ab91-f9a08e21b1d1`
- API Lead a647: `pico/session-a6479cff-da53-4f1a-9b6c-ea32ca4227c1`
- Covers/For You Lead 992441ca: `pico/session-992441ca-a9bb-4f92-a9b7-2649d179e59b`
