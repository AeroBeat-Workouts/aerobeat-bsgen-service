# Private recording CPU processor

## Goal and ownership

Complete the approved recording API with a real asynchronous assembly/analysis worker. Backend Lead2 owns service code, ordinary workers own source-only S3 storage and portable CPU image packaging. Runtime owner6364 confirms no CPU consumer exists today and will seek bounded cloud cost approval. Coordinator43415 approved source implementation; no new paid runtime, GPU queue, AWS launch or IAM change by this Lead.

Checkpoint before changes: integrated service8270f6d pushed review/backend2-integrated, containing achievements469, musicalbe80/f89, recordingd569/1416 and pose6dd/920 with handler cleanup conflicts resolved. Individual source suites pass; combined suite is next. Preserve old useful videos until new ordered-container assembly actually succeeds.

## Smallest implementation

1. Add an optional asynchronous dispatch seam to recording finalization. Without a configured real consumer, preserve existing local inline media validation and explicit analysis_worker_not_configured. Never advertise queued analysis merely because source exists.
2. Configured asynchronous finalization validates and persists the ordered manifest, then dispatches an athlete/session/device job. A failed dispatch remains retryable and must not replace old slots. Raw MediaRecorder fragments are NOT independent analysis clips.
3. The worker claims the owned pending finalization, assembles and inspects one continuous silent container, runs the real CPU pose analyzer and conditionally publishes actual feedback. Deletion/replacement during processing prevents publication and removes its unretained output. Do not make the HTTP Lambda decode a whole workout.
4. S3 adapter streams media and conditionally updates one athlete JSON snapshot; worst-case chunk metadata exceeds DynamoDB's400KiB item cap. Use existing bucket/private object mechanisms. Final playback keys never receive public PUT URLs. Physical final-object deletion revokes existing GET access; unexpired staging PUT URLs may create orphan chunks and need later cleanup.
5. Provide a portable CPU CLI/container and exact input contract. Runtime owner chooses approved Batch/Fargate or container Lambda/SQS after resource/cost review. No permanent worker or home Spark production dependency.
6. Validate real local API→binary upload→ordered assembly→actual model→feedback with generated silent synthetic video, plus relevant retention/deletion/retry checks and combined source build. Blank-video no-pose is genuine negative model evidence, not positive-person form acceptance. Positive synthetic-person and long-workout throughput remain explicit checks.

## Current result and resume point

Actual combined service check passed393/393, log /tmp/backend2-integrated-positive-check.log. This includes genuine HTTP chunk PUT, deferred finalization, worker assembly/ffprobe, actual CPU pose model and a second same-context workout yielding real scalar comparisons. Private output .tmp/positive-proof/http-feedback.json is the exact API DTO. The13.8s positive replay uses the existing project-owned CV fixture explicitly approved by Coordinator43415 at18:32 for internal proof; its AAC was removed and it was re-encoded as silent640px WebM. No source footage is committed, published or used for training. Prior blank MP4/streaming WebM tests remain genuine negative-model checks. HipDrop remains null without a confirmed standing baseline; output stays partial.

Worker storage source26ea662 and portable image23686445/9b874ac are ready. Actual nonroot/read-only/network-none Docker CPU smoke passed. Worker3 now owns source CLI/composition in .backend2-vendor-integrated, not deployment. Parent next: commit this393-case service slice; integrate final recording DTO2d6c1ab and ghostfd4b38f/90a4452/87ddd2b; preserve async/CAS changes through conflicts; rerun affected combined check. Track late staging PUT cleanup until URL expiry rather than claiming those grants are individually revoked. Ghost worker owns real-fixture-auth local QA and independent AWS composition.

Final recording contract integration now includes2d6 limits/recordingId and1e2 fragmented WebM proof. Source check394/394 passes with real positive HTTP→CPU feedback/context projections and a late-write cleanup regression. Remote cleanup retains a due-time intent through unrevocable staging PUT expiry; worker result nextCleanupAtMs tells the runtime when to schedule the existing cleanup job. Local capabilities remain immediately revocable. Source timing test replays the remote late-write semantics; real storage-backed container on loopback S3Mock also passed on priorf5ff source, and must be rebuilt with this final cleanup revision before handoff. Actual Feedback and list slots now expose comparisonContext or null, requested by form Lead for explicit cross-device selection.

## Product boundaries

Retain only three finalized workouts; old replacement stays until new media is durably inspected. Local128MiB cap is not the production whole-playlist allowance. CPU metrics are modest projected2D, with visibility/confidence and partial coverage; no medical, metric3D, m/s or fake ready result. Do not fabricate a comparable prior setup when stored metadata cannot establish it. Source image packaging and local builds are not deployed/installed acceptance. CORS, CSP, actual IAM and deployed private media origins remain6364.

## Documentation and finish

Update docs/workout-recordings.md with queued/processing states only when backed by configured consumer. Record actual command results, source pins and remaining runtime needs. Commit/push coherent service and vendor slices, hand to6364, update Bead ejzjm and Lead2 native recordings-api row. Do not close feature parentf0hw on local source evidence.
