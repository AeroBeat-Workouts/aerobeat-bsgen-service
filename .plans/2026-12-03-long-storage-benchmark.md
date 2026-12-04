# Long private recording storage-pipeline benchmark

Status: running actual sequential storage benchmark; parent freeze released22:58 ET.
Owner: Backend2 pose-fixture worker. Assembly Bead: aerobeat-web-assembly-7qhs6.4.
Parent: .backend2-integration/.plans/2026-12-03-recording-processor.md.

## Current decision and next check

Parent released service09a8f0300813343dbbcf40c629560925dfc253c3, vendor842f91160342a1ce7149ad42b61a403eac7fc076 and actual image sha256:4a69974fcac6798031f10f6a6bcb47bdfd900d97c25a09e2d2bc71909126c791 after the small split-phase S3 smoke passed. Worker3 released only vendor ops/recording-worker/test-storage-cli.mjs; its benchmark knobs are now pushed2efe3cf. Product source and Dockerfile remain frozen. Initial managed job bash-27 exited before emulator startup because service HEAD gained a documentation-only descendantb53af69; the runner now verifies src/scripts match the frozen pin instead of requiring identical HEAD. Actual managed run bash-29 began23:02 ET, one-view then two-view; no duplicate CPU work.

Reuse vendor ops/recording-worker/test-storage-cli.mjs and its actual recording-domain/S3 adapter/container CLI flow. No alternate analyzer, fake model, internal-state event injection, source substitutions, copied harness or parallel test framework. Parent chose small actual local-test harness knobs. Do not edit the vendor file until Worker3 explicitly releases it after its adaptive small S3 smoke and the parent transfers single-file ownership. Preserve Worker3's new CPU assertions. Then add --views, --dense-hit-step-ms, --container-memory and --timeout-ms alongside existing input/image parameters, retaining current defaults. These are test-only flags, not public API or production operator settings. Worker3 retains image/CLI/domain ownership. Existing harness currently supports only a single front camera, sparse hits,1GiB container memory and180s timeout.

## Approved execution

1. Prepare resource wrapper and argument checks; record frozen tuple when supplied.
2. Use existing ignored742910648-byte repeated1800.067s clip derived from the one explicitly approved project test asset. Do not download or publish media. Same clip for two declared views is explicitly not independent two-camera or form-accuracy proof.
3. One managed tracked job runs one declared view, then two declared views sequentially. No overlapping analysis jobs. Actual local S3Mock endpoint must be owned on a free port, never Worker3's19091. Stop owned emulator afterward.
4. Root20:47 scope revision: existing kind:finalize only assembles, probes and publishes playable video, with NO model; new kind:analyze reads that assembled private video and runs the model. Cleanup is unchanged. Final packaging has empty ENTRYPOINT and default CMD for the Node CLI. Wait for Worker3's final split source/image and explicit harness release; do not adapt an obsolete combined workflow.
5. Profile each phase separately: finalize1vCPU/2GiB; analyze2vCPU/4GiB, memory-swap4g, trusted3600000ms timeout. Writable scratch must fit at least742MB per active view and assembly overhead; do not reuse the old512MiB tmpfs. Model jobs run sequentially. Record per-phase wall/resources, per-view sums and two-view total, as well as full storage-pipeline elapsed time. Assembly/playback must remain available independently of model admission; the monthly$10 applies ONLY to model jobs.
6. Partition into approximately one-second-equivalent physical byte chunks, not three giant chunks. Report the actual partition/count/bytes and explicit local limits. Trusted production profile is4GiB AGGREGATE,8MiB per chunk,8192 chunks PER VIEW; do not silently change product capacity. Synthetic dense100ms hit spacing spans the whole1800.067s clip through normal controller end.scoredHitTimesMs. Finalize has pauses:[] because this replay is continuous.
7. Exercise actual ingest clock mapping, S3 assembly, conditional publication, playable video before model completion, actual model analysis, byte-identical playback and deletion. Capture per-view/two-view samples, decoded frames, interval end, coverage and stop reason. A model run exceeding the5-minute PUT TTL may legitimately finish without nextCleanupAtMs; do not require a future hint after expiry. Distinguish child RSS from actual cgroup peak. Cached image/no host flush is not cloud cold-start evidence.
8. Collect all jobs, remove only owned transient emulator/container work, commit/push owned source/docs and record measured results. No real cloud pricing or cost-guard proof claims; runtime owner6364 owns the monthly$10 model proposal and paid launch. Video finalization remains independently available.

## Documentation and validation

Update the existing private-video benchmark docs with the frozen tuple, exact commands and actual evidence. New scripts get syntax/argument checks; use the real small S3 check supplied by the owner before long execution. Do not report earlier direct-Python timings as this storage-pipeline measurement.

Prepared: scripts/measure-recording-cli.py records actual CLI wall/CPU, Linux RUSAGE_CHILDREN high-water RSS and cgroup memory.peak without logging media, identities, environment or arguments. It passes original stdin/stdout/stderr through. scripts/run-long-storage-benchmark.sh owns the one sequential managed job and cleanup trap. S3Mock is owned on19192:9191 with its primary single-request worker. Results/logs stay ignored under .tmp/long-storage. Syntax/diff/protocol checks passed; actual execution results pending.
