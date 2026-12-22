# Radio stations — plan and architecture

**Date:** 2026-12-21
**Status:** DRAFT for Derrick's review. Design only. Nothing is built, deployed or written to AWS.
**Last Updated:** 2026-12-21 11:40 PM ET
**Bead:** `aerobeat-web-assembly-4cfzk.6` (child of the For You / recommendation epic `4cfzk`)
**Current decision:** waiting for Derrick to approve Phase R1 and answer the decisions in section 15.
**Next acceptance check (after approval):** two browsers on Latest tune in to the same station at different times. Both hear the same song at the same moment, within 250 ms. The late one sees translucent notes and a 3-2-1 countdown, then plays live, and its partial song counts toward minutes.
**Owners if approved:** API Lead a647 owns the schedule build, station routes and activity rules. A new client Lead owns the station player, clock sync, translucent join and menu entry points. The gameplay owner reviews the live-countdown change. The playlist curator Lead owns station configs. Session IDs are at the end of this file.
**Dependencies:** none for R1. R1 uses song details that already exist, and switches to the recommendation snapshot (`4cfzk.4`) once it lands, with no client change.

Derrick, December 21 (via bb75):
- 10:55 PM ET: "I also love the radio idea, that's absolutely killer. Since all of our charts and variants are prebaked, we can easily build a radio player that allows you to workout to stations that fits predecided themes. I think it would be the same songs served to everyone working out to the station. Thoughts?"
- 11:08 PM ET: "For radio and for multiplayer, I'm okay with the athlete joining mid song and not having to wait, they would see the notes and obstacles and bombs as translucent until the 3.. 2.. 1.. countdown completes and jump into the song along with other athletes. The radio would also be multiplayer lobbies since it's a shared experience. That would be a phase of the radio stations plan we can enable after the radio stations exist"
- 11:13 PM ET: "Have a new lead start on the radio plan and architecture so I can review it"

---

## Plain-word glossary

- **Station:** a themed, always-on workout channel, such as "Electronic Energy" or "Chill Flow".
- **Station day:** one 24-hour schedule per station. It starts at the existing Playlist of the Day rollover (`daily.releaseHourUtc`, default 05:00 UTC, which is midnight EST).
- **Slot:** one song in the schedule, with a fixed start time.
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
- **Audio.** Unchanged from today. The browser downloads the song straight from BeatSaver; AeroBeat never hosts it. The game already downloads the whole song before it plays, and can already start a song at any second.
- **Phases.** R1 solo stations; R2 polish ("listening now" count, up next, station board); R3 multiplayer lobbies per station; R4 later options.
- **Cost.** R1 and R2 cost about $1–3 a month in AWS, even at 1,000 daily listeners. R3 live scores cost about $0.006 per athlete-hour, or about $7 a month at today's likely use and about $135 a month at 1,000 daily listeners (section 10).
- **Recommendation.** Approve R1 with 4–6 stations, free to everyone, with the existing Pro perks (own mode, modifiers, difficulty) working inside every station. Decide R3 after R1 has run for a few weeks.

---

## 2. What exists today (checked in source)

| Fact | Where |
| --- | --- |
| POTD lives in DynamoDB: one item per playlist, one per calendar day. The day rolls over at `daily.releaseHourUtc`, default 05:00 UTC. | `aerobeat-vendor-aws/src/index.js:584-590,643-648`; `src/domain/playlists.js:6,94-97` |
| A playlist song is `{provider, mapId, title, artist, bpm, seconds, video}`, with no variant. The athlete picks variant and difficulty at play time. | `playlists.js:25,53` |
| Daily and archive songs are "served", so they don't use up a free account's song picks. | `isServed`, `playlists.js:166-170`; `handler.js:684` |
| The server picks the variant from each athlete's recipe and checks access per song. | `GET /v1/maps/beatsaver/:id/package?musicalVariants=…`, `handler.js:612-664` |
| Pro means tier `paid` or `admin`. Free plays Flow with lanes off and knees off; Boxing, Mixed, lanes and knees need Pro. Fixed difficulty is Pro. | `admission.js:110-118`; `handler.js:45-52,262-267,723` |
| The whole BeatSaver ZIP is downloaded and decoded before play. No streaming. | `aerobeat-web-vendor-beatsaver/src/transport.js:47-55`; `aerobeat-web-audio/src/audio-service.js:1032` |
| The song clock is the audio clock: offset + (AudioContext time − start) × rate. Gameplay uses it as the only timeline. | `aerobeat-web-audio/src/playback-clock.js:38-96`; `aerobeat-web-gameplay/src/session-coordinator.js:93-94` |
| Starting mid-song already works: audio `seek()`, gameplay `seekTo(ms)` and `seekAndPlay`. Notes before the seek point are dropped, with no false misses. | `audio-service.js:829-860`; `session-coordinator.js:843-895` |
| The 3-2-1 countdown requires paused audio. If audio plays during it, the session aborts with `countdown_audio_not_frozen`. | `session-coordinator.js:1496-1525` |
| Judging runs only for purpose `play` (or an active `visual_test`). Test mode renders without scoring. | `session-coordinator.js:1200-1202` |
| No translucent notes. Note alpha is fixed at 1 except the hit fade, but the renderer already maps per-object alpha to opacity. | `aerobeat-web-renderer/src/gameplay-scene-model.js:426`; `renderer-facade.js:1265-1269` |
| Lifetime minutes add up `song_play.durationSec` with no context or `context:'workout'`. Weekly goal days need a complete, non-partial `playlist_play`. | `handler.js:32-42`; `achievements.js:37,43-59` |
| Leaderboards are per playlist only, and need a full, non-partial playlist run, within 80–120% of its length. | `leaderboard.js:16-36,57-73` |
| No server time endpoint, clock sync, WebSocket or other real-time code. No audio latency calibration. | searched all web and service repos |
| Menus: nav is Home, Search, Library, Lobby, Create, Recordings, Settings. Library tabs are Recent, Bookmarks, Daily, Popular, For You, Your Workouts. Lobby is "Coming soon". Flat shows four items plus More; VR shows all. | `aerobeat-web-ui/src/menu-kit/bars.js:198-225`; `screens/menu/library.js:4-5`; `coming-soon.js:26` |
| The lobby design (plan only) already requires mid-song join, a server-owned clock, and API Gateway WebSocket for scores. | `aerobeat-web-assembly/.plans/2026-12-03-lobby-multiplayer-architecture.md` |

The game-side citations come from the `library-game` checkout of aerobeat-web-assembly (branch `library/filters`), because `src/integration/` is not on assembly `main` yet.

---

## 3. Outside inspiration

| Lesson | Source | How Radio uses it |
| --- | --- | --- |
| An always-on shared playlist that you can join "even if the song has already started" | [Just Dance World Dance Floor (Ubisoft Help)](https://www.ubisoft.com/en-us/help/gameplay/article/world-dance-floor-in-just-dance-2022/000099402), [wiki](https://just-dance-videogame-series.fandom.com/wiki/World_Dance_Floor) | The closest existing product to Radio. It proves the join-in-progress model works in a dance game. |
| "Here Now" leaderboard: compare only with people in the class right now | [Peloton Leaderboard](https://support.onepeloton.com/s/article/16084878507540-Peloton-Leaderboard?language=en_US) | R3 live scores show only people tuned in now. |
| Encore: replay recorded classes as if live, with a fresh live leaderboard | [Peloton community features](https://www.onepeloton.com/blog/peloton-community-features) | A station is a scheduled "live class" built from prebaked charts. |
| Tightly themed channels, each with a listener count | [SomaFM channels](https://somafm.com/listen/genre.html) | Station branding, and the R2 "listening now" count. |
| A published schedule of 2-hour blocks, shown in local time | [Apple Music 1](https://music.apple.com/us/radio/ra.978194965) | R2 "up next" and a station schedule view. |
| Listeners have no playback control | [Ars Technica on turntable.fm](https://arstechnica.com/information-technology/2011/08/inside-turntablefm-saving-music-radio-from-itself/) | No skip, pause or seek of the station itself. Local pause leaves live play. |
| Custom-song multiplayer checks a song hash so everyone has the identical map | [Synth Riders on Steam](https://store.steampowered.com/news/app/885000/view/2956032344132768683) | Each slot names the exact BeatSaver version hash. |
| A Jam ends when its host leaves | [Spotify Jam](https://support.spotify.com/us/article/jam/) | Stations have no host; the server schedule is the host. |
| Even "low latency" live video is 2–4 seconds behind | [HN discussion](https://news.ycombinator.com/item?id=31646767) (secondary) | Don't stream audio. Each client plays the song locally against a synced clock. |
| Asynchronous weekly themed challenges | [Rock Band 4 Rivals](https://www.harmonixmusic.com/blog/rivals-mode-feature-details-rock-band-companion-app) | Seasonal and themed stations. |
| A seed song or artist defines a station; an engine finds the songs | [Spotify Radio](https://support.spotify.com/us/article/spotify-radio/) | Hand-picked theme, auto-picked songs (section 7). |
| A daily answer from `days since epoch`, but using the device date leaked future answers | [8th Light on Wordle](https://8thlight.com/insights/how-to-solve-wordle-without-spoiling-the-fun) | Build the schedule on the server, seeded by station and date. Use server time, not the device clock. |
| Clock offset = server time + round-trip/2; keep the fastest sample | [Cristian's algorithm](https://en.wikipedia.org/wiki/Cristian%27s_algorithm), [timesync](https://github.com/enmasseio/timesync) | Client clock sync (section 5). |
| `outputLatency` and `baseLatency` report the delay to the speaker | [MDN outputLatency](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/outputLatency), [MDN baseLatency](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/baseLatency) | Audio-offset handling (section 5). |
| Quest Browser audio can arrive about 150–200 ms late; Bluetooth adds up to about 500 ms | [Moon Rider #125](https://github.com/supermedium/moonrider/issues/125), [Meta audio devices](https://prod.developers.meta.com/horizon/design/audio-intro-devices/) | Why cross-athlete sync targets 250 ms in R1, not tighter. |

---

## 4. Stations and the daily schedule

### 4.1 One schedule per station per day, the same for everyone

- **Built once, a day ahead.** The nightly job builds **tomorrow's** schedule for every station. It runs in the same nightly invocation the recommendation plan adds (`aerobeat-recs`, section 8 of that plan), or in today's nightly job until that exists. Building a day ahead leaves about 20 hours to notice a failure.
- **Stored once.** One JSON file per day, `stations/<date>.json`, in the private S3 bucket, beside the recs snapshot. About 30 KB per station.
- **Deterministic.** The song order is shuffled with a seed made from the station ID and date. If the build is rerun, it gives the same result. If the build fails, the station route builds the same schedule on demand from yesterday's song pool with today's seed. Everyone still gets one shared answer.
- **Shape of a slot:** `{ i, startSec, provider, mapId, versionHash, seconds, title, artist, cover, source: "pool" | "potd" }`. `startSec` counts from the station day start.
- **Gaps.** Each slot is the song's length plus a 10-second gap. The gap holds a short song result, the next song's countdown, and absorbs small differences between the BeatSaver `seconds` and the real audio length.
- **Fill.** Songs follow one another until 24 hours are filled, about 400 slots.

### 4.2 How wall-clock sync works

"What's playing now" is arithmetic, not a server push:

1. `elapsed = serverNow − stationDayStart`.
2. Find the slot whose `startSec ≤ elapsed < next.startSec`.
3. `songPosition = elapsed − slot.startSec`. A negative value would mean "inside the gap"; past the song's length also means "inside the gap".

`serverNow` comes from the client's clock offset (section 5.1), never the raw device clock. Midnight rollover needs no special case: the last slot ends at the next station day's start.

### 4.3 Serving

- `GET /v1/stations` lists stations: name, cover, description, intensity band, tier, and the current slot.
- `GET /v1/stations/:id/schedule?date=` returns the day's slots. The response is the same for everyone. Clients keep it until rollover.
- `GET /v1/time` returns the server's time in milliseconds. It's tiny and has no cache.

These go in the existing API Lambda (`aerobeat-api`), like the playlist routes. No new tables.

### 4.4 Takedowns and broken songs

Takedowns can't wait for tomorrow. On each schedule read, the station route checks the slots against the takedown table, which it already reads for packages. For a removed slot it returns `replacement`: a backup song from that station's backup list. The server picks the backup deterministically, so everyone gets the same one. The backup plays from its start and fades out at the slot's end, so the next slot still starts on time.

If a song fails to load on a client (BeatSaver outage, bad ZIP), that athlete sees "Couldn't load this song — next up in 2:31", watches the countdown, and joins the next slot. The client reports the failure through the existing activity path. The nightly build drops songs with repeated load failures from tomorrow's pool.

---

## 5. Joining mid-song

### 5.1 Clock sync on the client

1. On tune-in, call `GET /v1/time` five times. For each sample, offset = server time + round-trip/2 − local time ([Cristian's algorithm](https://en.wikipedia.org/wiki/Cristian%27s_algorithm)).
2. Keep the sample with the shortest round trip. Its error is at most half that round trip, normally under 100 ms.
3. Anchor the offset to `performance.now()`, the browser's monotonic clock, so a changed device clock can't move the station.
4. Resample once per song, in the gap, to catch drift and sleeping tabs.

### 5.2 Audio offset

Inside one client, notes already follow the audio clock, so hit timing is unchanged by radio. Audio offset matters only for "everyone hears the same moment":

- The station position is when audio should **reach the ear**. The client starts the audio at `songPosition + outputLatency + baseLatency`, when the browser reports them ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/outputLatency)). Otherwise it uses 0.
- Quest Browser reports may be wrong, and Bluetooth can add about 500 ms. R1 accepts this: solo radio has no one to compare with, and 250 ms is the R1 target.
- **No new calibration setting in R1.** Add a manual offset only if R3 measurements show players drifting apart enough to notice.
- No mid-song correction. If a client drifts more than 150 ms, it corrects at the next song start, in the gap. Jumping audio mid-song is worse than being slightly off.

### 5.3 The join, step by step

1. **Tune in.** Read the station's current slot. The schedule is usually cached.
2. **Load.** Fetch the athlete's own variant package and the BeatSaver ZIP (section 6). While a song plays, prefetch the next slot's package and audio, so only the first song ever waits.
3. **Pick the join point.** `goPosition = songPosition at load finish + 3 seconds`, rounded up to the next beat.
4. **Ghost preview.** Start audio at the live position (sections 5.1–5.2). Draw notes, obstacles and bombs **translucent and not hittable**. Show a big **3… 2… 1…** counting down to `goPosition`.
5. **Go.** At `goPosition`, turn judging on. Notes due at least 0.5 seconds after go become solid and hittable. Notes due sooner stay translucent and are never scored, so nothing flies at the athlete with no time to react. An obstacle already overlapping the athlete at go doesn't collide.
6. **Play live** to the end of the song. The run is marked partial, with `joinedAtSec`.
7. **Next song.** The gap shows a quick result for the song and then a normal 3-2-1 countdown with the audio paused, as today. The athlete stays on the station song after song.

**Late in a song.** If fewer than 20 seconds remain after loading, the athlete watches the rest as a ghost preview with "Joining next song" and starts the next song from its beginning.

**Pause.** The station never pauses. Local pause stops the athlete's play. Resume rejoins live with the same ghost preview and countdown. Pause still works with no network.

**What's new in the client:**

- A **countdown over live audio.** Today the countdown aborts unless audio is frozen (`session-coordinator.js:1496-1525`). Radio needs a "live entry" countdown where audio plays and judging starts at `goPosition`. The gameplay owner reviews this change.
- A **ghost preview render state** for notes, obstacles and bombs. The renderer already supports per-object opacity. Notes keep their left and right hand colors when translucent, so they stay readable. This is a visible change, so it goes to Latest for Derrick's review, on flat and in VR.
- **Clock sync** and **prefetch**, as above.
- **No audio-speed modifier on radio.** A speed change would leave the shared clock. The speed option is hidden on stations. Note-speed and other visual settings still apply.

---

## 6. Own difficulty and modifiers, scoring and partial songs

### 6.1 Same song, own variant

- The schedule names only songs and timing. Each client requests its own variant through today's package route, with the athlete's own mode, lane setting, knees and difficulty. Server access rules apply unchanged: Free gets Flow, lanes off, knees off, Auto difficulty; Pro gets everything (`handler.js:45-52,262-267`).
- All variants of a song share its audio and timeline, so everyone stays in sync at any difficulty.
- The nightly build only schedules songs whose 18 variants are all generated for the current version.
- Station songs count as **served**, like POTD songs. They don't use up a free account's song picks. This needs `isServed` to also accept today's station slots.

### 6.2 Scoring a partial song

- Each slot is its own run under today's per-song scoring. Only the live part counts: notes before go aren't scored and aren't misses.
- The client posts one `song_play` per slot with a new `context: "radio"`, `partial: true|false`, `joinedAtSec`, the station ID and slot. `durationSec` is the **live** time only, not the ghost preview.
- **Accuracy is the fair comparison.** Raw points depend on how much of the song you played and your variant. Results and any later board show accuracy and live minutes, not raw points across athletes.
- Adaptive difficulty ratings count only the sections actually played, under today's rules.

### 6.3 Workouts and goals

- **Minutes:** `context: "radio"` is added to lifetime minutes and community minutes. Partial songs count for the minutes actually played.
- **Weekly goal days:** today a goal day needs a complete playlist. Radio has no playlist end, so a **radio session with at least 15 live minutes** counts as a goal day. The server works this out from that day's radio `song_play` events, so no new client event is needed. 15 minutes matches the shortest For You workout. The threshold is Derrick's call (section 12).
- **Leaving:** a "Session summary" shows songs played, live minutes, average accuracy and calories.

### 6.4 Leaderboards

- Partial songs **never** enter today's playlist leaderboards. Those need a full playlist and stay unchanged.
- **R1:** no radio leaderboard.
- **R2 (proposal):** a weekly "Station regulars" board per station, ranked by live minutes. It's fair across modes and difficulties, rewards showing up (the point of a fitness app), and reuses today's leaderboard opt-in and adult-only rules.
- **R3:** live per-song scores in station lobbies, by accuracy, for the people there right now (section 9).

---

## 7. Themes and curation

### 7.1 Hand-picked themes, auto-picked songs

A human (Derrick or the playlist curator Lead) defines each station once, in a small JSON file in this repo, reviewed like code:

```json
{ "id": "electronic-energy", "name": "Electronic Energy", "cover": "…",
  "band": { "npsMin": 4, "npsMax": 6 }, "include": ["electronic", "dance"],
  "exclude": ["anime"], "seedArtists": ["…"], "tier": "free", "potd": true }
```

The nightly build fills it automatically:

1. **Eligible songs:** public on BeatSaver, current version with all 18 variants generated, not taken down, not NSFW, NPS known and inside the band, length known.
2. **Score:** tag and genre match, plus artists similar to the seeds, plus smoothed popularity. R1 scores from existing song details (tags and BeatSaver plays). Once the recommendation snapshot lands (`4cfzk.4`), it uses the snapshot's genres, similar artists and popularity with no client change.
3. **Pool:** the top ~60 songs, about 4 hours of music. It cycles through the 24-hour day.
4. **Order rules:** no artist twice within 5 songs, no song twice within 3 hours, and alternating harder and easier songs inside the band so an hour stays sustainable.

### 7.2 POTD mixed in

Each station with `potd: true` plays today's POTD songs that fit its band, about one per hour. That promotes the daily and gives each station something new every day. POTD songs have already passed the POTD publication gate, which still applies to the daily itself.

**A "Daily Rewind" station** plays the last 10 POTDs on rotation. Every song in it has passed the publication gate, so it's the safest first station and needs no tag scoring at all.

### 7.3 Refresh cadence

- **Daily:** a new schedule and a new shuffle. About a third of each pool is replaced with new songs; two thirds stay, so regulars learn the station like real radio rotation.
- **Monthly:** the curator reviews station configs and reported problems.
- **Seasonal:** time-limited stations to match seasonal themes (for example Winter Holidays), switched on and off by config dates.
- **Warnings:** the build warns the curator when a station has fewer than 2 hours of eligible songs.

### 7.4 Starter list (names are Derrick's call)

Daily Rewind (POTD archive), Pop Hits, Electronic Energy, Rock & Metal, Anime & Games, Chill Flow. R1 ships 4–6 of these, depending on how many have enough eligible songs.

### 7.5 Free versus Pro

| Option | What Free gets | What Pro gets | Tradeoff |
| --- | --- | --- | --- |
| **A (recommended)** | Every station, on the free variant (Flow, lanes off, knees off, Auto) | Every station with own mode, lanes, knees and fixed difficulty. Later: My Station (R4) | The widest funnel. Pro perks already exist and show up inside every station. A free listener costs AeroBeat about $0, because audio comes from BeatSaver and the schedule is cached. |
| B | 2–3 featured stations | All stations | A clearer upsell, but it makes the best demo smaller. |
| C | Upsell only (like For You) | All of Radio | Simple and consistent with For You. But For You is personal and costs a mix per athlete; Radio is shared and costs almost nothing per listener. |

**Recommendation: A.** Station configs keep a `tier` field so a Pro-only station can still be added later without new code.

---

## 8. Where it lives in the stack

| Part | Where | New? |
| --- | --- | --- |
| Station configs | `aerobeat-bsgen-service/config/stations/*.json` | new files |
| Schedule build | nightly recs invocation (or today's nightly job), writes `stations/<date>.json` to the private S3 bucket | new step |
| `/v1/stations`, `/v1/stations/:id/schedule`, `/v1/time` | `aerobeat-api` Lambda, domain logic in this repo | new routes |
| Takedown replacement | station route, reads today's takedown table | new logic |
| `isServed` for station songs, `context: "radio"`, radio goal days | `src/domain/playlists.js`, `activity.js`, `achievements.js`, `handler.js` | small changes |
| Station player, clock sync, prefetch, session summary | `aerobeat-web-assembly` integration and `aerobeat-web-api` client | new |
| Live-entry countdown, judging start at go | `aerobeat-web-gameplay` session coordinator | change |
| Ghost preview render state | `aerobeat-web-renderer` | new state |
| Station list and player screens | `aerobeat-web-ui` shared menu kit | new screens |

No new DynamoDB tables, indexes or Lambdas in R1 and R2. The 29-second API timeout doesn't matter: every route is a quick read.

---

## 9. Phase R3: multiplayer lobbies per station

This builds on the existing lobby design (`aerobeat-web-assembly/.plans/2026-12-03-lobby-multiplayer-architecture.md`) and its December 4 decisions. A station lobby is different from a friend room in one way: **the station is the host**. No one starts or stops it, so no Pro host is needed, and leaving never ends it.

### 9.1 What the athlete sees

- **Presence:** "Tuned in" shows friends by name first, then a count of everyone else. Other people's handles appear only for adults who have turned on today's global leaderboard sharing. That reuses an existing opt-in rather than adding a new one. Teens follow the lobby plan's age defaults (off unless they opt in); under-13s are excluded as today.
- **Live scores:** a small board of the people in your room (top 5, friends and you), by accuracy on the current song, updated every 2 seconds. Partial joiners are labeled "joined late".
- **Between songs:** each person's song accuracy and live minutes, next to yours.
- **Shared timing:** the same station clock as R1, with tighter sync (target within 100 ms) by sampling time over the open connection.
- **Rooms:** a station splits into rooms of up to 50. A new arrival joins a friend's room if it has space.
- **Safety, day one:** mute, block and report, as the lobby plan requires. Blocked people are never put in the same room. No text chat. **No voice in station lobbies**: they mix strangers, and voice with strangers is a much bigger safety question than voice with friends. Voice stays with friend rooms, per the lobby plan.

Station lobbies add public co-presence with strangers, which the lobby plan didn't include ("no public discovery"). That's a decision for Derrick (section 12).

### 9.2 Transport choice

| Option | Fit | Cost notes |
| --- | --- | --- |
| **API Gateway WebSocket + Lambda + DynamoDB (recommended)** | Same stack and tools as today. The lobby plan already chose it. Each message is its own short Lambda call, so the 29-second limit doesn't apply. | $1.00 per million messages, $0.25 per million connection-minutes, 32 KB units ([pricing](https://aws.amazon.com/api-gateway/pricing/)) |
| AppSync Events | Managed pub/sub, cheaper connection-minutes | $1.00 per million operations, and every delivery to every subscriber counts ([pricing](https://aws.amazon.com/appsync/pricing/)). Combining scores still needs our own server code. |
| IoT Core MQTT | Managed pub/sub | Similar per-delivery billing ([pricing](https://aws.amazon.com/iot-core/pricing/)), with device-style auth that doesn't match our accounts |

**How scores flow (the cost-critical part).** If every athlete's update went to everyone in the room, messages would grow with room size squared. Fifty people sending every 2 seconds would cost about $0.09 per athlete-hour. Instead:

1. Each client sends its score every 2 seconds. A Lambda saves it in a per-connection DynamoDB item.
2. If more than 2 seconds have passed since the room's last broadcast, that same Lambda claims the broadcast with a conditional write, reads the room, and sends **one** small board to each member.

That's one message in and one out per athlete every 2 seconds, with no ticker process and no growth with room size. Presence changes (join and leave) are sent as they happen.

**Auth.** A short-lived single-use ticket from the signed-in API opens the socket, as the lobby plan specifies, because browsers can't send auth headers on WebSockets.

---

## 10. Cost

Prices are us-east-1 on demand: Lambda Arm $0.20 per million requests and $0.0000133 per GB-second ([pricing](https://aws.amazon.com/lambda/pricing/)); DynamoDB $0.625 per million writes and $0.125 per million reads ([pricing](https://aws.amazon.com/dynamodb/pricing/on-demand/)); API Gateway WebSocket as above.

**Usage assumptions.** "Today-ish": 50 radio athletes a day × 45 minutes ≈ 1,100 athlete-hours a month. "Growth": 1,000 radio athletes a day × 45 minutes ≈ 22,500 athlete-hours a month.

| Item | Today-ish | Growth |
| --- | --- | --- |
| Nightly schedule build (seconds inside the nightly job) | ~$0 | ~$0 |
| S3 schedule files | < $0.01 | < $0.01 |
| Schedule, station list and time requests (~10 per athlete-day) | < $0.05 | ≈ $0.10 |
| Song packages | same as playing those songs today | same |
| Audio | $0 (BeatSaver serves the browser) | $0 |
| **R1 total** | **< $1/month** | **≈ $1/month** |
| R2 "listening now" heartbeat, once a minute (Lambda + DynamoDB write) | ≈ $0.07 | ≈ $1.35 |
| **R2 total** | **< $1/month** | **≈ $2–3/month** |
| R3 messages: 3,600 per athlete-hour (1,800 in, 1,800 out) | ≈ $4 | ≈ $81 |
| R3 Lambda per score message (~50 ms at 256 MB) | ≈ $0.80 | ≈ $16 |
| R3 DynamoDB score writes (1,800 per athlete-hour) | ≈ $1.25 | ≈ $25 |
| R3 connection-minutes | < $0.05 | ≈ $0.35 |
| **R3 total (≈ $0.006 per athlete-hour)** | **≈ $7/month** | **≈ $135/month** |

Ways to cut R3: send scores every 5 seconds instead of 2 (about 60% less); send only to people actually looking at the board. The upper bound at huge scale: 1,000 athletes in lobbies around the clock is about 720,000 athlete-hours, roughly $4,300 a month. That would mean revenue far above it.

**Engineering time:**

- R1: about 3–4 Lead-weeks. Backend about 1 week (configs, build, routes, takedown replacement, radio minutes and goal days). Client about 2 weeks (clock sync, live-entry countdown, ghost preview, player screens, prefetch). E2E proof on Latest about half a week.
- R2: about 1–2 Lead-weeks.
- R3: about 4–6 Lead-weeks. Real-time presence, rooms and safety are new to the stack.

---

## 11. Phases

Each phase ships only after the previous one meets its checks. Each gets its own Bead.

**R1 — Solo stations (smallest useful).**
1. Station configs; 4–6 stations including Daily Rewind.
2. Nightly schedule build, a day ahead, seeded, with on-demand fallback.
3. `/v1/stations`, `/v1/stations/:id/schedule` and `/v1/time`, with takedown replacement.
4. `isServed` for station songs; `context: "radio"` minutes; 15-minute radio goal days.
5. Client: station list and player, clock sync, prefetch, ghost preview, live-entry countdown, go, partial scoring, session summary. Speed modifier hidden on stations.
6. Entry points (section 12, flat and VR), proved on Latest.
7. Docs: this repo's `README.md`, the `aerobeat-docs` architecture page through the docs gardener, and the `aerobeat-web-api` README for the new client methods.
- **Done when:** two browsers and an emulated Quest on Latest tune in to one station at different times, hear the same song within 250 ms, the late joiner sees the ghost preview and countdown and plays live, minutes count, a takedown swaps in the backup for everyone, and no station song fails to load.

**R2 — Station polish.**
- "Listening now" count from a once-a-minute heartbeat, shown only when at least 3 people are tuned in (so "1 listening" can't single someone out).
- "Up next" and today's schedule in local time; favorite stations.
- Weekly "Station regulars" board by live minutes (opt-in, adults only).
- Seasonal stations; more stations.

**R3 — Multiplayer lobbies per station** (section 9). Needs its own approval and the lobby plan's safety review.

**R4 — Later options.** A personal "My Station" (For You as an endless station, Pro); live friend ghosts in station rooms in VR; live hosted events at a set time.

---

## 12. UI entry points (shared menu kit, flat and VR)

All screens use the shared `@aerobeat/web-ui` kit, so flat and VR get the same screens. Proposals are built in the real game on Latest, not as standalone mockups, per the AeroBeat delivery rules. Menus, play and results stay in one theme world; stations use the athlete's current theme.

- **Library → new "Radio" tab** (R1, recommended home). It sits next to Daily, Popular and For You. Each station card shows the station cover, name, now-playing song and artist, a progress bar for the current song, and **Tune in**. No nav change is needed.
- **Lobby nav item** (R3). Today it says "Coming soon". In R3 it becomes the station lobbies screen: stations with listener counts and friends tuned in. Until then it stays as is; we don't ship a button for something that doesn't work yet.
- **Home** (optional, needs Derrick's approval). A small "On air" strip in the Workouts tab. The approved Home baseline (POTD cover above the roulette) stays unchanged unless Derrick asks.
- **In game:** a "LIVE · station name" badge; the ghost preview with a big 3-2-1; a gap card ("Next: song — artist") with a quick result for the song just played; **Leave station** in the pause menu; a session summary on leaving.
- **VR:** the same screens in the world-space menu. The 3-2-1 is a large world-space countdown. Pause rejoins live on resume. Translucent notes keep their hand colors and must be checked for readability in the headset.
- **Free athletes** see a small Pro note on locked modes inside the station, using the existing shared Pro offer.

---

## 13. Risks

| Risk | Likelihood | Impact | What we do |
| --- | --- | --- | --- |
| A slow BeatSaver download delays the first join, especially on Quest | Medium | The first join takes longer | Prefetch the next song; join at "load done + 3 s"; measure join-to-live |
| BeatSaver outage | Low | Stations go silent | Show a clear "BeatSaver unavailable" state; retry at the next slot |
| A song taken down mid-day | Low | A song plays that shouldn't | Takedown check on every schedule read, with the same backup for everyone |
| Quest or Bluetooth audio latency | Medium | Athletes hear the song up to ~0.5 s apart | Doesn't affect hit timing; matters only for R3; add manual offset only if measured |
| The live-entry countdown destabilizes gameplay | Medium | Bugs in the countdown path | Gameplay owner reviews; dedicated E2E for join at start, middle and last 20 s |
| Translucent notes hard to read under some themes | Medium | Players can't follow the preview | Keep hand colors; check on Latest in VR and flat against several themes |
| Stations feel empty at today's scale | High | Less "shared" feeling | R1 doesn't show counts; R2 shows them only at 3+ |
| Too few eligible songs for a theme | Medium | Repeats too often | Build warning under 2 hours; merge or drop thin stations |
| R3 strangers in the same room | Medium | Harassment risk | No text or voice; handles only with leaderboard opt-in; block, mute, report on day one |
| R3 cost spikes with heavy use | Low | Bigger AWS bill | Batched boards; 5-second updates; budget alarm before launch |

---

## 14. Success metrics

| Metric | Target |
| --- | --- |
| Tune-ins per day, and the share of active athletes who use Radio | Rising; report weekly |
| Median live minutes per radio session | ≥ 15 |
| Join-to-live time (tune in to go), p75 | ≤ 8 s |
| Share of tune-ins that reach go | ≥ 95% |
| Share of joiners who finish the next full song | ≥ 70% |
| Station songs that fail to load | 0 known-broken songs left in a pool after one nightly build |
| Taken-down songs played after the takedown reaches the table | 0 |
| Clock agreement between clients (measured in E2E), p95 | ≤ 250 ms (R1), ≤ 100 ms (R3) |
| 7-day return for radio athletes | Higher than non-radio athletes |
| Free-to-Pro conversion among radio athletes | Watch, don't gate |

---

## 15. Decisions for Derrick

1. **Approve R1 as scoped?** Recommended: yes.
2. **Free versus Pro (section 7.5).** Recommended: A — all stations free on the free variant; existing Pro perks inside every station.
3. **Starter stations and names (section 7.4).** Recommended: Daily Rewind plus 3–5 themed stations.
4. **Weekly goal rule.** Does a radio session of 15+ live minutes count as a workout day? Recommended: yes, 15 minutes.
5. **Where Radio lives.** Recommended: a Radio tab in Library for R1; the Lobby nav item for R3; Home "On air" strip only if you want it.
6. **R3 public rooms.** Station lobbies put strangers in the same room, which the lobby plan didn't include. Recommended: yes, with friends named, others shown only as a count unless they've opted into leaderboard sharing, and no voice or text with strangers. Decide when R3 comes up for approval.

---

## 16. Tasks

1. **Complete — research.** Two workers inventoried the source (POTD, activity, variants, audio, clock, rendering, menus) and outside products, sync methods and AWS prices. The recommendation Lead's draft Radio section (bsgen `ee711de`) was reused and is now replaced by this plan.
2. **Complete — write this plan.**
3. **In progress — two independent reviews and fixes** (section 17).
4. **Pending — commit, push, update the Bead, send bb75 a phone summary.**
5. **Deferred — documentation.** This plan is the design record. Project docs are updated in R1, step 7.

No code changes, deployments, AWS writes or heavy jobs on Pico were made for this design. Acceptance rows: N/A for a design-only plan; R1 rows are created when R1 is approved.

---

## 17. Review log

_(filled in as reviews complete)_

---

## Session references

- Radio Lead: `pico/session-da7f7318-3d2d-46da-b616-1703a89aecc1`
- Coordinator bb75: `pico/session-bb753827-0df8-4e8c-ab91-f9a08e21b1d1`
- Recommendation engine Lead: `pico/session-7de80da2-45ec-4dac-bff1-c32bd56ba72e`
- API Lead a647: `pico/session-a6479cff-da53-4f1a-9b6c-ea32ca4227c1`
