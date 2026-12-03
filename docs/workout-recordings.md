# Private workout recordings: local control contract

This is a bounded server control slice, not a deployed Form Tips feature. All control routes require current account authentication and ownership. `createApi({recordings})` enables them. If a Friends age service is configured, its age eligibility applies. Current stored tier is consulted via `tiers.getTier` when configured. Production must provide that authoritative identity/tier/age composition.

Exactly three retained workouts are visible. One active setup/reservation is separate from those three slots. Old content remains playable while its replacement uploads. Only the last expected view finalization (or explicit removal of a failed view after another view finalizes) commits replacement. New bytes must already be stored and inspected as a silent video. Old playback is then revoked and old objects queued for deletion. Failed uploads do not replace old slots. List order is retention/commit order, oldest first.

## Frozen JSON shapes

Prefix `/v1/workout-recordings`. All successful control responses currently use HTTP200. Errors use existing `{code,message,retryable}` taxonomy. No media appears in JSON. Fields shown with `?` are optional. IDs are opaque strings.

- `GET /`: `{limit:3,slots:Feedback[],reservation:Command|null,limits:Limits}`. No fourth browseable retained slot.
- `POST /sessions {requestId}`: create or join active setup, returns `Command & {limits?:Limits}`. Repeating a create request cannot resurrect a deleted or replaced session. Pro required.
- `POST /sessions/:id/devices {role:'front'|'side'|'player',consentVersion:1,ready?:boolean}`: returns `Command & {deviceId}`. Version1 affirms private silent recording and automated analysis consent in the approved UI. Browser permission alone is insufficient. One front and one side camera maximum; up to eight registrations including removed devices/player entries. Pro required.
- `POST /sessions/:id/devices/:deviceId/heartbeat {ready:boolean,paused?:boolean,version?,localTimeMs?,recordingState?}`: `Command & {deviceId}`. Only the controlling device that won start may supply paused. A camera device that won start is also the controlling player. Before startAtMs or after end, a pause/resume request returns409 input_stale without mutation. Noncontroller supplying paused returns409; nonboolean returns400. At/after startAtMs, true changes scheduled/recording to paused, false changes scheduled/paused to recording. Actual state changes increment version; repeating the current paused value is a no-op if readiness is unchanged. Other camera heartbeats omit paused and observe the versioned state. Extra timing fields are advisory, not a measurement claim. Caps are unchanged; no new route.
- `DELETE /sessions/:id/devices/:deviceId`: `Command`; explicit missing-view abandonment. A disappeared second camera may be removed to commit a valid first view. Feedback polling/sweep also abandons a missing view after the configurable finalization grace period, preserving a valid first view. No automatic reconnect/resume.
- `POST /sessions/:id/start {requestId,deviceId,playlistId,fullPlaylist:true,queue:unknown[]}`: `Command`. Atomically claims controlling player and reserves oldest slot. All registered cameras must be ready with fresh heartbeats. **Client controller must include deviceId on start and end; older controller omitted it.** Queue is bounded to200 items and identifies whole-playlist intent; it is not stored as trusted media facts. Pro required.
- `POST /sessions/:id/end {requestId,deviceId,reason:'complete'|'early_end'|'camera_failure',markers?:[{type:'song'|'pause'|'resume'|'end',atMs:number}]}`: `Command`. Only winning controller. End is terminal; start retries return current ended command, never restart. No completed-song minimum.
- `POST /sessions/:id/devices/:deviceId/chunks {index,byteSize,mimeType,elapsedMs}`: `{index,objectRef,uploadUrl,expiresAt}`. `index` starts at0. Repeating the same declaration preserves objectRef and renews PUT URL; changed metadata conflicts. Exact bytes are sent directly by binary PUT, not JSON/base64. Accepted MIME is video/webm or video/mp4 with optional codecs. Actual content is inspected later; declared MIME does not prove silent video.
- `POST /sessions/:id/devices/:deviceId/finalize {chunks:[{index,objectRef,byteSize,elapsedMs}],mimeType,elapsedMs,actualStartMs,actualEndMs,clockUncertaintyMs,pauses?:[{startMs,endMs}],partial?:boolean,reason?,scheduledStartMs?,clockOffsetMs?}`: `Feedback`. Requires end first, complete contiguous ordered manifest and stored parts. Exact payload retry is idempotent; changed payload conflicts. Chunks are fragments of ONE continuous MediaRecorder container. They are concatenated in sequence before probing, never treated as standalone videos.
- `GET /:id`: `Feedback`.
- `GET /:id/playback?view=front|side`: `{url,expiresAt,mimeType,offsetMs,alignment}`. Owned finalized view only; works after downgrade. URL is a private five-minute capability in the local adapter. Do not log it.
- `DELETE /:id`: `{deleted:true,state:'deleted'}`. Idempotent even when absent; revokes issued capabilities, removes retained metadata/timing and schedules bytes for cleanup. This means access revoked, not certified backup erasure.

`Command = {sessionId,state:'ready'|'scheduled'|'recording'|'paused'|'ended',version,serverTimeMs,startAtMs?,stopAtMs?,reason?,replacesId:string|null,reservedSlot:string|null,cameras:[{deviceId,role:'front'|'side',ready:boolean}]}`. Times and expiresAt are epoch milliseconds, except media elapsedMs/offsetMs/durationMs which are relative milliseconds. Client should not interpret scheduled as permission to ignore its own recording-start acknowledgment checks.

`Feedback = {id,sessionId,state:'uploading'|'partial',createdAt,durationSec,cameraCount,views:[{view,state:'complete'|'partial'|'missing'|'uploading',offsetMs:number|null,alignment:'unknown'|'approximate'|'independent_only'}],analysis:{status:'unavailable',reason:'analysis_worker_not_configured',version:null,observations:[],pointer:null},comparisons:[],retryable:boolean}`. `partial` means video saved but approved analysis is unavailable. It is NEVER ready analysis, a score or invented improvement. Current clock fields are reported by devices, not calibrated3D. More than100ms uncertainty suppresses even cross-view alignment claims. No prior-workout comparison is fabricated.

## Conservative operational caps, not approved product limits

Server settings use `recordings.<field>`. Only positive safe integers override defaults. Caps are frozen per session at creation, and returned to the client:

| Field | Default |
|---|---:|
| maxChunkBytes | 8MiB |
| maxSessionBytes (all cameras combined) | 128MiB |
| maxChunks (per view) | 2048 |
| maxDurationMs | 3600000 (1hour) |
| heartbeatMs | 15000 |
| uploadWindowMs | 86400000 (24hours) |
| startDelayMs | 3000 |
| finalizationGraceMs | 600000 (10minutes) |

These intentionally conservative local safety caps need product/API-owner review before launch. The existing client provisional7200chunks/2hour limits must adapt to server limits. Local assembly uses O(total session bytes) memory and serializes media operations. ffprobe has30second timeout/32MiB output cap; missing executable, unsupported media or audio-containing video fails finalization without losing old slots. The local capability handler must receive binary Uint8Array PUTs, preserve exact content type and enforce an HTTP body cap before buffering.

## Storage/media seams and next executable integration

`createLocalWorkoutRecordingStore({root})` stores one `workout-recordings.json` snapshot using temp-write/rename and shared process serialization across store instances. `read(athlete)` returns `{sessions:{},slots:[],requests:{},cleanup:[]}`. `transact(athlete,async state=>result)` publishes all control/retention changes together or none. Corrupt data fails closed. This is NOT a cross-process lock or DynamoDB adapter.

`createLocalWorkoutRecordingMedia({blobs,origin,ffprobe?,now?})` reuses existing BlobStore. Methods: `presignPut(key,bytes,mimeType)`, `presignGet(key,mimeType)`, `assemble({keys,key,mimeType,maxDurationMs}) -> {bytes,durationMs}`, `revoke(key)` synchronously denies existing local capabilities, `delete(key)` revokes then deletes. `handle(ApiRequest)` returns a response or null for separate `/local-workout-media/:opaqueCapability` binary requests. Route this ONLY in local/test composition, before authenticated control routing; capabilities authorize bytes, device IDs never do. Process restart invalidates all issued URLs. ffprobe validates actual video/no audio and duration (packet timestamps handle live WebM without duration headers). This is real local media inspection, not server pose analysis.

Parent's next step: implement the same atomic athlete transaction in production storage, private upload and playback adapter with immediate revocation, and wire `recordings` into existing Lambda composition. Do not simply use a public bucket or a long-lived direct URL. Account deletion must call `recordings.forget(athlete)` before removing identity; under13 correction in the existing handler already invokes it. Friends-only data reset deliberately does NOT delete private workout videos.

`sweep(athlete)` uses persisted cleanup intents, retries failed physical deletion, and discards expired unfinished sessions without touching previous retained slots. Feedback/list/create/finalize/delete trigger it locally. After end plus finalizationGraceMs, a view with neither recent heartbeat nor chunk declaration is marked missing. At least one finalized view is required to commit; still-active uploads retain their grace. Camera pages should continue heartbeat while draining uploads. Existing operational job scheduler must call it for abandoned accounts within the proposed24hour target; no new timer/server/queue was started by this patch. Production must also reconcile objects written before a failed snapshot commit and document actual backup lifetime. Local files have no backup facility in this adapter; production backup erasure cannot be promised.

Remaining approved gaps: production atomic store/media wiring; scheduled orphan/abandoned cleanup; robust start acknowledgments/missing-view timeout UI; server CPU decode/pose/model worker and comparable-workout measurements; actual built client adaptation and deployed/installed checks. No worker job is falsely queued when none can consume it. No AWS, deploy, IAM, SES, paid AI or customer media is authorized here.
