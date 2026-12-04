# Long private recording storage-pipeline benchmark

Status: preparing; execution held for parent freeze.
Owner: Backend2 pose-fixture worker. Assembly Bead: aerobeat-web-assembly-7qhs6.4.
Parent: .backend2-integration/.plans/2026-12-03-recording-processor.md.

## Current decision and next check

Prepare only. Do not start long CPU until Backend Lead2 supplies a frozen service commit, vendor commit and immutable image after an actual small S3 smoke passes. Worker3 owns adaptive source/image; this worker owns only scripts/docs in .backend2-pose-fixture and ignored scratch. Existing mutable image tags are not freeze authority.

Reuse vendor ops/recording-worker/test-storage-cli.mjs and its actual recording-domain/S3 adapter/container CLI flow. No alternate analyzer, fake model, internal-state event injection, source substitutions, copied harness or parallel test framework. Parent chose small actual local-test harness knobs. Do not edit the vendor file until Worker3 explicitly releases it after its adaptive small S3 smoke and the parent transfers single-file ownership. Preserve Worker3's new CPU assertions. Then add --views, --dense-hit-step-ms, --container-memory and --timeout-ms alongside existing input/image parameters, retaining current defaults. These are test-only flags, not public API or production operator settings. Worker3 retains image/CLI/domain ownership. Existing harness currently supports only a single front camera, sparse hits,1GiB container memory and180s timeout.

## Approved execution

1. Prepare resource wrapper and argument checks; record frozen tuple when supplied.
2. Use existing ignored742910648-byte repeated1800.067s clip derived from the one explicitly approved project test asset. Do not download or publish media. Same clip for two declared views is explicitly not independent two-camera or form-accuracy proof.
3. One managed tracked job runs one declared view, then two declared views sequentially. No overlapping analysis jobs. Actual local S3Mock endpoint must be owned on a free port, never Worker3's19091. Stop owned emulator afterward.
4. Each actual one-shot CLI uses2CPU/4GiB, memory-swap4g and trusted3600000ms timeout. Local test limits may admit both views; no product capacity/default change. Synthetic dense100ms hit spacing spans the whole clip and goes through normal controller end.scoredHitTimesMs. Finalize has pauses:[] because this replay is continuous.
5. Exercise actual ingest clock mapping, model, S3 assembly, conditional commit, byte-identical playback and deletion. Measure total storage-pipeline wall and per-container wall, plus per-view and two-view summed samples/decoded/coverage/truncation/stop reasons. Distinguish child RSS from actual cgroup peak. Cached image/no host flush is not cloud cold-start evidence.
6. Collect all jobs, remove only owned transient emulator/container work, commit/push owned source/docs and record measured results. No real cloud pricing/cost guard claims; runtime owner6364 owns the monthly$10 proposal and paid launch.

## Documentation and validation

Update the existing private-video benchmark docs with the frozen tuple, exact commands and actual evidence. New scripts get syntax/argument checks; use the real small S3 check supplied by the owner before long execution. Do not report earlier direct-Python timings as this storage-pipeline measurement.

Prepared: scripts/measure-recording-cli.py records actual CLI wall/CPU, Linux RUSAGE_CHILDREN high-water RSS and cgroup memory.peak without logging media, identities, environment or arguments. It passes original stdin/stdout/stderr through. Long CPU has not started.
