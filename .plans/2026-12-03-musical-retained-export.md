# Retained generated chart export check

Owner Backend Lead2. Source implementation be80e5a, handoff2167ba5; pure analyzer261aef3. Source checks352/352 passed. Actual local boundary check passed at18:08 ET. Final runner exited0 using real CPU analysis, genuine intake, conversion, stripped chart storage and cache readback. It is retained archive replay, not new model inference. No new model inference, deploy or installed acceptance.

## Result

The matched original decoded at44,100Hz,11,523,550 samples,261.3049886621315 seconds. The pure analyzer produced12 sections and4 drops. All284 annotated points preserve sourceSeconds and have chartSeconds=sourceSeconds+0.3 exactly once; beat remains null. First drop source2.0→chart2.3. All five retained generated difficulties passed real intake and conversion. The raw and converted manifests agree; stored raw charts contain no audio master. Repeating the same request is a cache hit with identical bytes and no second analysis.

Final artifacts are private local diagnostics under .tmp/retained-304ea-export-final/: audio-manifest.json, converted.json and summary.json. Execution log is /tmp/backend2-musical-retained-export-final.log. Only the runner and this documentation are committed, never original audio or reconstructed archives. The optional historical-manifest argument preserves the real map/archive identity and historical lead; the default remains explicitly controlled replay. The runner reconstructs its compute response from retained charts, so this proves analyzer→service export integration, not a fresh model run, live API, or installed client result. Consumer71 received the actual baked manifest path. Deployment6364 must supply the pinned pure module and NumPy/SoundFile in its worker environment before enabling new default recipes.

## Inputs

6364/C19 supplied existing304ea original archive and matching retained generated chart files. The full archive SHA256 is36a2183ab3b978dc7e10054f9b655f893f881eceb8efbea57f52bf685be47a7a, matching the existing generated manifest. Original entry song.egg, historical lead0.3s. Audio is private test material, never committed or published. Original and generated inputs copied/read only; old stored charts never relabeled.

Local Python3.12.3 isolated .venv with numpy2.4.6 and soundfile0.14.0 avoids another fleet window. Existing Spark-b window17:30–17:40 was never used: worker launched zero remote commands; claim released17:43:24 after parent turn gap. Independent ps checks showed no related processes. No further Spark claim needed for local CPU work.

## Diagnostic: first boundary attempt

Observed failure: `ServiceError: generated package failed acceptance: intake probe failed: spawn node ENOENT` from generate.js113. Expected: real intake subprocess reads retained chart archive, then converter exports original analysis with historical lead exactly once.

Execution: runner check-musical-export.js → real pipeline.generate → actual original PCM analyzer → archive replay adapter → createAeroBeatGate.inspect → execFile(node, script, cwd=vendorRepoPath). The supplied nonexistent path aerobeat-vendor-bs-intake was used as child cwd. Node itself exists (runner used Node22.22.3). The actual inspection entrypoint is aerobeat-web-vendor-beatsaver/scripts/e2e-inspect.mjs. This makes incorrect cwd the leading cause, not malformed music/chart input. Alternative missing node executable is contradicted by the parent command but child PATH remains theoretically testable; malformed chart errors would occur after successful spawn, so do not explain this error.

Previous fixes: none; one failed execution, no product-code edits. Unknown: whether the genuine retained chart content passes current intake. Minimal reproduction: spawn node with nonexistent cwd. Verification: rerun identical source/input with real existing vendor root and fresh output directory; this distinguishes spawn setup from intake content failures. Recommended fix: correct invocation path only; preserve real intake gate and all product code.

Problem: retained export validation invocation
Observed symptom: spawn node ENOENT
Root cause: nonexistent vendor cwd supplied by parent
Evidence: actual gate cwd setting, discovered e2e-inspect entrypoint
Failed approaches: first invocation only
Corrective action: use owning aerobeat-web-vendor-beatsaver
Verification test: same real analyzer and matched retained archive with fresh output directory
Related components: check-musical-export.js, beatsaver-gate.js, generate.js
Remaining uncertainty: current intake acceptance and final export result

## Diagnostic: retained raw chart envelope is incomplete

Correct vendor invocation reaches genuine intake, proving cwd diagnosis. New exact failure: `Info.dat cover path is absent from archive`. Execution now reaches e2e-inspect; generated Info.dat references cover.jpg, but retained chart storage has only chart/Info/manifest files. The matching original archive contains cover.png. This is expected stripped storage, not malformed analysis. No product-code edits or gate changes are warranted. Alternatives (audio analysis crash, wrong input identity) are contradicted by reaching cover validation and matching full archive digest. Unknown: whether any later chart condition fails. Minimal reproduction: intake on retained chart zip with no referenced image. Verification/fix: reconstruct the intake envelope only with the matching original cover converted PNG→JPEG under its referenced filename, preserving chart JSON and historical manifest; rerun genuine gate/export in a fresh directory. This is not claimed as an unmodified historical generated archive or new inference.
