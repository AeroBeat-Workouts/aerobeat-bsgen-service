# Public BeatSaver private saves

Status: source/local checks passed; ready for parent integration. w2ck remains open.
Owner: API Lead delegated source coder. Parent: For You Lead (biy4).

## Scope and next check

Allow unpicked BeatSaver references only through a read-only known-public catalog/metadata callback, with current tombstones checked for all saved songs. Keep picked-song and private ownership paths. No pick, charge, generation, provider crawl, new store or composer constraints on manual playlists.

Free athletes may own five saved playlists. Pro (`paid`) and Admin have unlimited playlist counts, exposed as `limits.maxPlaylists: null`. The count entitlement overrides obsolete count settings; all other settings and caps remain unchanged. Shared-in playlists do not count.

## Tasks

1. Complete: inspect README, parent plan, service/vendor status and claim w2ck.
2. Complete: own music.js, focused music-save tests, minimal vendor constructor callback. No handler/song-info/DMCA/pipeline/parent README or plan edits.
3. Complete: full service check and real loopback HTTP save/readback on synthetic local file stores. No AWS/live HTTP/deploy/model workers. Screenshots N/A; nonvisual source/local proof only.
4. Complete: results recorded here; explicit-file commits/pushes and interface handoff recorded in w2ck. Leave w2ck open for parent integration. Public/installed/UI proof belongs to parent.

Documentation: this scoped contract/results file is the owned documentation output; parent reconciles shared README/product docs.

## Results

- `npm run check`: seam contracts and published taxonomy passed; **342 passing, 0 failing**. This includes four new real-loopback save cases and existing My Music/DMCA quarantine, restore and sharing regressions. Log: `/tmp/w2ck-service-check.log` (temporary local output).
- New HTTP coverage: known public unpicked Save/readback retains order and private shares; no picks/daily charges; manual ten-song playlist; guest/terminated denial; Free fifth/sixth and body-tier spoof; deletion frees count; actual incoming share excluded; Pro beyond50/Admin beyond1000 despite obsolete settings; per-playlist cap unchanged; unknown/unavailable/uncached/NSFW/removed deny; retained upload denial and existing owned/picked paths.
- Vendor `node --check src/lambda.js` and both repos' `git diff --check` passed. Vendor constructor is not bootstrapped against AWS here.
- Interface: optional `createMusic({isKnownPublicSong: async (ref) => boolean})`, called only for valid unpicked BeatSaver IDs. Omission denies unknown/unpicked refs. Callback must read existing eligible public catalog/cache only. Vendor uses catalogMaps membership plus activity.getSongInfo `available === true && nsfw !== true`; no provider lookup. Every reference checks current takedown first. Prior picked provider paths and upload ownership remain intact.
- Count response: `GET /v1/music` returns maxPlaylists5 for Free, null for paid/Admin. Null is unlimited, not zero. Obsolete playlist-count settings do not override the approved count entitlement. Other quotas/settings unchanged.
- Non-blocking follow-up `aerobeat-web-assembly-ro2v`: overlapping Free saves can exceed five because the preexisting count/read/put sequence is not atomic. Low likelihood; impact an extra private playlist, not bytes/uploads/charges. Safe to leave for later per approved scope; no quota framework added.
- Parent/ForYou next: inject the same read-only eligibility callback into the local recommendation→Save fixture, then exercise recommendation refresh without modifying the saved snapshot. Parent handles shared README/docs reconciliation, integrated vendor proof and any later approved deployment/installed checks. The frozen a157/961 DMCA pair is not modified.
- Commits: recorded in handoff/Bead after explicit-file commits and pushes. No installed/UI/golden acceptance claimed.

