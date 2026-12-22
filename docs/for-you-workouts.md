# For You workouts

For You offers a ready-to-play personal mix. It selects and orders existing songs; it does not remix audio. The service never stores BeatSaver audio for this feature.

## Read a recommendation

`GET /v1/workouts/for-you` requires a signed-in Pro athlete or admin. Guests receive 401. Free athletes and developers without Pro access receive 403. There is no weekly free mix. Responses use `Cache-Control: private, no-store`.

The first successful open each playlist day saves a private mix. Concurrent opens return the same winning snapshot. The next mix excludes every song in the previous mix, even after a break. `mixes` contains up to seven opened days, newest first, including today when ready. Replay using the stable mix ID and ordered songs, not the public playlist endpoint. Generation and replay allow unknown ratings, including older records without `explicit`. Unknown does not mean confirmed clean. Either `explicit: true` or `nsfw: true` blocks a song, even if the other flag disagrees. New mixes require confirmed availability. Missing availability alone does not hide a saved mix. Removed, unavailable or explicit songs hide a saved mix without deleting it. Artwork is optional: the workout uses only the first song's matching version.

A `ready` response contains `basis` (`taste` or `popular-fallback`), `workout` (today's mix) and `mixes` (the replay list). Each mix includes `id`, `date`, `basis`, `title`, `songs`, `totalSeconds` and `algorithmVersion`. The ordered songs include provider, map ID, title, artist, seconds, notes per second (NPS), and source difficulty.

A valid workout contains three or four songs totaling 15–25 minutes. When no valid mix is available today, `state` is `insufficient_catalog` and `workout` is null. Keep earlier entries in `mixes` available for replay without substituting one for today.

The client previews the ordered songs and starts playback only after explicit Play. Normal chart freshness, package access, mode and difficulty checks still apply. The source NPS used for ordering is not an athlete's adaptive difficulty setting.

## Snapshot ranking (for-you-v2)

When a snapshot reader is configured, each API instance checks at most hourly for today's catalog snapshot, then yesterday's (UTC). If neither is available, the existing v1 path below runs. Saved mixes retain their original version. A snapshot is not permission to play a song.

The ranker scores the catalog against 30 days of completed plays (weight 2), direct picks (1) and songs in owned playlists (1). Playlist records date the last list update, not each song addition. Shared lists and uploads are not signals. Scores combine matching artists, similar artists, genres, styles and tags with fit to completed song lengths and NPS, smoothed popularity and a penalty for the last seven days. New athletes get popular songs across genres. The private mix stores the strongest reason per song and marks the winning discovery slot. The response omits both.

The service checks nine distinct-artist candidates plus up to three more discoveries in parallel. It rejects takedowns, unavailable or explicit songs, version changes and missing generated charts. If necessary it checks another twelve, then retries with all passing songs. The two waves share a 16-second probe budget. A failure to compose returns `insufficient_catalog`, not another round of provider calls.

The workout keeps the duration, opener and finish rules below. Adjacent NPS changes are at most 1.6 in either direction. No artist, including a collaborator, appears twice. The best viable discovery is an unplayed artist similar to a favorite artist or matching a favorite genre.

## Ranking and workout curve without a snapshot (for-you-v1)

Candidates come only from public BeatSaver maps already present in the generated-chart catalog. Private uploads, friend shares and YouTube relay songs never enter that public pool. Current removals are checked on each request. Provider metadata is refreshed after 24 hours; missing duration or source NPS makes a candidate ineligible. Metadata failures exclude the affected candidate. Playback still performs its usual current-source checks.

The bounded pool alternates recent completed-play, actual AeroBeat popularity and library identities, then fills remaining slots by canonical identity. A large library cannot crowd out every new play or popular alternative. Only the past 30 days of plays are read. At most 24 metadata candidates are considered per request. The composer ranks artist/tag affinity from library signals and completed plays in the past 30 days, prefers songs not completed in the past seven days, then uses actual AeroBeat 30-day unique athletes and genuine cumulative BeatSaver counts. Missing provider counts contribute no invented votes or ratings. A reported zero remains zero. No staff pins or commercial artist boosts are used.

For a new mix, prefer a valid sequence with one discovery spot: an artist absent from the resolved library and completed-play signals whose song matches a highest-weighted tag. Each completed play counts twice and each distinct library song once. Tied favorite tags qualify. Additional discoveries earn no extra priority. Without a viable match, normal ranking applies. Saved mixes never get reshuffled.

Within that pool, the best valid three- or four-song sequence wins. Every song is at most 6 NPS. The opener is lowest or second-lowest. No upward step exceeds 1.6 NPS. The final song is strictly below the peak. Use the latest Standard Expert chart for NPS. If Expert is absent, use Hard. Only if both are absent, use measured Standard ExpertPlus. BPM is not a substitute. All-equal NPS cannot satisfy the strict cool-down rule.

## Save and access

The automatic daily snapshot is not an owned playlist and consumes no playlist, pick or generation quota. An explicit Save creates a separate private playlist that later recommendations cannot rewrite. The API/My Music service admits known public BeatSaver references for private saves and enforces five owned saved playlists for free athletes; Pro playlist count is unlimited (`maxPlaylists:null`). This does not remove upload-byte limits, privacy rules, removal checks, or the separate Pro mode/fixed-difficulty rules.

Known eligible public BeatSaver chart packages are also available to guest and free athletes at `GET /v1/maps/beatsaver/:mapId/package`, without a pick. The API and private Save share the same catalog-and-cached-metadata eligibility callback. Package reads still check current source freshness and removals; they do not fetch server-held audio or create library picks. Unknown/unavailable/NSFW public metadata does not qualify. Upload, YouTube, audio and ordinary first-pick/cold-generation gates are unchanged.

The existing daily/calendar and legacy archive recommendation endpoints remain unchanged. This new service is not company playlist curation, automatic public publication, or a legal eligibility guarantee.

## Offline evaluation

Use `recsPersonas(snapshot, nowMs)` from `test/fixtures/recs-personas.js` after catalog fill. Pass each history to `rankSongs({ snapshot, nowMs, ...persona })`. Report `persona.gap` instead of treating missing seeds as cold starts. Compare new songs, difficulty, style, variety, coverage and insufficient workouts. Mode labels describe style or speed proxies, not mode controls. Only the API Lead checks the approved admin account’s existing daily picks read-only. Do not trigger first-open writes.

### Deferred historical comparison

Do not run an AWS replay or seven-day holdout in this phase. If separately approved later, `replayRecommendations` in `src/domain/recs-replay.js` must keep real histories inside AWS. Pass catalog rows and a song-info Map available at the training cutoff, activity events, dated picks and playlist saves, and the exclusive window end in milliseconds (`endMs`). Do not use provider counts from after the cutoff. Missing historical inputs must be reported, not silently treated as a valid shipping comparison.

Days 1–23 train the profile and popularity counts. Days 24–30 measure completed BeatSaver plays, with first-time songs counted separately. The comparison uses the top 25 against smoothed popularity and v1's existing pool of at most 24. Workout feasibility is estimated on the supplied catalog without external provider calls. Only return aggregates. A pass needs 200 completions across 30 athletes, a positive lower bound on the paired 90% interval for new-song lift over popularity, and no increase in insufficient workouts versus v1. Smaller samples require a separate qualitative decision.

## Validation

`npm test` discovers the composer and real local HTTP regressions in `test/for-you-workout.test.js` and `test/for-you-api.test.js`. `npm run check` also checks seams and the shared error taxonomy. Local synthetic HTTP evidence is not deployed acceptance. The bsgen API owner controls deployment; the Coordinator may delegate the bounded installed HTTP check. The December 3 Guest and Free checks covered the previous recommendation service, not this daily Pro contract. Installed validation must check access by tier and stable replay after first open. A signed first open can write a mix, so it requires an approved test account and write scope. Integration owns Home and playback checks.
