# Home My Goal — assembly 59i55

**Backend and SDK complete, December 16, 2026.** Backend2 handed the contract to Release (467) at 9:18 PM ET. Release owns the next check: map the optional fields and verify Home in Latest. No signed-in production or UI result is claimed here.

## Decision

Home lacked weekly stats because neither `/v1/me` nor the SDK exposed them. SDK refresh now sends the browser’s IANA time zone as `tz`. The API counts distinct local dates from existing completed workouts for this Monday through Sunday. `athlete.progress.days` contains seven booleans, Monday first. `completedDays` counts true entries. Empty history means zero. Missing or invalid time zone or a failed history read omits progress without losing identity.

No server-side weekly goal was found. Release can use the device’s Weekly Goal if available. Skill rating is not a level or points formula. Per Coordinator direction, `goalDays`, `level` and `points` are null; hide unknown values. No data writes, migrations, or personal account queries or logging.

## Delivery and evidence

1. Checkpoint `f7c3e8d`; service `bffa5df` updated the handler, achievements, HTTP tests and README. Focused suite passed 6/6. Web API checkpoint `dd6ac4f`, SDK `51c0322` and nullable contract correction `9d803d1` updated the SDK, validation and README. `npm test` passed.
2. Synthetic SDK refresh over local HTTP against the packaged handler passed New York daylight-saving week boundaries, distinct days, null fields and failure recovery. Fresh reviewer `5a76e2f0-8636-4a0d-a371-c904b02f95be` inspected both sources and ZIPs, reran the flow and SDK tests, and found no required change. Only `index.mjs` changed (+1,336 bytes). Keep the existing history read unless measured latency warrants an index.
3. Installed the scoped patch on `aerobeat-api` at 9:17 PM ET against revision `fc88bdab-3cd8-45e0-9dc4-5a67bc22a786`. Settled revision `bb8f098e-485e-43d7-907d-70e067830f30` was Active/Successful with unchanged configuration. ZIP SHA-256 changed from `yF8O4y5ntc5u7Qy6PSBp+t/LCUpLkinRiznKnUqkjAs=` to `EhUnlKgSvgg2+RSyDx8+TQDuZtR7sbrPTleHDU83KdE=`. Before and after, all four public playlist/workout checks returned 200 with expected bodies, guest stats 403 and anonymous `/v1/me?tz=America%2FNew_York` 401.

Tracker: `session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb`, rows `home-progress-sdk` and `home-progress-install`. Nonvisual checks; screenshots not applicable. Parent goal round cap: Maximum safe integer.
