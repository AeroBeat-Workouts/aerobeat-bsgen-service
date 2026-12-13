# Cold BeatSaver failure — diagnostic checkpoint

Owning Bead: aerobeat-web-assembly-v1hzl. Parent plan: 2026-12-11-quest-playtest-regressions.md. C4 migration stop: no new cloud actions; checkpoint and collect by23:48ET. No generation was replayed and no product code changed.

## December 12 — exact lookup unresolved

Root467 confirmed no saved response, job ID, intermediate key or confirmed device time zone. Read-only review by 2d8556d8 found no title/time lookup. Requeue preserves the original enqueue time and attempt count but clears the last error. The displayed time is a client observation, not a unique request key. No row can safely be attributed to these attempts. No scan or replay was performed. Resume with an exact job ID or retained response; inspect only that work item before choosing a fix.

## Exact observed failure

C4 relays Derrick's actual Quest2 report at23:30ET: cold generation for the first BeatSaver search result for “Linkin Park” failed twice. The literal error, selected map/version, HTTP response and queued request ID have not been supplied. Root467 says it has no retained human session trace; its existing read-only screenshot child is retrieving the newest device images. Do not assume the first search result observed later is the same map.

## Existing screenshot handoff received at23:42ET

Root's child viewed the existing Quest screenshot and saved /tmp/lead467-quest2-2330/readout.md; Backend2 read that report. File com.oculus.browser-20261211-223232.jpg shows “Song 1 of 1 · What I've Done”, duration3:27, “Server conversion pending”, “Last seen: queued ·22:32:07” and Check/Skip song/Cancel controls. Filename and displayed time zones are unknown. It shows PENDING/QUEUED, not a confirmed backend error, HTTP500, failed job or retry outcome. The later read-only screenshot listing had no23:30image and no map/request/build identity. Do not treat a later first-search result as the same exact map.

This corrects the initial evidence interpretation: C4's report of two failures remains the human symptom, while the only recovered image supports an unresolved queued state. It does not identify a thrown server exception. Root stopped and deleted its separate synthetic paid test actor before migration; that test is unrelated to this human request. Current served public identity209b2375/UI0a46038/entryintegration-TrqUy9Wl.js at23:38 is not evidence of the human cached build.

## Expected behavior

The normal cold request should either return an existing compatible ready family or queue one owned generation and expose its actual completion/error. Diagnosis must distinguish provider/source errors, admission/compute failures, conversion/validation errors and client delivery failure. A failure label alone does not identify any one of these.

## Execution path

Frozen deployed source is .w4hsi-lane-held-535-service, live dc0ef66/preset1.2.3, not the current unreleased1.2.4 review branch. In src/pipeline/generate.js529–542, submit prepares the source and recipe, attempts cachedOrReconverted, then finds/enqueues work and returns state/jobId/chartKey. In processNext550–575, the worker claims work, resolves the provider, rejects a changed input digest, runs generation/conversion, and stores the actual exception message via queue.fail. GET /v1/requests/{id} in src/api/handler.js1130–1140 returns state/attempts and error only for failed work. jobStatus582–599 reads item.lastError; a selected request can also fail during deriveSelected or sourceAudio.ensure after base generation. API catch1147–1160 returns the error taxonomy; it does not log that caught response itself. errors.js76–97 preserves known code/message, otherwise produces internal500 with the exception message.

## Most likely root cause

Not established. No concrete error has yet been correlated with this map/request. Calling this a model, cache, source-audio or lane failure now would be a guess.

## Alternative hypotheses

Unranked without the response: provider lookup/archive/audio validation; cold admission or worker availability; generated chart conversion/strict validation; source-audio delivery; selected annotation derivation; client polling or timeout. The normal request and queue error paths above identify the records needed to separate them. None is confirmed by two user-visible failures alone.

## Why previous fixes failed

No repair has been attempted for this observed failure. Prior source-audio and lane fixes concern different demonstrated issues; their existence neither proves nor disproves this failure's cause. Do not replay an expensive request as a diagnostic shortcut.

## Unknowns and next evidence

Need literal screenshot error, exact BeatSaver map/version, client build, time, HTTP code/body and request/job ID if any. Root's screenshot handoff is the next existing step. After migration release and within C4's approved diagnostic scope, read the exact existing request row/lastError and bounded matching worker/API logs. Existing API log group /aws/lambda/aerobeat-api was located read-only before the no-cloud migration notice; no actual error logs were queried. A handled API exception may not appear in Lambda logs, so the literal response or durable queue error is important.

## Minimal reproduction and proposed verification

Do not trigger new generation. Recover the already-failed request and its existing immutable source/output where available. Match the displayed error to queue.lastError or the actual HTTP taxonomy. If the failure is conversion/annotation validation, reproduce locally against that genuine retained raw output using the exact deployed producer. If admission/provider/worker failure, inspect the matching existing state/log rather than inventing chart fixtures.

## Recommended fix

None yet. Choose the smallest repair only after the actual failing boundary is identified. Preserve current live code/config and warm ordinary/selected families. Any new generation or rollout needs separate scope.

## Debugging record

Problem: Two reported cold BeatSaver failures.
Observed symptom: First Linkin Park search result failed twice on Quest2; literal error pending.
Root cause: Unknown; no correlated request or response yet.
Evidence: C4 report; deployed submit/worker/status/error paths inspected.
Failed approaches: None; no retry or speculative repair.
Corrective action: Recover existing screenshot/request, then inspect exact stored error after migration release.
Verification test: Match actual error to failing boundary and reproduce locally with genuine output if applicable.
Related files/components: generate.js529–599; api/handler.js1130–1160; domain/errors.js76–97; Root467 screenshot handoff.
Remaining uncertainty: Map/version, request ID, actual response, worker state, client build.
