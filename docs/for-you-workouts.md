# For You workouts

For You offers a ready-to-play personal mix. It selects and orders existing songs; it does not remix audio. The service never stores BeatSaver audio for this feature.

## Read a recommendation

`GET /v1/workouts/for-you` requires a signed-in Pro athlete or admin. Guests receive 401. Free athletes and developers without Pro access receive 403. There is no weekly free mix. Responses use `Cache-Control: private, no-store`.

The first successful open each playlist day saves a private mix. Concurrent opens return the same winning snapshot. The next mix excludes every song in the previous mix, even after a break. `mixes` contains up to seven opened days, newest first, including today when ready. Replay using the stable mix ID and ordered songs, not the public playlist endpoint. A mix with a removed or known unavailable or explicit song is withheld. Artwork is optional: the workout uses only the first song's matching version.

A `ready` response contains `basis` (`taste` or `popular-fallback`), `workout` (today's mix) and `mixes` (the replay list). Each mix includes `id`, `date`, `basis`, `title`, `songs`, `totalSeconds` and `algorithmVersion`. The ordered songs include provider, map ID, title, artist, seconds, notes per second (NPS), and source difficulty.

A valid workout contains three or four songs totaling 15–25 minutes. When no valid mix is available today, `state` is `insufficient_catalog` and `workout` is null. Keep earlier entries in `mixes` available for replay without substituting one for today.

The client previews the ordered songs and starts playback only after explicit Play. Normal chart freshness, package access, mode and difficulty checks still apply. The source NPS used for ordering is not an athlete's adaptive difficulty setting.

## Ranking and workout curve

Candidates come only from public BeatSaver maps already present in the generated-chart catalog. Private uploads, friend shares and YouTube relay songs never enter that public pool. Current removals are checked on each request. Provider metadata is refreshed after 24 hours; missing duration or source NPS makes a candidate ineligible. Metadata failures exclude the affected candidate. Playback still performs its usual current-source checks.

The bounded pool alternates recent completed-play, actual AeroBeat popularity and library identities, then fills remaining slots by canonical identity. A large library cannot crowd out every new play or popular alternative. Only the past 30 days of plays are read. At most 24 metadata candidates are considered per request. The composer ranks artist/tag affinity from library signals and completed plays in the past 30 days, prefers songs not completed in the past seven days, then uses actual AeroBeat 30-day unique athletes and genuine cumulative BeatSaver counts. Missing provider counts contribute no invented votes or ratings. A reported zero remains zero. No staff pins or commercial artist boosts are used.

For a new mix, prefer a valid sequence with one discovery spot: an artist absent from the resolved library and completed-play signals whose song matches a highest-weighted tag. Each completed play counts twice and each distinct library song once. Tied favorite tags qualify. Additional discoveries earn no extra priority. Without a viable match, normal ranking applies. Saved mixes never get reshuffled.

Within that pool, the best valid three- or four-song sequence wins. Every song is at most 6 NPS. The opener is lowest or second-lowest. No upward step exceeds 1.6 NPS. The final song is strictly below the peak. NPS comes from the latest Standard Expert chart, or Hard only if Expert is absent; BPM is not a substitute. All-equal NPS cannot satisfy the strict cool-down rule.

## Save and access

The automatic daily snapshot is not an owned playlist and consumes no playlist, pick or generation quota. An explicit Save creates a separate private playlist that later recommendations cannot rewrite. The API/My Music service admits known public BeatSaver references for private saves and enforces five owned saved playlists for free athletes; Pro playlist count is unlimited (`maxPlaylists:null`). This does not remove upload-byte limits, privacy rules, removal checks, or the separate Pro mode/fixed-difficulty rules.

Known eligible public BeatSaver chart packages are also available to guest and free athletes at `GET /v1/maps/beatsaver/:mapId/package`, without a pick. The API and private Save share the same catalog-and-cached-metadata eligibility callback. Package reads still check current source freshness and removals; they do not fetch server-held audio or create library picks. Unknown/unavailable/NSFW public metadata does not qualify. Upload, YouTube, audio and ordinary first-pick/cold-generation gates are unchanged.

The existing daily/calendar and legacy archive recommendation endpoints remain unchanged. This new service is not company playlist curation, automatic public publication, or a legal eligibility guarantee.

## Validation

`npm test` discovers the composer and real local HTTP regressions in `test/for-you-workout.test.js` and `test/for-you-api.test.js`. `npm run check` also checks seams and the shared error taxonomy. Local synthetic HTTP evidence is not deployed acceptance. The bsgen API owner controls deployment; the Coordinator may delegate the bounded installed HTTP check. The December 3 Guest and Free checks covered the previous recommendation service, not this daily Pro contract. Installed validation must check access by tier and stable replay after first open. A signed first open can write a mix, so it requires an approved test account and write scope. Integration owns Home and playback checks.
