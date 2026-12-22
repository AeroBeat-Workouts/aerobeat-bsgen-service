# Recommendation and discovery engine — architecture design

**Date:** 2026-12-21
**Status:** Draft — design only, awaiting Derrick's approval of Phase 1
**Last Updated:** 2026-12-21 10:40 PM ET
**Blocked Reason:** None
**Agent:** Pico Task Lead `pico/session-7de80da2-45ec-4dac-bff1-c32bd56ba72e`, reporting to Coordinator `pico/session-bb753827-0df8-4e8c-ab91-f9a08e21b1d1`
**Bead:** `aerobeat-web-assembly-4cfzk.2` (child of the For You epic `4cfzk`; the Pro daily mix is `4cfzk.1` / #2092)
**Current Decision:** Derrick to approve, change or reject Phase 1 (the smallest useful version). Nothing is built until then.
**Next Acceptance Check:** after approval, an offline replay test showing that Phase 1 predicts athletes' next completed plays better than plain popularity (section 9).
**Owners if approved:** API Lead a647 (`pico/session-a6479cff-da53-4f1a-9b6c-ea32ca4227c1`) owns the nightly job, storage and Lambda wiring. Covers/For You Lead 992441ca (`pico/session-992441ca-a9bb-4f92-a9b7-2649d179e59b`) owns the ranker and the mix composer. Each phase gets its own Bead.
**Dependencies:** #2092 Pro daily mix (on review branches `review/xyquq-song` and `review/xyquq-song-storage`, not yet on `main`). The in-progress "unfamiliar artist" slot. Phase 1 builds on both and does not change their contracts.

Derrick, December 21, 10:17 PM ET (via bb75): "create a new task lead to design the architecture for a proper recommendation engine based on similar artists, genres, tags, and popularity, let's use YouTube and Spotify as inspirations for our recommendation and discovery engine".

---

## Goal

Pick songs each athlete will actually finish and enjoy, while steadily introducing them to new artists. Use similar artists, genres, tags, popularity and co-play (songs played by the same athletes), on the existing AWS Lambda + DynamoDB stack, at near-zero running cost.

---

## 1. Summary

- **What it does.** Every night a batch job turns the catalog and the last 30 days of plays into a small "feature snapshot": song tags split into genre and style, a genre for every artist, a list of similar artists, songs often played together, and a smoothed popularity score. When a Pro athlete opens For You, the API reads their own recent plays and saves (their *taste profile*). It pulls a few hundred candidates from that snapshot, scores them, and hands the best to the existing workout composer. The composer keeps today's rules: 3–4 songs, 15–25 minutes and the difficulty curve. One slot stays reserved for an artist the athlete hasn't played.
- **Why two stages.** YouTube's design: a cheap step narrows the catalog to a few hundred plausible songs, then a more careful step ranks them ([Covington et al. 2016](https://research.google/pubs/deep-neural-networks-for-youtube-recommendations/)). Today For You only ever considers 24 songs, chosen mostly by recent plays and sorted IDs, so taste can't reach most of the catalog.
- **What changes for the athlete.** Phase 1 adds no new screens. The daily mix simply gets better, and the discovery slot gets smarter.
- **Cost.** Under $1 a month in AWS at today's scale, and about $5–20 a month even at 10,000 active athletes (section 10). The real cost is engineering time.
- **Recommendation.** Approve Phase 1 only. Don't buy data or use Spotify's API (section 6). Decide on Phases 2–4 using Phase 1's measured results.

---

## 2. What exists today (facts from the repos)

- **Catalog.** BeatSaver has about 147,000 published maps (Spark-C crawl, December 19). AeroBeat has generated charts for about 9,700 map versions; only those can be played without new GPU work. `catalogMaps()` scans `aerobeat-catalog` (one row per chart) and caches it for an hour per Lambda (`aerobeat-vendor-aws/src/lambda.js:137-147`). AeroBeat never hosts BeatSaver audio.
- **Song metadata.** BeatSaver data is cached under `songinfo#beatsaver:<id>` in `aerobeat-meta`. It holds artist, title, tags, BPM, seconds, NPS, NSFW flag, availability, version hash, and BeatSaver plays and downloads (`aerobeat-vendor-aws/src/song-info.js:48-53`). Mapper, upvotes and upload date are not captured. There is no genre field. BeatSaver *tags* include about 36 genre tags (Pop, Rock, Electronic, Anime, Video Game…) and 7 style tags (Tech, Speed, Dance Style, Fitness…), with at most two of each per map ([tag list](https://context7.com/beatmaps-io/beatsaver-common-mp/llms.txt)). Many maps have none.
- **Athlete signals.** Completed and partial `song_play` events in the athlete's own partition of `aerobeat-activity`, with duration, mode, difficulty and context. Library picks (`pick#athlete#song`). Saved playlists in My Music. No song-skip or "not for me" event exists. Test accounts are flagged and excluded from shared counts (`src/domain/activity.js:16-18`).
- **Popularity.** `pop#30d` counts unique athletes per song over 30 days. It is rebuilt on request when older than 24 hours (`src/api/handler.js:147-155`).
- **Current ranking** (`src/domain/for-you-workout.js`, `for-you-v1`). Score = 2 × artist affinity + average tag affinity. Ties go to songs not played in 7 days, then AeroBeat popularity, then BeatSaver plays and downloads. A pick counts 1 and a completed play counts 2. The candidate pool is 24 songs (`src/domain/for-you-service.js:30-47`), each probed live at BeatSaver.
- **Infrastructure.** us-east-1. `aerobeat-api` is Node 22 on arm64 with 1 GB and a 29-second timeout. Eight on-demand DynamoDB tables; only `aerobeat-social` has TTL (automatic expiry) enabled. One private S3 charts bucket. One EventBridge nightly job at 2:30 AM ET (`aerobeat-vendor-aws/ops/deploy.sh:189-193`).
- **Not found:** artist similarity data, a genre taxonomy, MusicBrainz data, any code for the "unfamiliar artist" slot.

---

## 3. What we borrow from YouTube and Spotify

| Lesson | Source | How AeroBeat uses it |
| --- | --- | --- |
| Two stages: candidate generation, then ranking | [YouTube DNN, Covington et al. 2016](https://cseweb.ucsd.edu/classes/fa17/cse291-b/reading/p191-covington.pdf) | Several cheap candidate sources feed one ranker. No neural network; lookups are enough for this catalog. |
| Optimize for watch time, not clicks | same paper; [YouTube blog, 2021](https://blog.youtube/inside-youtube/on-youtubes-recommendation-system/) | Optimize for *songs finished* and saves, not mixes opened. |
| "Example age" corrects the bias toward old items | Covington et al. | Divide BeatSaver plays by days since upload. A new map isn't buried under years-old hits. |
| Train on the next event, not a random held-out one | Covington et al. | Offline tests predict each athlete's next completed play from earlier plays only. |
| Satisfaction beats engagement; correct for slot position | [Zhao et al. 2019](https://research.google/pubs/recommending-what-video-to-watch-next-a-multitask-ranking-system/) | Weight saves above plays. Log each song's position in the mix. |
| New items deserve a fair chance | [YouTube Help](https://support.google.com/youtube/answer/16533387) | A small exposure budget for new uploads and unfamiliar artists. |
| Discover Weekly: a small, regular set builds a habit, and a few familiar songs build trust | [Spotify Engineering 2015](https://engineering.atspotify.com/2015/11/what-made-discover-weekly-one-of-our-most-successful-feature-launches-to-date) | The daily mix is our Discover Weekly: mostly familiar-adjacent, one discovery slot. |
| Taste profile = plays, skips, saves, searches; users can exclude items | [Spotify: Understanding recommendations](https://www.spotify.com/us/safetyandprivacy/understanding-recommendations) | Taste profile computed on request from the athlete's own 30 days. A "not for me" control is proposed for Phase 2. |
| Discover Weekly uses co-occurrence in playlists | [Jacobson et al. 2016](https://dl.acm.org/doi/10.1145/2959100.2959120); [Johnson 2014](https://stanford.edu/~rezab/nips2014workshop/submits/logmat.pdf) | Our "playlists" are athlete sessions and saves. Johnson's results show plain popularity is a strong baseline with sparse data, so we must beat it first. |
| Radio: a seed song yields a station of related songs | [Spotify Radio](https://support.spotify.com/us/article/spotify-radio/) | The same similar-songs lists can power a "more like this" feature later (Phase 3, needs UI approval). |
| Release Radar rules: one song per artist, unplayed songs only | [Spotify for Artists](https://support.spotify.com/us/artists/article/getting-music-on-release-radar/) | At most one song per artist per mix; skip songs played in the last 7 days when possible. |
| Explore with a small random share; log the probability of each pick | [Bart, McInerney et al. 2018](https://dl.acm.org/doi/10.1145/3240323.3240354) | The discovery slot is chosen by Thompson sampling (section 5). Each pick's probability is logged so later tuning is fair. |
| Recommendations can narrow taste; broad listeners churn less | [Anderson et al. 2020](https://www.cs.toronto.edu/~ashton/pubs/alg-effects-spotify-www2020.pdf) | Track each athlete's genre breadth and don't let it shrink. |
| Best discoveries sit between taste clusters | [TastePaths, Spotify Research 2022](https://research.atspotify.com/2022/03/tastepaths-enabling-deeper-exploration-and-understanding-of-personal-preferences-in-recommender-systems) | Discovery candidates come from artists *similar* to favorites, not random ones. |

**What we deliberately don't copy:** deep networks, audio models and large A/B tests. They need millions of users. With a small athlete base, simple counts plus popularity will beat them.

---

## 4. Signals

| Signal | How it is computed | Where it comes from |
| --- | --- | --- |
| **Tags** | Normalize BeatSaver tags into two groups, genre and style, through a small alias map (for example "hiphop" and "hip hop & rap" become one). Unknown tags are kept as plain tags. | Cached song metadata |
| **Genres** | A map's genre is its BeatSaver genre tag. When a map has none, it inherits its artist's genre: the most common genre tags across all that artist's maps. Later, artists with no tagged maps can take their genre from Wikidata (Phase 3). | Tags, then Wikidata |
| **Similar artists** | For each artist, the top 20 similar artists by a blend of (a) overlap in their genre and style profiles, (b) co-play: the same athletes finish both, with enough distinct athletes (section 7), and (c) collaborations: "A feat. B" and "A & B" link A and B. | Nightly batch |
| **Popularity** | A blend of AeroBeat's 30-day unique athletes, which best reflects our audience, and BeatSaver plays per day since upload. Both are smoothed so tiny counts don't swing ranks. When upvotes are captured (Phase 3), the upvote ratio is added as a quality signal. Test accounts are excluded, as today. | `pop#30d`, song metadata |
| **Co-play** | Songs completed by the same athlete within the same day, plus songs saved together. Counts are normalized so hits don't pair with everything. Each song keeps its top 50 neighbors, from pairs seen by enough distinct athletes. | 30-day activity, nightly |
| **Taste profile** (per athlete, on request) | Weighted artist, genre, style and tag counts from the last 30 days: a completed play counts 2, a pick 1, a save 1. A partial play (stopped before 50%) counts −1 for that song only (Phase 2). | The athlete's own partition |

---

## 5. How a mix is built

### Stage 1 — candidate generation (a few hundred songs)

Each source returns up to about 60 songs, labeled with the source that found them:

1. **Favorite artists:** other songs by the athlete's top artists.
2. **Similar artists:** songs by artists similar to their top artists.
3. **Genre and tag match:** popular songs in their top genres and styles.
4. **Co-play neighbors:** songs often finished alongside their recent completions.
5. **Popular:** overall popular songs, which also cover cold start.
6. **Fresh:** recent uploads matching their genres.

Every candidate must pass today's eligibility rules: public BeatSaver, generated chart available, not removed or taken down, not NSFW, known NPS ≤ 6, and duration known.

### Stage 2 — ranking

Phase 1 uses a simple, explainable weighted score, not a trained model:

`score = taste match (artist, similar artist, genre, style, tag) + co-play strength + smoothed popularity + freshness bonus − recently played penalty`

The weights start hand-tuned and are checked by the offline replay test (section 9). Each score keeps its strongest reason, for example "similar to X". That reason can later explain a pick on screen, as Spotify's Home shelves do. Showing it is a UI change for Derrick to approve, not part of Phase 1.

### Stage 3 — the mix (existing composer, rules unchanged)

The top ~24 ranked songs go to today's composer. It keeps 3–4 songs, 15–25 minutes, NPS ≤ 6, the opener-low curve and steps of at most 1.6. The #2092 daily rules also stay: persist on first open, exclude the previous mix, keep seven mixes. Two re-ranking rules are added:

- **At most one song per artist per mix** (Release Radar rule).
- **Genre balance:** the mix should roughly match the athlete's genre mix rather than be all one genre ([calibrated recommendations, Steck 2018](https://dl.acm.org/doi/10.1145/3240323.3240372)).

### Exploration and discovery balance

- **Familiar first.** About three of four songs come from the athlete's known taste. Discover Weekly shows that familiar-adjacent songs build trust.
- **One discovery slot**, as already agreed: an artist the athlete has never completed, whose genre or style matches their favorites. Phase 1 picks the highest-scoring such artist from the similar-artist list first, then genre match. Phase 2 makes this a fair exploration choice with Thompson sampling ([Chapelle and Li 2011](https://proceedings.neurips.cc/paper_files/paper/2011/file/e53a0a2978c28872a4505bdb51db06dc-Paper.pdf)). Each candidate artist gets a running tally of discovery songs athletes finished versus abandoned. The pick is a random draw weighted by that tally, so unproven artists still get chances while proven ones win more often.
- **Fall back gracefully.** If the curve can't be met with a discovery song, the composer may use a familiar song. Today's no-weakening rule stands: a valid workout beats a forced discovery.

### Cold start

- **New athlete (no plays):** the mix uses popular songs spread across several genres rather than the top four hits, so the first completed song reveals taste. After one or two completions, co-play neighbors and similar artists take over. That matches the request: newcomers get popular songs. An optional "pick three genres you like" onboarding is a UI addition proposed for Phase 2, only if Derrick wants it.
- **New map:** it has no plays, so it rides on its tags, artist genre and BPM. The fresh source and the discovery slot give it exposure; example-age popularity stops it from being buried.
- **New artist with no tags:** the genre comes from Wikidata (Phase 3); otherwise it's treated as "unknown genre" and can still appear through co-play.

---

## 6. External data and licensing

| Option | Verdict | Why |
| --- | --- | --- |
| BeatSaver metadata, tags and stats | **Use** (already used) | Already fetched and cached. Phase 3 adds upvotes, mapper and upload date from the same API response. |
| Wikidata artist genres (P136) | **Use in Phase 3** | CC0, so commercial use is fine ([P136](https://www.wikidata.org/wiki/Property:P136)). It is one-off matching of artist names, done offline on a dev machine; ambiguous names are skipped. |
| MusicBrainz core data (artist IDs, aliases) | Optional | Core data is CC0, but its tags and genres are CC BY-NC-SA, which is non-commercial ([license](https://musicbrainz.org/doc/About/Data_License)). Use only for alias matching, if Wikidata matching proves weak. |
| Spotify related artists, recommendations, audio features | **Don't use** | Closed to new apps since November 27, 2024, and the terms forbid using Spotify data to train models ([Spotify for Developers](https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api)). |
| Paid music data (for example Last.fm commercial, Gracenote) | **Don't buy now** | Revisit only if Phase 1 shows artist similarity is the weak link. |

---

## 7. Data and privacy

- **Plays stay private.** An athlete's history is used only for their own recommendations, as today. Nothing shows "athletes like you played…" or any other athlete's activity.
- **Shared aggregates have a floor.** Co-play pairs and similar-artist links from co-play count only when at least 5 distinct non-test athletes contributed. One person's habits can't be read back from the snapshot. Below that floor, similarity comes from tags and genres only.
- **The taste profile is not stored.** It is recomputed on each request from the athlete's partition. That partition is already covered by account export and deletion.
- **New stored data is small and covered by deletion.** Phase 1 adds one record per daily mix: which songs, from which source, at which position, with what pick probability. It goes inside the existing `!for-you` daily-mix item in the athlete's partition, so export and deletion cover it. Mixes older than the seven kept are dropped, as now. When an account is deleted, nightly aggregates drop its plays on the next run, within 24 hours.
- **The snapshot holds only catalog and aggregate data.** It contains no athlete IDs. It sits in the private S3 bucket under `recs/`.
- **No athlete data leaves AWS.** Wikidata matching runs on artist names only.

---

## 8. How it fits the stack (batch versus online)

**Nightly batch** (an extra step in the existing 2:30 AM ET `aerobeat-nightly` job; no new service or timer):

1. Read the catalog list and cached song metadata for catalog maps.
2. Read the last 30 days of activity, excluding test accounts. This uses the same scan as today's popularity rebuild, and also takes over that rebuild.
3. Build the snapshot: normalized tags, genres, artist genres, similar artists, co-play neighbors, popularity and per-genre and per-artist song lists.
4. Write one compressed JSON file to S3, `recs/snapshot-<date>.json.gz`, plus a small `recs/current` pointer. This is a few MB at today's catalog size. Keep the last 7 for rollback.
5. Refresh stale song metadata in rotation, about a seventh of the catalog each night, so request time needs fewer live BeatSaver calls.

At today's size (9,700 versions, a small activity table) this takes well under a minute of Lambda time. If it ever nears the 15-minute Lambda limit, move it to a dedicated batch Lambda; it doesn't need to move off AWS.

**Online** (inside today's `GET /v1/workouts/for-you` and the daily-mix route):

1. Load the snapshot from S3 once per Lambda instance and keep it in memory. Reload it when the pointer changes, checked at most hourly.
2. Read the athlete's 30-day plays and picks, as today.
3. Generate candidates, rank them and run the composer, all in memory, in tens of milliseconds.
4. Live-check only the 3–4 chosen songs, plus a few spares in case one fails, for takedown and availability. Today it probes up to 24 songs.
5. Persist the mix as #2092 does, with the new source and probability fields.

**Fallbacks.** If the snapshot is missing or bad, run today's `for-you-v1` path unchanged. If the athlete has no history, use the cold-start popular mix. The algorithm version moves to `for-you-v2`, so old mixes stay replayable.

**DynamoDB.** No new tables. No new indexes. No TTL change in Phase 1.

---

## 9. How success is measured

**Offline, before each phase ships** (the next acceptance check). Replay real 30-day history with synthetic IDs only. For each athlete's completed play, predict it from strictly earlier events. The test runs on a dev machine against an exported anonymized activity sample, not on Pico and not against live AWS. Report:

- **Hit rate@25:** is the next completed song in the top 25 candidates? Phase 1 must beat plain popularity by a clear margin, roughly 20% relative. If it doesn't, Phase 1 doesn't ship; we tune or stop.
- **Coverage:** the share of the catalog recommended to anyone in a week.
- **Discovery hit rate:** how often a never-played artist in the top 25 is later completed.
- **No regression:** the `insufficient_catalog` rate does not rise.

**Online, after shipping** (from mix records and existing play events):

| Metric | Why | Target |
| --- | --- | --- |
| Mix song completion: songs finished / songs served | The "watch time" equivalent | ≥ today's rate within 4 weeks |
| Full-mix completion through Results | Real satisfaction | ≥ today |
| Discovery-slot completion vs. familiar-slot completion | Is discovery working without hurting? | Discovery ≥ 70% of familiar |
| New artists completed per athlete per month | Discovery outcome | Rising |
| Genre breadth per athlete (Anderson et al.) | Don't narrow taste | Not falling |
| Saves from For You | Satisfaction signal | Rising |
| Pro 7-day return | Habit (Discover Weekly lesson) | Watch, don't gate |
| p95 For You latency | Stack health | Under 3 seconds (now up to 24 live probes) |

With few athletes, A/B tests won't detect small changes. Compare 4-week windows before and after, with confidence ranges, and compare discovery and familiar slots within the same mixes. Keep logged pick probabilities so a fair comparison is possible later.

---

## 10. Cost

AWS prices are us-east-1 on-demand: DynamoDB reads $0.125 and writes $0.625 per million ([DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/on-demand/)); Lambda arm64 $0.0000133 per GB-second and $0.20 per million requests ([Lambda pricing](https://aws.amazon.com/lambda/pricing/)).

| Item | Today's scale | 10,000 active athletes |
| --- | --- | --- |
| Nightly batch (1 GB, ~1–5 min) | ~$0.10/month | ~$1/month |
| Activity scan for aggregates | cents | ~$2–5/month (the scan grows with history; Phase 4 can replace it with incremental counters) |
| Online scoring (~0.2 s extra × 1 GB per mix, once per athlete-day) | cents | ~$1/month |
| Fewer BeatSaver probes per request | saves time | saves time |
| S3 snapshot storage and reads | < $0.01 | < $0.10 |
| Mix record writes (one per mix, already written by #2092) | ~0 | ~$0.20 |
| **Total AWS** | **< $1/month** | **≈ $5–20/month** |

Other costs:

- **Engineering:** about 1–2 Lead-weeks for Phase 1, including the replay test.
- **Phase 3 pre-generation:** GPU time on the Sparks inside the existing nightly backfill window, not AWS money. It is the only material compute cost here, and it needs Spark Center scheduling and Derrick's GPU approval.
- **Data purchases:** none.

---

## 11. Phased delivery

Each phase ships only if the previous one met its offline and online checks. Each gets its own Bead and owners.

**Phase 0 — in flight, not part of this plan.** #2092 Pro daily mix and the unfamiliar-artist slot, by Leads a647 and 992441ca. Phase 1 builds on them unchanged.

**Phase 1 — smallest useful engine (no new screens, no new external data).**
- Nightly snapshot: tag normalization into genre and style, artist genres from tags, similar artists from tags plus collaborations plus co-play (with the 5-athlete floor), co-play neighbors, example-age popularity.
- Online: six candidate sources, a weighted ranker that keeps a reason for each pick, one song per artist, genre balance, a discovery slot from similar artists, snapshot fallback to v1.
- Mix records gain source, position and probability.
- Offline replay test and the online metrics above, recorded in the existing mix data.
- **Done when:** it beats popularity offline, an installed Pro daily mix on Latest works end to end, and latency and `insufficient_catalog` don't regress.

**Phase 2 — feedback and fair exploration.**
- Partial plays (stopped before 50%) become a mild negative signal.
- Thompson sampling for the discovery slot.
- Proposed UI, for Derrick to approve or skip: a "not for me" control on mix songs, a one-tap rating after a song (YouTube's valued watch time), and an optional genre pick at onboarding.

**Phase 3 — richer catalog knowledge and Radio.**
- Capture BeatSaver upvotes, mapper and upload date.
- Wikidata artist genres for untagged artists.
- Use the full ~147k BeatSaver metadata snapshot, uploaded to S3, for artist genres and similarity, not just the ~9.7k playable maps.
- Optional: pre-generate charts for the most-recommended maps not yet hosted, in the Spark nightly window (needs GPU approval).
- Optional, a UI addition: "more like this" Radio from any song.

**Phase 4 — learned ranking, only when data supports it.**
Use logistic regression on logged mixes (served song → finished?) to tune the weights. Consider implicit-feedback ALS ([Hu, Koren, Volinsky 2008](https://yifanhu.net/PUB/cf.pdf)) or item2vec ([Barkan and Koenigstein 2016](https://arxiv.org/abs/1603.04259)) for co-play. Start only past a threshold, for example 500 active athletes and 20,000 completed plays in 30 days, and only if it beats Phase 1 offline. Replace the activity scan with incremental counters if the scan grows expensive.

---

## 12. Decisions for Derrick

1. **Approve Phase 1 as scoped?** (Recommended: yes.)
2. **Should recommendations ever include maps AeroBeat hasn't generated charts for yet?** That widens discovery from about 9.7k to about 147k maps, but costs Spark GPU time (Phase 3). Recommended: not before Phase 3.
3. **Phase 2 UI additions** — a "not for me" control, a post-song rating, and an onboarding genre pick: which, if any? Decide after Phase 1.

---

## 13. Tasks

1. **Complete — ground and research.** Read the For You plans and source, #2092 status and the infrastructure. Two research workers: one gathered the YouTube and Spotify sources, one inventoried data and infrastructure. Bead `aerobeat-web-assembly-4cfzk.2` created.
2. **Complete — write this design** in `aerobeat-bsgen-service/.plans/`.
3. **In progress — two independent reviews** (results below).
4. **Pending — documentation.** This plan is the design record. After approval, the Phase 1 Lead updates `README.md` and `docs/for-you-workouts.md`, plus the matching `aerobeat-docs` architecture page through the docs gardener.
5. **Pending — commit, push, report** a phone-friendly summary to bb75 and update the Bead.

No code changes, deployments, AWS writes or heavy jobs on Pico were made for this design.

---

## 14. Review log

_(filled in below as reviews complete)_
