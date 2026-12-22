# Radio stations — plan and architecture

**Date:** 2026-12-21
**Status:** DRAFT for Derrick's review. Design only. Nothing is built, deployed or written to AWS.
**Last Updated:** 2026-12-21 11:55 PM ET (revised after two independent reviews, section 17)
**Bead:** `aerobeat-web-assembly-4cfzk.6` (child of the For You / recommendation epic `4cfzk`)
**Current decision:** waiting for Derrick to approve Phase R1 and answer the decisions in section 15.
**Next acceptance check (after approval):** the R1 "Done when" in section 11. Two browsers and an emulated Quest on Latest tune in to one station at different times. Each logs its audio position against the station position; the gap stays under 250 ms (p95), not counting the device's own speaker delay. Then one real Quest repeats it. The late joiner sees translucent notes and a 3-2-1 countdown, then plays live, and its partial song counts toward minutes.
**Owners if approved:** API Lead a647 owns the schedule build, station routes and activity rules. A new client Lead owns the station player, clock sync, live join and menu entry points. The gameplay owner reviews the live-entry change. The playlist curator Lead owns station configs. Session IDs are at the end of this file.
**Dependencies:**
- **R1 needs a nightly job with more than 29 seconds.** Building schedules reads about 9,700 song-detail rows. Today's nightly job runs inside the API Lambda, which has a 29-second limit shared with backfill, referrals and DMCA. The recommendation plan's separate `aerobeat-recs` Lambda (5-minute timeout, Bead `4cfzk.4`) fixes this, and R1 builds its schedules there. If Radio starts first, R1 creates that small Lambda and `4cfzk.4` reuses it. Song picking uses existing song details until the recs snapshot lands, then switches with no client change.
- **R3** depends on the lobby plan's signup, Settings and safety tasks (`zuxi1`, `6vtby`, `7wdmz`) and its own approval.

Derrick, December 21 (via bb75):
- 10:55 PM ET: "I also love the radio idea, that's absolutely killer. Since all of our charts and variants are prebaked, we can easily build a radio player that allows you to workout to stations that fits predecided themes. I think it would be the same songs served to everyone working out to the station. Thoughts?"
- 11:08 PM ET: "For radio and for multiplayer, I'm okay with the athlete joining mid song and not having to wait, they would see the notes and obstacles and bombs as translucent until the 3.. 2.. 1.. countdown completes and jump into the song along with other athletes. The radio would also be multiplayer lobbies since it's a shared experience. That would be a phase of the radio stations plan we can enable after the radio stations exist"
- 11:13 PM ET: "Have a new lead start on the radio plan and architecture so I can review it"

---

## Plain-word glossary

- **Station:** a themed, always-on workout channel, such as "Electronic Energy" or "Chill Flow". (The recommendation plan's Phase 3 "more like this" from one song is a different feature; call that **Song mix** to avoid confusion.)
- **Station day:** one schedule per station, exactly 86,400 seconds long. It starts at the existing Playlist of the Day rollover (`daily.releaseHourUtc`, default 05:00 UTC). That's midnight ET in winter and 1 AM ET in summer. Sync runs on UTC, so daylight saving doesn't affect it.
- **Slot:** one song in the schedule, with a fixed start time and end time.
- **Station clock:** "what song and what second is playing now", worked out from the schedule and the server's time.
- **Tune in:** open a station and join whatever is playing.
- **Ghost preview:** notes, obstacles and bombs drawn translucent and not hittable, while the countdown runs.
- **Go:** the moment the countdown ends and the athlete starts playing live.
- **Variant:** one of the 18 prebaked chart versions of a song: 3 modes (Flow, Boxing, Mixed) × 3 lane settings (off, 90, 360) × knees on or off. Difficulty is chosen separately; every package carries all difficulties.
- **POTD:** Playlist of the Day.
- **Latest:** the review build of the game where Derrick approves work.

---

## 1. Summary

- **What it does.** Each station plays one fixed song schedule per day. Everyone on that station hears the same song at the same moment, like real radio. Tuning in drops you into the song that's playing. You see its notes, obstacles and bombs translucent while a 3-2-1 countdown runs, then play live from there. Each athlete plays their own mode, modifiers and difficulty on the same song.
- **My answer to Derrick's question:** yes, the same songs for everyone is right. It makes stations feel like a shared live class, and it's the cheapest design. Every player works out "what's playing now" from the schedule and the clock. Solo radio (R1) needs no real-time server at all.
- **Audio.** The browser gets the song straight from BeatSaver; AeroBeat never hosts it. To be precise, it isn't streamed: the game downloads the whole song file (a few MB) before playing, as it does today, because BeatSaver's song files don't support partial downloads. The game can already start a song at any second. The next song downloads while the current one plays.
- **Phases.** R1 solo stations; R2 polish ("listening now" count, up next, station board); R3 multiplayer lobbies per station; R4 later options.
- **Cost.** R1 and R2 together cost about $1 a month today and about $5–6 a month at 1,000 daily listeners. R3 live scores cost about $0.007 per athlete-hour: about $8 a month at today's likely use, or about $150 a month at 1,000 daily listeners (section 10).
- **Recommendation.** Approve R1 with 4–6 stations, free to everyone, with the existing Pro perks (own mode, modifiers, difficulty) working inside every station. Decide R3 after R1 has run for a few weeks.

---

## 2. What exists today (checked in source)

| Fact | Where |
| --- | --- |
| POTD lives in DynamoDB: one item per playlist, one per calendar day. The day rolls over at `daily.releaseHourUtc`, default 05:00 UTC. Only dates up to today count as released. | `aerobeat-vendor-aws/src/index.js:584-590,643-648`; `src/domain/playlists.js:6,94-97` |
| A playlist song is `{provider, mapId, title, artist, bpm, seconds, video}`, with no variant. The athlete picks variant and difficulty at play time. | `playlists.js:25,53` |
| Daily and archive songs are "served", so they don't use up a free account's song picks. | `isServed`, `playlists.js:166-170`; `handler.js:684` |
| The server picks the variant from each athlete's recipe and checks access per song. It refuses taken-down songs. | `GET /v1/maps/beatsaver/:id/package?musicalVariants=…`, `handler.js:612-664`; `checkPublicEligibility`, `handler.js:234` |
| Pro means tier `paid` or `admin`. Free plays Flow with lanes off and knees off; Boxing, Mixed, lanes and knees need Pro. Fixed difficulty is Pro. | `admission.js:110-118`; `handler.js:45-52,262-267,723` |
| The whole BeatSaver ZIP is downloaded and decoded before play. No streaming. | `aerobeat-web-vendor-beatsaver/src/transport.js:47-55`; `aerobeat-web-audio/src/audio-service.js:1032` |
| A next-song prefetch already exists. | `prepareNextSource`, `audio-service.js:307,324` |
| Audio plays through an `<audio>` element routed into Web Audio, to keep pitch steady at other speeds. Its start is `currentTime` → wait for `seeked` → `play()`, so the exact start moment varies. | `pitch-preserving-source.js:40-59` |
| The song clock is the audio clock: offset + (AudioContext time − start) × rate. Gameplay uses it as the only timeline. | `aerobeat-web-audio/src/playback-clock.js:38-96`; `aerobeat-web-gameplay/src/session-coordinator.js:93-94` |
| Starting mid-song already works: audio `seek()`, gameplay `seekTo(ms)` and `seekAndPlay`. Notes before the seek point are dropped, with no false misses. `seekAndPlay` needs calibration and the camera before play. | `audio-service.js:829-860`; `session-coordinator.js:843-895` |
| Every 3-2-1 countdown (first start, resume, and recovery after tracking loss) requires paused audio, or the session aborts with `countdown_audio_not_frozen`. | `session-coordinator.js:1496-1525` |
| Judging runs only for purpose `play` (or an active `visual_test`). In non-judging states such as `calibrating`, the notes already follow a moving clock. | `session-coordinator.js:788,1200-1202` |
| No translucent notes. Note alpha is fixed at 1 except the hit fade, but the renderer already maps per-object alpha to opacity. | `aerobeat-web-renderer/src/gameplay-scene-model.js:426`; `renderer-facade.js:1265-1269` |
| Activity accepts contexts `workout`, `preview`, `test`, `replay`; anything else is a 400. Unknown fields are dropped. | `src/domain/activity.js:34-74` (context check at `:45`) |
| Lifetime minutes add up `song_play.durationSec` with no context or `context:'workout'`. Weekly goal days need a complete, non-partial `playlist_play` with `context:'workout'` and a `completionId`; it also counts toward achievements. | `handler.js:32-42`; `achievements.js:37,43-59` |
| Leaderboards are per playlist only, need a full, non-partial playlist run within 80–120% of its length, and are adults-only and opt-in. | `leaderboard.js:16-36,44,57-73` |
| No server time endpoint, clock sync, WebSocket or other real-time code. No audio latency calibration. | searched all web and service repos |
| Menus: nav is Home, Search, Library, Lobby, Create, Recordings, Settings. Library tabs are Recent, Bookmarks, Daily, Popular, For You, Your Workouts. Lobby is "Coming soon". Flat shows four items plus More; VR shows all. | `aerobeat-web-ui/src/menu-kit/bars.js:198-225`; `screens/menu/library.js:4-5`; `coming-soon.js:26` |
| The lobby design (plan only, December 4 decisions) already requires mid-song join, a server-owned clock and API Gateway WebSocket. | `aerobeat-web-assembly/.plans/2026-12-03-lobby-multiplayer-architecture.md` |

Game-side citations come from the `library-game` checkout of aerobeat-web-assembly (branch `library/filters`), because `src/integration/` is not on assembly `main` yet.

---

## 3. Outside inspiration

| Lesson | Source | How Radio uses it |
| --- | --- | --- |
| An always-on shared playlist you can join "even if the song has already started" | [Just Dance World Dance Floor wiki](https://just-dance-videogame-series.fandom.com/wiki/World_Dance_Floor) (the join quote); [Ubisoft Help](https://www.ubisoft.com/en-us/help/gameplay/article/world-dance-floor-in-just-dance-2022/000099402) (the mode) | The closest existing product to Radio. Join-in-progress works in a dance game. |
| "Here Now" leaderboard: compare only with people in the class right now | [Peloton Leaderboard](https://support.onepeloton.com/s/article/16084878507540-Peloton-Leaderboard?language=en_US) | R3 live scores show only people tuned in now. |
| Encore: recorded classes re-aired on the schedule as if live, with a fresh live leaderboard | [Peloton: Encore rides](https://www.onepeloton.com/blog/count-brand-new-encore-rides) | A station is a scheduled "live class" built from prebaked charts. |
| Tightly themed channels, each with a listener count | [SomaFM channels](https://somafm.com/listen/genre.html) | Station branding, and the R2 "listening now" count. |
| A published schedule of 2-hour blocks, shown in local time | [Apple Music 1](https://music.apple.com/us/radio/ra.978194965) | R2 "up next" and a schedule view. |
| Listeners have no playback control | [Ars Technica on turntable.fm](https://arstechnica.com/information-technology/2011/08/inside-turntablefm-saving-music-radio-from-itself/) | No skip, pause or seek of the station itself. Local pause leaves live play. |
| Custom-song multiplayer checks a song hash so everyone has the identical map | [Synth Riders on Steam](https://store.steampowered.com/news/app/885000/view/2956032344132768683) | Each slot names the exact BeatSaver version hash. |
| A Jam ends when its host leaves | [Spotify Jam](https://support.spotify.com/us/article/jam/) | Stations have no host; the server schedule is the host. |
| Live video is typically about 2 s behind on Twitch, 2–6 s with low-latency HLS | [HN discussion](https://news.ycombinator.com/item?id=31646767) (secondary) | Don't stream audio. Each client plays the song locally against a synced clock. |
| Asynchronous weekly themed challenges | [Rock Band 4 Rivals](https://www.harmonixmusic.com/blog/rivals-mode-feature-details-rock-band-companion-app) | Seasonal and themed stations. |
| A seed defines a station; an engine finds the songs | [Spotify Radio](https://support.spotify.com/us/article/spotify-radio/) | Hand-picked theme, auto-picked songs (section 7). |
| A daily answer from "days since a start date"; because the whole list lived in the client, future answers leaked | [8th Light on Wordle](https://8thlight.com/insights/how-to-solve-wordle-without-spoiling-the-fun) | Build schedules on the server and serve only today's and, near rollover, tomorrow's. Use server time, not the device clock. |
| Clock offset = server time + round trip/2; keep the fastest sample | [Cristian's algorithm](https://en.wikipedia.org/wiki/Cristian%27s_algorithm), [timesync](https://github.com/enmasseio/timesync) | Client clock sync (section 5.1). |
| `outputLatency`, `baseLatency` and `getOutputTimestamp()` relate the audio clock to the speaker and to page time | [MDN outputLatency](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/outputLatency), [MDN getOutputTimestamp](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/getOutputTimestamp) | Audio-offset handling (section 5.2). |
| Bluetooth audio on Quest can add up to about 500 ms and isn't recommended | [Meta audio devices](https://prod.developers.meta.com/horizon/design/audio-intro-devices/) | Speaker delay is excluded from the sync target (section 5.2). An older WebXR game saw visuals and audio drift on Quest Browser ([Moon Rider #125](https://github.com/supermedium/moonrider/issues/125), 2020–21, reported fixed), so R1 measures sync on a real Quest rather than assuming it. |

---

## 4. Stations and the daily schedule

### 4.1 One schedule per station per day, the same for everyone

- **Built ahead, once.** Each night the `aerobeat-recs` job builds the schedule for the day **after tomorrow** for every station, and rebuilds tomorrow's only if it's missing. Building ahead leaves more than a day to notice a failure. There's no on-demand fallback: if a file is missing at rollover, the station shows "Off air today" and the build alarm fires.
- **Stored once.** One JSON file per day, `stations/<date>.json`, in the private S3 bucket beside the recs snapshot. About 60 KB per station.
- **Version pinning.** Each slot names the BeatSaver version hash. The package route takes only a map ID, so the client compares the package's version hash with the slot's. If BeatSaver published a new version mid-day and they differ, the slot shows "next up" (§4.4) rather than playing an unscheduled version.
- **Deterministic.** Songs are shuffled with a seed made from the station ID and date, so a rerun gives the same order.
- **Shape of a slot:** `{ i, startSec, endSec, provider, mapId, versionHash, title, artist, cover, source: "pool" | "potd" }`. Times count from the station day start.
- **Slot length uses the real chart length.** BeatSaver `seconds` can differ from the game's timeline (lead-in silence, decoded audio, a short scoring tail). The build only schedules songs whose packages already exist, so it uses the package's own duration. Each slot is that duration plus a 10-second gap. The gap holds a quick song result and the next song's countdown.
- **The day ends exactly at 86,400 seconds.** Songs are added until the next one wouldn't fit. The leftover time (under one song) becomes a longer final gap with an "Up next: tomorrow's first song" card. Nothing ever overlaps the next day.
- **Clients end every song at `endSec`.** If a client's audio would run past it, it fades out, so the next slot always starts on time for everyone.

### 4.2 How wall-clock sync works

"What's playing now" is arithmetic, not a server push:

1. `elapsed = serverNow − stationDayStart`, between 0 and 86,400.
2. Find the slot with `startSec ≤ elapsed < endSec + 10`. Past the last slot means the final gap.
3. `songPosition = elapsed − startSec`. Past the song's end means "in the gap".

`serverNow` comes from the client's clock offset (section 5.1), never the raw device clock. At rollover the client switches to the next day's file, which it fetched during the last song.

### 4.3 Serving

- `GET /v1/stations` lists stations: name, cover, description, intensity band, tier, and the current slot.
- `GET /v1/stations/:id/schedule` returns today's slots. In the last hour before rollover it also returns tomorrow's, so a session crosses midnight without a gap. It never serves later days, so future POTDs can't leak.
- `GET /v1/time` returns the server's time in milliseconds. Tiny, never cached.

These go in the existing API Lambda (`aerobeat-api`), like the playlist routes. Every route is a quick read. No new tables.

### 4.4 Takedowns and songs that won't load

Takedowns already can't play: the package route refuses taken-down songs. R1 keeps that simple:

- If the athlete's package request for a slot is refused or fails (takedown, BeatSaver outage, bad ZIP), the client shows "This song isn't available — next up in 2:31", runs the countdown and joins the next slot. That's a song of silence after a rare event, and everyone stays aligned.
- Because each client requests the package for every slot, a mid-day takedown reaches cached schedules too. No replacement songs or schedule rereads are needed.
- The client reports the failure through the existing activity path. The nightly build drops songs with repeated failures from future schedules.

---

## 5. Joining mid-song

### 5.1 Clock sync on the client

1. On tune-in, call `GET /v1/time` five times. For each sample, offset = server time + round trip/2 − local time ([Cristian's algorithm](https://en.wikipedia.org/wiki/Cristian%27s_algorithm)).
2. Keep the sample with the shortest round trip. Its error is at most half that round trip, normally well under 100 ms.
3. Anchor the offset to `performance.now()`, the browser's monotonic clock, so a changed device clock can't move the station.
4. Resample once per song, in the gap (one request), to catch drift and sleeping tabs.

### 5.2 Audio offset

Within one client, notes already follow the audio clock, so hit timing is unchanged by radio. Audio offset only matters for "everyone hears the same moment":

1. **Map clocks.** Use `getOutputTimestamp()` to map the audio clock to `performance.now()`, and therefore to station time.
2. **Start, then measure.** The `<audio>` path can't start at an exact moment (seek → `seeked` → `play()`). So the client starts the audio near the live position and, once it's `playing`, measures the actual gap between the audio position and the station position.
3. **Correct once, inside the ghost preview.** If the gap is over 50 ms, re-seek once while notes are still translucent. Judging hasn't started, so the athlete never sees a jump during live play.
4. **Speaker delay.** Where the browser reports `outputLatency` and `baseLatency`, the client adds them, so sound reaches the ear on time. Otherwise it uses 0. The R1 sync log records audio position minus station position *before* this speaker adjustment, so the 250 ms target measures sync, not speakers. Quest Bluetooth delay (up to ~500 ms) may be under-reported; that only shifts *when* this athlete hears the song compared to others, never their hit timing.
5. **No mid-song correction during live play.** Drift over 150 ms is corrected at the next song start, in the gap.
6. **No new calibration setting in R1.** Add a manual offset only if R3 measurements show it's needed.

### 5.3 The join, step by step

1. **Tune in.** Read the station's current slot. The schedule is usually cached.
2. **Calibrate and load at the same time.** Fetch the athlete's own variant package and the BeatSaver ZIP (section 6). For webcam play, the normal calibration runs meanwhile, with the song already playing behind it. While each song plays, the next slot's package and audio are prefetched (`prepareNextSource`), so only the first join ever waits.
3. **Ghost preview.** As soon as audio is ready, it plays at the live position. Notes, obstacles and bombs are drawn **translucent and not hittable**. This reuses the existing non-judging state, where notes already follow the moving clock (`session-coordinator.js:788`). The clock correction in 5.2 happens here.
4. **Countdown.** Once calibration is done, `goPosition` = now + 3 seconds, rounded up to the next beat. A big **3… 2… 1…** overlay counts down in station time.
5. **Go.** A new `goLive(goPosition)` call turns judging on without moving the timeline. Notes due within 0.5 seconds after go stay translucent and are never scored, so nothing flies at the athlete with no time to react. An obstacle already overlapping the athlete at go doesn't collide.
6. **Play live** to the end of the slot. The run is marked partial, with the join time.
7. **Next song.** The gap shows a quick result and then the existing 3-2-1 with audio paused, exactly as today, because the next song starts at a known time.

**Late in a song.** If fewer than 20 seconds remain after loading and calibration, the athlete stays in ghost preview with "Joining next song" and starts the next song from its beginning.

**All three live re-entries use the same path.** First join, resume after a manual pause, and recovery after tracking loss all go back through ghost preview → countdown → `goLive`. Today all three use the frozen-audio countdown, which can't work while the station keeps playing. The frozen-audio countdown stays unchanged for normal playlists.

**Pause.** The station never pauses. Local pause stops the athlete's play; the audio keeps going quietly. Pause works with no network.

**What's new in the client:**

- **`goLive`** and the live re-entry path in the gameplay session coordinator. It must not reuse `seekTo` at go: `seekTo` clears the run's state and turns a countdown into a manual pause (`explicit_seek`). The gameplay owner reviews it.
- A **ghost preview render state** for notes, obstacles and bombs. The renderer already supports per-object opacity. Notes keep their left and right hand colors so they stay readable. This is visible, so it goes to Latest for Derrick's review in flat and VR.
- **Clock sync**, the one-time correction and the countdown overlay.

---

## 6. Own difficulty and modifiers, scoring and partial songs

### 6.1 Same song, own variant

- The schedule names only songs and timing. Each client requests its own variant through today's package route, with the athlete's own mode, lane setting, knees and difficulty. Server access rules apply unchanged: Free gets Flow, lanes off, knees off, Auto difficulty; Pro gets everything (`handler.js:45-52,262-267`).
- All variants of a song share its audio and timeline, so everyone stays in sync at any difficulty.
- The nightly build only schedules songs whose 18 variants are all generated for the current version.
- Station songs count as **served**, like POTD songs, so they don't use up a free account's song picks. `isServed` must accept the station's slots for today, and the picks and package routes' `via` lists gain `"radio"` (`handler.js:289`).
- **One exception: song speed.** A speed modifier changes how fast the music plays, which would take that athlete off the shared clock. R1 plays station songs at normal speed. Note speed and every visual setting still apply. This is a Derrick decision (section 15).

### 6.2 Scoring a partial song

- Each slot is its own run under today's per-song scoring. Only the live part counts: notes before go aren't scored and aren't misses.
- The client posts one `song_play` per slot with `context: "radio"`, `partial: true|false`, `joinedAtSec`, `stationId` and `slot`. `durationSec` is the **live** time only. The activity validator must accept the new context and keep the new fields; today it rejects unknown contexts and drops unknown fields (`activity.js:45`).
- **Accuracy is the fair comparison.** Raw points depend on how much of the song you played and on your variant. Results and any later board show accuracy and live minutes, not raw points across athletes.
- Adaptive difficulty ratings count only the sections actually played, under today's rules.

### 6.3 Workouts and goals

- **Minutes:** `context: "radio"` is added to lifetime minutes. Community minutes already count every `song_play`. Partial songs count for the minutes actually played.
- **Weekly goal days:** today a goal day needs a complete playlist. Radio has no end, so the client posts **one radio completion** (`kind: playlist_play`, `context: "radio"`, `completed: true`, `partial: false`, its own `completionId`) when the session crosses **15 live minutes**. The server stores it with the existing write-once completion row, with the same client-reported trust as playlist completions today, so no new time-zone logic is needed. Server change needed: the goal-day check (`achievements.js:37`) counts only `context: "workout"` today and must also accept `"radio"`. 15 minutes matches the shortest For You workout.
- **Side effect to know about:** that completion also counts toward the existing First Steps and Aero achievements, like any workout. The threshold and this side effect are a Derrick decision (section 15).
- **Leaving:** a "Session summary" shows songs played, live minutes, average accuracy and calories.

### 6.4 Leaderboards

- Partial songs and radio completions **never** enter today's playlist leaderboards. Those need a full playlist and stay unchanged.
- **R1:** no radio leaderboard.
- **R2 (proposal):** a weekly "Station regulars" board per station, ranked by live minutes. It's fair across modes and difficulties, rewards showing up, and reuses today's leaderboard opt-in and adult-only rules.
- **R3:** live per-song accuracy in station lobbies (section 9).

---

## 7. Themes and curation

### 7.1 Hand-picked themes, auto-picked songs

A human (Derrick or the playlist curator Lead) defines each station once, in a small JSON file in this repo, reviewed like code:

```json
{ "id": "electronic-energy", "name": "Electronic Energy", "cover": "…",
  "band": { "npsMin": 4, "npsMax": 6 }, "include": ["electronic", "dance"],
  "exclude": ["anime"], "seedArtists": ["…"], "pin": [], "block": [],
  "tier": "free", "potd": true }
```

The nightly build fills it automatically:

1. **Eligible songs:** public on BeatSaver, current version with all 18 variants generated, not taken down, not NSFW, NPS known and inside the band, length known.
2. **Score:** tag and genre match, plus artists similar to the seeds, plus smoothed popularity. Until the recommendation snapshot lands (`4cfzk.4`), this uses existing song details (tags and BeatSaver plays). After that it uses the snapshot's genres, similar artists and popularity. The curator can force songs in (`pin`) or out (`block`).
3. **Pool:** the top songs up to about 4 hours of music, cycled through the day.
4. **Order rules:** no artist twice within 5 songs, and no song twice within a quarter of the pool's length (about an hour for a 4-hour pool), so the rule always works even for small pools. Harder and easier songs alternate inside the band so an hour stays sustainable.
5. **Thin stations:** the build warns the curator when a station has under 3 hours of eligible songs, and doesn't publish one with under 90 minutes.

### 7.2 POTD mixed in

Each station with `potd: true` plays POTD songs that fit its band, about one per hour. The schedule is built two days ahead, so it uses the POTDs **already released**, the last 3 days. It never reaches ahead into unreleased POTDs, which would leak them. POTD songs have passed the POTD publication gate, which still applies to the daily itself.

**A "Daily Rewind" station** plays the songs of the last 20 POTDs (about 80 songs, about 5 hours) on rotation. Every song has passed the publication gate, so it's the safest first station and needs no tag scoring.

### 7.3 Refresh cadence

- **Daily:** a new schedule and shuffle. About a third of each pool is swapped for new songs; two thirds stay, so regulars learn the station like real radio rotation.
- **Monthly:** the curator reviews station configs and reported problems.
- **Seasonal:** time-limited stations (for example Winter Holidays), switched on and off by config dates.

### 7.4 Starter list (names are Derrick's call)

Daily Rewind (POTD archive), Pop Hits, Electronic Energy, Rock & Metal, Anime & Games, Chill Flow. R1 ships 4–6 of these, depending on which have at least 3 hours of eligible songs.

### 7.5 Free versus Pro

No song is Pro-only, so every option keeps the songs free. The options differ in which stations Free athletes can tune in to.

| Option | What Free gets | What Pro gets | Tradeoff |
| --- | --- | --- | --- |
| **A (recommended)** | Every station, on the free variant (Flow, lanes off, knees off, Auto) | Every station with own mode, lanes, knees and fixed difficulty. Later: My Station (R4) | Widest funnel. Pro perks already exist and show up inside every station. A free listener costs AeroBeat about $0: BeatSaver serves the audio and the schedule is shared. |
| B | 2–3 featured stations | All stations | A clearer upsell, but a smaller demo. |
| C | Upsell only (like For You) | All of Radio | Consistent with For You, but For You is personal and costs a mix per athlete; Radio is shared and costs almost nothing per listener. |

**Recommendation: A.** Station configs keep a `tier` field so a Pro-only station can be added later without new code.

---

## 8. Where it lives in the stack

| Part | Where | New? |
| --- | --- | --- |
| Station configs | `aerobeat-bsgen-service/config/stations/*.json` | new files |
| Schedule build | `aerobeat-recs` nightly Lambda (shared with `4cfzk.4`), writes `stations/<date>.json` to the private S3 bucket | new step |
| `/v1/stations`, `/v1/stations/:id/schedule`, `/v1/time` | `aerobeat-api` Lambda, domain logic in this repo | new routes |
| `isServed` and picks `via: "radio"`; `context: "radio"` and its fields; radio minutes; radio completions | `src/domain/playlists.js`, `activity.js`, `achievements.js`, `handler.js` | small changes |
| Station player, clock sync, countdown overlay, session summary | `aerobeat-web-assembly` integration and `aerobeat-web-api` client | new |
| `goLive` and live re-entry (first join, resume, tracking recovery) | `aerobeat-web-gameplay` session coordinator | change |
| Ghost preview render state | `aerobeat-web-renderer` | new state |
| Station list and player screens | `aerobeat-web-ui` shared menu kit | new screens |

R1 and R2 add no DynamoDB tables or indexes, and no Lambda beyond `aerobeat-recs`.

---

## 9. Phase R3: multiplayer lobbies per station

R3 builds on the lobby design (`aerobeat-web-assembly/.plans/2026-12-03-lobby-multiplayer-architecture.md`) and Derrick's December 4 decisions. **Station lobbies differ from those decisions in four ways, which Derrick must decide (section 15, decision 6):**

1. **One launch bundle.** December 4 said the next multiplayer launch ships synced play, mid-song join, live figures and voice together. Station lobbies would ship without voice, with live figures as an R4 option.
2. **Pro hosts.** December 4 said "Pro hosts; Free joins". A station has no host: the server schedule runs it, so no Pro sponsor is needed, and leaving never ends it.
3. **Strangers.** The lobby plan has no public discovery. Station lobbies mix people who aren't friends.
4. **The Lobby nav item.** The lobby plan keeps it "Coming soon" until friend rooms launch. R3 would open it for station lobbies first.

My recommendation: allow station lobbies as described, as a **separate, smaller launch** before friend rooms. Friend rooms keep the full December 4 bundle and rules. Station lobbies stay low-risk by having no voice and no text, and by showing strangers only as a count.

### 9.1 What the athlete sees

- **Presence:** "Tuned in" shows friends by name first (following each friend's existing presence setting), then a **count** of everyone else. A stranger's handle appears only for adults who have turned on today's leaderboard sharing, which is adults-only and opt-in. Teens appear only as part of the count, and only if they've turned on live presence under the lobby plan's age defaults. Under-13s are excluded, as today.
- **Live scores:** a small board of the people in your room (you, your friends, and the top 5 of the opt-in adults), by accuracy on the current song, updated every 2 seconds. Late joiners are labeled "joined late". People who haven't opted in never appear on another athlete's board.
- **Between songs:** each shown person's song accuracy and live minutes, next to yours.
- **Shared timing:** the same station clock as R1, with tighter sync (target 100 ms between clients' audio positions, speaker delay excluded) by sampling time over the open connection.
- **Rooms:** a station splits into rooms of up to 50. A new arrival joins a friend's room if it has space.
- **Safety, day one:** mute, block and report, as the lobby plan requires. Blocked people are never put in the same room. No text chat and no voice in station lobbies.

### 9.2 Transport choice

| Option | Fit | Cost notes |
| --- | --- | --- |
| **API Gateway WebSocket + Lambda + DynamoDB (recommended)** | Same stack and tools as today, and the lobby plan already chose it. Each message is its own short Lambda call, so the 29-second limit doesn't apply. | $1.00 per million messages, $0.25 per million connection-minutes, 32 KB units ([pricing](https://aws.amazon.com/api-gateway/pricing/)) |
| AppSync Events | Managed pub/sub, cheaper connection-minutes | $1.00 per million operations, and every delivery to every subscriber counts ([pricing](https://aws.amazon.com/appsync/pricing/)). Combining scores still needs our own server code. |
| IoT Core MQTT | Managed pub/sub | Similar per-delivery billing ([pricing](https://aws.amazon.com/iot-core/pricing/)), with device-style auth that doesn't match our accounts |

**How scores flow (the cost-critical part).** If every athlete's update went to everyone in the room, messages would grow with room size squared: fifty people sending every 2 seconds cost about $0.09 per athlete-hour. Instead:

1. Each client sends its score every 2 seconds. A Lambda saves it in a per-connection DynamoDB item.
2. If the room's last broadcast is more than 2 seconds old, that same Lambda claims the next one with a conditional write, reads the room, and sends **one** small board to each member.

That's one message in and one out per athlete every 2 seconds. No ticker process, and no growth with room size. Presence changes (join and leave) are sent as they happen.

**Connection housekeeping.** A short-lived single-use ticket from the signed-in API opens the socket, as the lobby plan specifies, because browsers can't send auth headers on WebSockets. API Gateway closes connections after 2 hours, so clients reconnect quietly in a song gap before then. Sends to closed connections (HTTP 410) delete that connection's item.

---

## 10. Cost

Prices are us-east-1 on demand: Lambda Arm $0.20 per million requests and $0.0000133 per GB-second ([pricing](https://aws.amazon.com/lambda/pricing/)); DynamoDB $0.625 per million writes and $0.125 per million reads ([pricing](https://aws.amazon.com/dynamodb/pricing/on-demand/)); API Gateway HTTP API $1.00 per million requests, WebSocket as above ([pricing](https://aws.amazon.com/api-gateway/pricing/)).

**Usage assumptions.** "Today-ish": 50 radio athletes a day × 45 minutes ≈ 1,125 athlete-hours a month. "Growth": 1,000 radio athletes a day × 45 minutes ≈ 22,500 athlete-hours a month.

| Item | Today-ish | Growth |
| --- | --- | --- |
| Nightly schedule build (seconds inside `aerobeat-recs`) | ~$0 | ~$0 |
| S3 schedule files | < $0.01 | < $0.01 |
| Station, schedule and time requests (~20 per athlete-day: 5 time samples per tune-in plus 1 per song, plus lists), API Gateway + Lambda | ≈ $0.05 | ≈ $1 |
| Song packages | same as playing those songs today | same |
| Audio | $0 (BeatSaver serves the browser) | $0 |
| **R1 total** | **< $1/month** | **≈ $1–2/month** |
| R2 adds: "listening now" heartbeat once a minute (API Gateway request + 1 GB Lambda + DynamoDB write) | ≈ $0.20 | ≈ $4 |
| **R1 + R2 total** | **< $1/month** | **≈ $5–6/month** |
| R3 messages: 3,600 per athlete-hour (1,800 in, 1,800 out) | ≈ $4.05 | ≈ $81 |
| R3 Lambda per score message (~50 ms at 256 MB) | ≈ $0.75 | ≈ $15 |
| R3 DynamoDB: score write plus broadcast-claim attempt (billed even when it fails), 3,600 writes per athlete-hour, plus room reads | ≈ $2.60 | ≈ $52 |
| R3 connection-minutes | ≈ $0.02 | ≈ $0.34 |
| **R3 adds (≈ $0.0066 per athlete-hour)** | **≈ $7.50/month** | **≈ $150/month** |

Ways to cut R3: send scores every 5 seconds instead of 2 (about 60% less); only check the broadcast claim when the room's broadcast timestamp in the score write's reply is stale (about halves DynamoDB). The upper bound at huge scale: 1,000 athletes in lobbies around the clock is about 720,000 athlete-hours, roughly $4,800 a month. That would mean revenue far above it.

**Engineering time:**

- R1: about 3–4 Lead-weeks. Backend about 1 week (configs, build, routes, radio minutes and completions, `aerobeat-recs` if not yet built). Client about 2 weeks (clock sync and correction, `goLive` and live re-entry, ghost preview, player screens). E2E proof on Latest, including one real Quest, about half a week.
- R2: about 1–2 Lead-weeks.
- R3: about 4–6 Lead-weeks. Real-time presence, rooms and safety are new to the stack.

---

## 11. Phases

Each phase ships only after the previous one meets its checks. Each gets its own Bead.

**R1 — Solo stations (smallest useful).**
1. Station configs; 4–6 stations including Daily Rewind.
2. Nightly schedule build in `aerobeat-recs`, two days ahead, seeded, exact 86,400-second days.
3. `/v1/stations`, `/v1/stations/:id/schedule` (today, plus tomorrow near rollover) and `/v1/time`.
4. Served songs and picks `via: "radio"`; `context: "radio"` with its fields; radio minutes; 15-minute radio completions.
5. Client: station list and player, clock sync and one-time correction, prefetch, ghost preview, countdown overlay, `goLive`, live re-entry after pause and tracking loss, "song unavailable → next up", partial scoring, session summary. Station songs at normal speed.
6. Entry points (section 12), flat and VR, proved on Latest.
7. Docs: this repo's `README.md`, the `aerobeat-web-api` README for the new client methods, and the `aerobeat-docs` architecture page through the docs gardener.
- **Done when:** two browsers and an emulated Quest on Latest, then one real Quest, tune in to one station at different times. Each logs audio position minus station position under 250 ms p95, speaker delay excluded. The late joiner sees the ghost preview and countdown and plays live. Joins at the start, middle and last 20 seconds of a song, a manual pause and a tracking loss all re-enter live. Minutes and a 15-minute completion count. A refused package shows "next up" and rejoins the next slot. No station song fails to load in a full day's schedule check.

**R2 — Station polish.**
- "Listening now" count from a once-a-minute heartbeat, shown only when at least 3 people are tuned in, so "1 listening" can't single someone out.
- "Up next" and today's schedule in local time; favorite stations.
- Weekly "Station regulars" board by live minutes (opt-in, adults only).
- Seasonal stations; more stations.

**R3 — Multiplayer lobbies per station** (section 9). Needs its own approval, the decision on section 9's four differences, and the lobby plan's signup, Settings and safety tasks.

**R4 — Later options.** A personal "My Station" (For You as an endless station, Pro); live ghost figures in station rooms in VR; live hosted events at set times.

---

## 12. UI entry points (shared menu kit, flat and VR)

All screens use the shared `@aerobeat/web-ui` kit, so flat and VR get the same screens. Proposals are built in the real game on Latest, not as standalone mockups, per the AeroBeat delivery rules. Menus, play and results stay in one theme world; stations use the athlete's current theme.

- **Library → new "Radio" tab** (R1, recommended home). It sits next to Daily, Popular and For You. Each station card shows the cover, name, now-playing song and artist, a progress bar for the current song, and **Tune in**. No nav change.
- **Lobby nav item** (R3, only if Derrick approves decision 6). It stays "Coming soon" until then. We don't ship a button for something that doesn't work.
- **Home** (optional, needs Derrick's approval). A small "On air" strip in the Workouts tab. The approved Home baseline (POTD cover above the roulette) stays unchanged unless Derrick asks.
- **In game:** a "LIVE · station name" badge; the ghost preview with a big 3-2-1; a gap card ("Next: song — artist") with a quick result; **Leave station** in the pause menu; a session summary on leaving.
- **VR:** the same screens in the world-space menu. The 3-2-1 is a large world-space countdown. Translucent notes keep their hand colors and must be checked for readability in the headset.
- **Free athletes** see a small Pro note on locked modes inside the station, using the existing shared Pro offer.

---

## 13. Risks

| Risk | Likelihood | Impact | What we do |
| --- | --- | --- | --- |
| Slow BeatSaver download or webcam calibration delays the first join, especially on Quest | Medium | First join takes longer | Calibrate while loading; prefetch every next song; measure join-to-live |
| BeatSaver outage | Low | Stations go silent | Clear "BeatSaver unavailable" state; retry at the next slot |
| A song taken down mid-day | Low | One silent slot | The package route already refuses it; the client shows "next up" |
| The `<audio>` start can't be timed exactly | High | Starts off by 100+ ms | Measure after `playing`, correct once during ghost preview |
| Quest or Bluetooth speaker delay | Medium | Athletes hear the song up to ~0.5 s apart | Never affects hit timing; matters only for R3; add a manual offset only if measured |
| The live re-entry path destabilizes gameplay | Medium | Bugs at join, resume or tracking recovery | Gameplay owner reviews; dedicated E2E for each entry; normal playlists keep today's countdown |
| Translucent notes hard to read under some themes | Medium | Players can't follow the preview | Keep hand colors; check on Latest in VR and flat against several themes |
| Stations feel empty at today's scale | High | Less "shared" feeling | R1 shows no counts; R2 shows them only at 3+ |
| Too few eligible songs for a theme | Medium | Repeats too often | Warn under 3 hours; don't publish under 90 minutes |
| Missing schedule file at rollover | Low | Station "off air" for a day | Build two days ahead; alarm on build failure |
| R3 strangers in the same room | Medium | Harassment risk | No text or voice; strangers named only with leaderboard opt-in; block, mute, report on day one |
| R3 cost spikes with heavy use | Low | Bigger AWS bill | Batched boards; 5-second updates; budget alarm before launch |

---

## 14. Success metrics

| Metric | Target |
| --- | --- |
| Tune-ins per day, and the share of active athletes who use Radio | Rising; report weekly |
| Median live minutes per radio session | ≥ 15 |
| Join-to-live time (tune in to go), p75, including calibration | ≤ 10 s |
| Share of tune-ins that reach go | ≥ 95% |
| Share of joiners who finish the next full song | ≥ 70% |
| Station songs that fail to load | 0 known-broken songs left in a pool after one nightly build |
| Taken-down songs played | 0 |
| Audio position minus station position per client, p95, speaker delay excluded | ≤ 250 ms (R1), ≤ 100 ms (R3) |
| 7-day return for radio athletes | Higher than non-radio athletes |
| Free-to-Pro conversion among radio athletes | Watch, don't gate |

---

## 15. Decisions for Derrick

1. **Approve R1 as scoped?** Recommended: yes.
2. **Free versus Pro (section 7.5).** Recommended: A — every station free on the free variant; existing Pro perks inside every station.
3. **Starter stations and names (section 7.4).** Recommended: Daily Rewind plus 3–5 themed stations.
4. **Workout credit.** Does a radio session of 15+ live minutes count as a workout day, including toward the existing achievements? Recommended: yes, 15 minutes.
5. **Song speed on stations.** Station songs play at normal speed so everyone shares one clock; note speed and visual settings still apply. Recommended: yes. (The alternative, letting speed change, would mean that athlete is no longer in sync with the station.)
6. **R3 station lobbies versus the December 4 lobby decisions (section 9).** Allow station lobbies as a separate, smaller launch before friend rooms: no host or Pro sponsor, strangers allowed but shown only as a count unless they're opted-in adults, no voice or text, and the Lobby nav item opens for them. Friend rooms keep the full December 4 bundle. Recommended: yes, decided when R3 comes up for approval.
7. **Where Radio lives.** Recommended: a Radio tab in Library for R1; the Lobby nav item for R3; a Home "On air" strip only if you want it.

---

## 16. Tasks

1. **Complete — research.** Two workers inventoried the source (POTD, activity, variants, audio, clock, rendering, menus) and outside products, sync methods and AWS prices. The recommendation Lead's draft Radio section (bsgen `ee711de`) was reused; that plan now links here.
2. **Complete — write this plan** (draft `6e4acfa`).
3. **Complete — two independent reviews plus a fresh check; all blocking items fixed** (section 17).
4. **Pending — commit, push, update the Bead, send bb75 a phone summary.**
5. **Deferred — documentation.** This plan is the design record. Project docs are updated in R1, step 7.

No code changes, deployments, AWS writes or heavy jobs on Pico were made for this design. Acceptance rows: N/A for a design-only plan; R1 rows are created when R1 is approved.

---

## 17. Review log

**Review A — technical feasibility** (reviewer `abcbcc25`; read the gameplay coordinator on `origin/main`, web-audio's audio service, pitch-preserving source and playback clock, bsgen handler, activity, achievements, leaderboard and playlists, vendor-aws deploy and index, web-ui Library tabs, `library-game` picks calls; redid the cost math). Six blocking items, all fixed:
- The day didn't divide into whole songs, so the last slot overlapped the next day → exact 86,400-second days, slots that don't fit become a longer final gap, slot length from the package's real duration, every client ends at `endSec` (§4.1, §4.2).
- Takedown swaps couldn't reach cached schedules → dropped backup songs; the package route already refuses takedowns, so the client shows "next up" (§4.4).
- Tracking-loss recovery and calibration break against live audio → calibrate during load, one live re-entry path for first join, pause and tracking recovery, using the existing non-judging state plus a new `goLive` (§5.3).
- The `<audio>` start can't be scheduled exactly → measure after `playing`, correct once during ghost preview, `getOutputTimestamp()` mapping (§5.2).
- Activity changes didn't fit the code (unknown context rejected, fields dropped, goal days need a time zone, achievement side effect) → validator change named; the client posts one write-once radio completion at 15 minutes; side effect disclosed in decision 4 (§6.2, §6.3, §15).
- "Done when" contradicted the latency section → per-client audio-versus-station position, speaker delay excluded, plus one real Quest (§11, header).
- Non-blocking, also applied: picks `via: "radio"`; tomorrow's schedule near rollover; repeat rule scaled to pool size; 60 KB files; community minutes already counted; daylight-saving note; `prepareNextSource` cited; API Gateway 2-hour reconnect and 410 cleanup; failed conditional writes billed (R3 DynamoDB doubled); R2 heartbeat cost corrected.

**Review B — product, citations, clarity** (reviewer `42a3479d`; read the whole plan, the lobby plan and the recommendation plan; spot-checked 14 URLs; redid the cost math). Five blocking items, all fixed:
- R3 contradicted the December 4 lobby decisions (one bundle with voice, Pro hosts, Lobby nav placeholder, missing dependencies, an impossible teen opt-in) → section 9 names the four differences; decision 6; R3 dependencies in the header; teens only in counts under the lobby age defaults (§9, §15).
- Hiding song speed conflicted with "own modifiers" → decision 5 (§6.1, §15).
- "No dependencies for R1" was misleading (29-second nightly job) → R1 depends on, or creates, `aerobeat-recs` (header, §4.1, §8).
- The takedown plan contradicted the schedule cache → same fix as Review A (§4.4).
- POTD timing and future-answer leak → schedules use only released POTDs; the route serves today, plus tomorrow near rollover, never later (§4.3, §7.2).
- Citations: Just Dance quote attributed to the wiki; HN figure corrected to about 2 s; Moon Rider reframed as an old, fixed issue that motivates a real-Quest check; Peloton Encore cited to its own blog post. Cost total corrected (the rows now add up to the total).
- Non-blocking, also applied: cross-references fixed; repeat rule versus thin-station warning reconciled; "Song mix" name for the recommendation plan's seed feature; plain statement that audio is downloaded whole, not streamed; one acceptance check. **Not applied:** the reviewer thought the lobby plan isn't on assembly `main`; it is (`git ls-tree origin/main` shows it), so the path stays.

**Fresh check of the revision** (reviewer `3a1a022e`; read the whole plan, spot-checked `session-coordinator.js` 788, 1200-1202, 1496-1525, `activity.js:45`, `handler.js:32-42,232-234,684`, `prepareNextSource`; re-added §10). Confirmed all earlier fixes and section consistency. Two blocking items, both fixed: R1+R2 growth cost understated in §1 (rows now labeled "adds", R1+R2 ≈ $5–6) and the 15-minute completion missing `partial: false` and the `achievements.js:37` context change (§6.3, §2). Non-blocking, also applied: correct reason not to use `seekTo` at go; package route `via` list; sync log excludes the speaker adjustment; version pinning per slot; `ready` state wording.

**Filed follow-ups (unlikely, non-blocking):** none yet. If Derrick wants one: a client could post a fake 15-minute radio completion. Likelihood low (same trust as playlist completions today), impact low (only the athlete's own goal days). Recommendation: safe to leave.

---

## Session references

- Radio Lead: `pico/session-da7f7318-3d2d-46da-b616-1703a89aecc1`
- Coordinator bb75: `pico/session-bb753827-0df8-4e8c-ab91-f9a08e21b1d1`
- Recommendation engine Lead: `pico/session-7de80da2-45ec-4dac-bff1-c32bd56ba72e`
- API Lead a647: `pico/session-a6479cff-da53-4f1a-9b6c-ea32ca4227c1`
