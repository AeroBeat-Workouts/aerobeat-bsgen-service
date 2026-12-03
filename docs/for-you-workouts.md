# For You workouts

For You offers a ready-to-play personal mix. It selects and orders existing songs; it does not remix audio. The service never stores BeatSaver audio for this feature.

## Read a recommendation

`GET /v1/workouts/for-you` is free. A bearer token adds the athlete's completed plays and library preferences. Guests get a public popularity fallback. Existing account restrictions still apply. Responses are private and not cacheable by shared proxies.

A ready response has this shape:

```json
{
  "state": "ready",
  "basis": "taste",
  "workout": {
    "title": "For You",
    "songs": [
      {"provider": "beatsaver", "mapId": "4b4", "title": "Song", "artist": "Artist", "seconds": 300, "nps": 4.057, "npsDifficulty": "Expert"}
    ],
    "totalSeconds": 1200,
    "algorithmVersion": "for-you-v1"
  }
}
```

The shortened song array above illustrates the fields, not a valid one-song workout. Actual workouts contain three or four songs totaling 15–25 minutes. When the bounded candidate pool cannot supply a valid workout, the response is `{"state":"insufficient_catalog","basis":"popular-fallback","workout":null}` (or `basis:"taste"` when there are usable personal signals). Show an unavailable state, not an invented mix or old curated daily.

The client previews the ordered songs and starts playback only after explicit Play. Normal chart freshness, package access, mode and difficulty checks still apply. The source NPS used for ordering is not an athlete's adaptive difficulty setting.

## Ranking and workout curve

Candidates come only from public BeatSaver maps already present in the generated-chart catalog. Private uploads, friend shares and YouTube relay songs never enter that public pool. Current removals are checked on each request. Provider metadata is refreshed after 24 hours; missing duration or source NPS makes a candidate ineligible. Metadata failures exclude the affected candidate. Playback still performs its usual current-source checks.

The bounded pool prioritizes library and completed-play identities, then actual AeroBeat song popularity, with canonical identity as the neutral fill. At most 24 metadata candidates are considered per request. The composer ranks artist/tag affinity from library signals and completed plays in the past 30 days, prefers songs not completed in the past seven days, then uses actual AeroBeat 30-day unique athletes and genuine cumulative BeatSaver counts. Missing provider counts contribute no invented votes or ratings. A reported zero remains zero. No staff pins or commercial artist boosts are used.

Within that pool, the best valid three- or four-song sequence wins. Every song is at most 6 NPS. The opener is lowest or second-lowest. No upward step exceeds 1.6 NPS. The final song is strictly below the peak. NPS comes from the latest Standard Expert chart, or Hard only if Expert is absent; BPM is not a substitute. All-equal NPS cannot satisfy the strict cool-down rule.

## Save and access

Save must keep a private snapshot of song identities and their order. A later recommendation must not rewrite it. Generation itself makes no playlist, library-pick or generation-quota writes. The owning API/My Music patch supplies public-song save admission and the approved five-playlist free limit; Pro playlist count is unlimited. This does not remove upload-byte limits, privacy rules, removal checks, or the separate Pro mode/fixed-difficulty rules.

The existing daily/calendar and legacy archive recommendation endpoints remain unchanged. This new service is not company playlist curation, automatic public publication, or a legal eligibility guarantee.

## Validation

`npm test` discovers the composer and real local HTTP regressions in `test/for-you-workout.test.js` and `test/for-you-api.test.js`. `npm run check` also checks seams and the shared error taxonomy. Local synthetic HTTP evidence is not deployed acceptance. Deployment and its actual generated → Save → library read-back check belong to the bsgen API owner. Home screenshot and playback proof belong to Integration after its approved design is wired.
