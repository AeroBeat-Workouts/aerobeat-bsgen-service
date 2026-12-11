# BeatSaver source-audio migration — paired handoff

**Decision:** Derrick chose Option A through C4 on December10: migrate the backend, Content SDK and Root together **before bulk pre-baking**.
**Status:** Phase2B LOCAL backend implementation IN PROGRESS, explicitly assigned by C4 December11 00:23ET. Phase2A did not implement the migration. No deployment/live AWS backfill/S3 deletion/IAM or credential changes/model/Spark/bulk authorized. Paying-athlete uploads and YouTube keep their existing audio, ownership and retention paths.

## Phase2B execution

Decision: implement the existing v1 source contract below with the smallest provider/pipeline changes. Parent Backend2 owns legacy raw-manifest recovery, source representation publication and all publisher/audio-route bypasses. Two independent coder lanes:5ew30 owns provider verified archive/version/full-entry recovery;rey78 owns manifest/raw media stripping and coverless conversion.467 concurrently owns SDK/Root; no client source edits here.

Next acceptance check: actual pipeline/API tests migrate a legacy final-audio record from its immutable raw manifest, retain accepted generation/producer/native identity, expose real source fields/original edits and publish true new delivery hash with zero model/enqueue/audio writes. All publishers and /audio must refuse BeatSaver media persistence; uploads/YouTube remain unchanged. Then focused service/AWS tests and actual Node22 Lambda build/import only.

Tasks: [in progress]1 source/Bead/checkpoint and two bounded lanes; [pending]2 provider strict40hex version versus64hex archive/audio proof and Info-declared legacy entry; [pending]3 recover raw original manifest and publish source without regeneration; [pending]4 every publisher/audio bypass and media-free raw/converted outputs/provider isolation; [pending]5 focused unit/adapter plus actual local build; [pending]6 docs, native acceptance rows, Beads, scoped commits/push/readback and C4 handoff. Existing delivery content-addressed update mechanism is reused; no new cache/provenance layer or installed acceptance gate.

Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Bead:m3i4e; helpers5ew30 andrey78. Native tracker row keys for this slice:source-audio-legacy-recovery,source-audio-all-publishers,source-audio-media-free,source-audio-provider-isolation,source-audio-phase2b-built. Backend2 owns these source/local-built rows; screenshots N/A nonvisual API. Goal uses Maximum safe integer rounds; timer52hourly active. Complete after verified code/docs and Beads are pushed and exact results reach C4. Bulk, cleanup, watchdog and installed paired acceptance remain separate.
**Owners:** Backend2 supplies charts/source metadata; Content supplies source verification, audio rendering and native export; Integration467 wires the normal Root prepare/play flow. C4 owns paired release and installed acceptance.

## Outcome

“Store derived charts only on AeroBeat servers (no BeatSaver audio hosted; audio continues streaming from BeatSaver).”

The browser downloads the matching Published BeatSaver ZIP directly from BeatSaver and extracts the audio. AeroBeat serves our generated charts, musical analysis and the instructions needed to reproduce their timing. Workers may temporarily download/decode source audio for generation, then dispose of it. They must not publish BeatSaver audio or covers into raw ZIPs, converted bundles or S3 audio objects. Keep our generated Info/difficulty `.dat` files; do not mistake them for original mapper charts.

## Current stored-artifact sample — actual read-only observation

Observed on Pico December10,22:47–22:50ET, existing aerobeat profile/us-east-1. This is **three existing public records, not a complete bucket inventory**.

| Map | Actual observation |
| --- | --- |
| 5E, chart `0fd0bfeb58b37c6c4bf427a85abdf5bb0b24254c6959d240b649c5fbb871d7e0` | Catalog-referenced audio HEAD succeeds:3,858,894bytes. Raw ZIP64,504bytes has generated Info, five generated Standard difficulty files, generation manifest and19,686-byte cover. No ZIP audio entry. |
| b769, chart `fbdce07e9022e223e5b873308744921257d829bb3379333d526cc6afe7a2eb69` | Referenced audio HEAD succeeds:5,694,704bytes. Raw ZIP74,396bytes has the same entry types and same19,686-byte cover hash as5E. No ZIP audio entry. |
| 751f, chart `1bd5f6e583b4f902622840d711a5d282cf509e557f440377a2f2b8bb125b590c` | Selected sample has no catalog audioBlobKey; this does not prove absence elsewhere. Raw ZIP93,834bytes retains a35,029-byte cover, no audio entry. Manifest includes analysis1.0.0. |

All three ZIPs contain exactly eight entries. Sampled Info credits `bsgen (AI-generated)` and difficulties use3.3.0; inspected runner generates from `--audio`, not original mapper charts. Cover bytes really are retained, but their origin is UNKNOWN; identical hashes do not prove a default image. Converted gzip JSON hashes match catalog values. Representative package structures contain audio path/hash references or no audio, not inline audio; the survey was not an exhaustive embedded-payload detector.

No audio body was downloaded. Actual calls:2public DDB GetItem,2bounded byMap Query,10S3 HEAD and12S3 GET of the same three raw/converted pairs (second pass compacted a truncated summary). No Scan/ListBucket/private data/provider download/POST/write/delete/model. Only safe summary text persisted. Detailed sample evidence: AWS worktree `.tmp/public-beatsaver-artifact-inventory-20261211T0349Z.md`.

## Exact source-audio wire contract

Retain `aerobeat/generated-converted-charts` v1 and `aerobeat/generated-audio-manifest` v1 unless paired validation identifies an actual incompatible schema requirement. These are proposed migration requirements, not claims about the frozen Root build.

For BeatSaver source delivery:

- `audioManifest.source.provider = "beatsaver"`; `mapId` is the canonical hexadecimal ID.
- `source.archiveSha256` is the64-hex digest of the exact provider ZIP used for generation.
- Add `source.sourceVersionHash`: the actual40-hex Published BeatSaver version hash. Add `source.sourceDownloadUrl`: that version's exact metadata downloadURL. These come from the verified catalog association; an archive SHA256 prefix is NOT a published version hash.
- `source.entry` identifies the original audio entry, not the generated `songFilename`. Preserve the full source-archive path for new records. Resolve a legacy basename against the matching archive's Info declaration; do not guess a song by extension.
- `source.serverDelivered = false`. `verify = {kind:"sha256",sha256:<exact original audio entry SHA256>}`. BeatSaver source matching must not fall back to duration alone.
- Preserve the ORIGINAL `edits.leadSeconds` and `edits.gainDb`, `encode = {codec:"vorbis",quality:6,container:"ogg"}`, `songFilename`, source duration and aligned musical analysis. Never clear remaining edits merely to satisfy the old server-final consumer.
- Keep published version hash, archive SHA256 and audio-entry SHA256 distinct. Reject a changed source rather than attaching a new song to old charts. The bounded source association is refreshed only after a real archive verification, not each metadata hit.

The browser fetches the exact source ZIP, verifies its digest, extracts/verifies the declared audio, then uses Content's `renderGeneratedSong({bundle,audio,decode,encodeVorbis})` and `exportConvertedPackages({bundle,song})`. Supply actual supported browser decoder/encoder implementations; the no-edits Vorbis shortcut alone is not sufficient. Existing SDK export validates original selected bindings first, binds the actual rendered audio hash, recomputes real native package hashes and updates selected bindings. Do not fake hashes or availability flags. Package IDs, charts and aligned timing stay tied to the accepted generation.

Current SDK hard-clips gained PCM at0.891; its own comment says this differs from bsgen's look-ahead limiter. Content must resolve/test the agreed render behavior before paired acceptance, rather than silently claiming byte-identical server audio. Lead/gain must be applied exactly once. Encoding can yield different Ogg bytes; native export must bind the bytes actually produced, not reuse a server rendition's hash.

## Backend migration duties

1. Recover the immutable original source manifest from raw charts for legacy ready records. The current delivered bundle's zero-edits/final-audio manifest is not enough. Associate a real Published version only after its archive digest matches.
2. Publish the source manifest with converted charts without model regeneration or producer relabeling. Preserve accepted chart/generation identities. If a delivery representation changes, publish its true bytes/hash through the existing delivery update mechanism; do not overwrite an old hash with new bytes.
3. Route BeatSaver around `finalAudio.ensure`/audio persistence at EVERY publisher: API lazy reads, normal worker, Spark and CPU derivatives. `/audio` must not return old S3 URLs or recreate BeatSaver audio after cutover; use the existing clear unsupported-delivery error contract. No AeroBeat audio proxy or mirror.
4. Strip audio and cover bytes from newly published BeatSaver raw outputs; preserve required generated chart/manifest data and test reconversion without cover files. Converted bundles must contain no inline media payloads. Keep cover URL metadata or let the browser use the matching BeatSaver ZIP; do not persist cover bytes.
5. Do not touch paying uploads or YouTube by a broad shared-prefix cleanup. After separately authorized cutover, inventory/classify existing public BeatSaver objects and remove only confirmed BeatSaver audio/cover payloads. Unknown/orphan objects require classification; the sample above is not a deletion list. No live cleanup is authorized by this handoff.

## Root/Content migration duties and acceptance

- Replace Root's current serverDelivered/zero-edits-only BeatSaver gate with the verified source path. Keep private upload/My Music handling unchanged. Preserve the current conditional recipe: ordinary Flow/Boxing off/off omits selection; Mixed/turning/knees sends the exact selected-v1 DTO.
- Reuse the current BeatSaver client/provider for browser ZIP acquisition; do not add an API proxy. Keep the normal cached-ready and unprepared-long-tail user entry paths. No injected saved job or test-only playback route.
- Exercise an existing ordinary analyzed base and two selected families through actual paired Root prepare/play. Verify no extra model/enqueue/launcher on ready hits, requested features/availability, native import and audio/chart alignment with nonzero lead and gain. Test missing source, wrong ZIP/audio and provider/removal denial truthfully.
- Exercise an unprepared normal request, plus unchanged paying-upload save/play/delete isolation. Prove all BeatSaver publishers emit charts/metadata only and `/audio` cannot repopulate audio. Inspect raw and converted bytes, not just MIME or filenames.
- C4 coordinates paired backend/SDK/Root release, existing-worker drain, real browser/headset checks and later cleanup. Frozen R18 cannot consume this source contract as-is. Bulk pre-baking stays held until the paired migration is accepted; Phase2A unit/build success is not that acceptance.

## Source references

Service `src/pipeline/manifest.js:116–170` (current song-only strip and immutable source manifest); `src/pipeline/generate.js` and `delivered-audio.js` (current final-audio calls). Content `src/generated-assembly.js:88–109,183–191,202–250` (render/export and real hash rebinding). Root `src/integration/api-content.js:380–424` (current server-final-only path), `app.js:100–110` and `run-recipe.js:12–35` (conditional selector). Parent plan `.plans/2026-12-10-beatsaver-spark-prebake.md`; current cache source checkpoint `a02693657f10b191f564e803a68f087d50fc558d`.
