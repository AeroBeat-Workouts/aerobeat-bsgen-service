# Focused knee-hook QA — GO for SOURCE slice

Bead: aerobeat-web-assembly-bz8n9. Owning completed plan: `.plans/archive/2026-12-04-knee-planner-generator-integration.md`. Parent alone owns aqda6 closure.

Reviewed product07bf9e90dfe550c9d5c8507e96c9046f311c321a against f17f349, handed off at b47449a9040c55f3fa5d4610c3b5089a7fe4e03b. Actual checkout bce164d0845ebcefc93c5173f0597a057e8d5a36 adds only unrelated DMCA documentation. No source edits, deployment or default activation. Screenshot N/A: backend data export, not a playable build/publication.

## Checks actually run (December4)

- `npm run check` — PASS399/399, including `test/musical-knee-hook.test.js`, `test/musical-pipeline.test.js` and `test/identity.test.js`; log `.tmp/bz8n9-check.log`.
- `node .tmp/aqda6-frozen/authoring/scripts/validate-musical-variant-planner.js`, `validate-musical-knee-planner.js`, `validate-musical-variant-annotations.js`, `validate-musical-knee-annotations.js`, `validate-musical-variant-export.js` (each with the same directory prefix), then `node .tmp/aqda6-frozen/content/scripts/validate-musical-transport-integration.js` — all PASS, including163 malformed cases, v1 byte identity, strict v2, audio/hash rebinding, reload/clear.
- Independently compared every archived file byte-for-byte against the owning plan's six exact Git pins: authoring121, content45, contracts81, hash16, vendor49, analyzer127 files. All match. Public package links and each snapshot's node_modules resolve exclusively through `.tmp/aqda6-frozen`; no live sibling fallback. Directional df569f5 is an ancestor of frozen dcdc470 (checked in authoring repo).
- Directly imported historical f17f349 identity implementation via `git show` and compared normal default and nondefault recipes with current implementation. Generator, intermediate (queue deduplication), converter and chart hashes are EXACTLY equal, not just default-null assertions. Default fixture generator=`24d829547a89b408ac95ee4f6d69586421147277c64d20f230ed9a23e928683d`, intermediate=`8635a261d307d2dcf7d23e2a72fa18f1913204e413810b044d7eac155b134723`, chart=`5149d8de3ff989d8dda6c22ef896b1de039b63cb09fe8c9a9ff6b60c20cd0095` (version1.5.3, weights64×a, provider beatsaver/304ea, digest64×b, converter1.0.0/profile p/modes flow+boxing). Normalized metadata adds explicit musicalAnalysisVersion:null; historical fields and identity bytes remain exact, musicalVariants absent. Existing queue dedup code is unchanged.
- `git diff --check` — PASS. No affected HTTP parser, queue-store or conversion source changes outside the stated integration; HTTP cannot select musical configuration.

## One fresh actual producer → closed strict consumer run

From service root, exact owning-plan command with a new QA output directory:

```sh
node scripts/check-musical-export.js \
  ../.backend2-musical/.tmp/retained-304ea-input/original.ogg \
  ../.backend2-musical/.tmp/retained-304ea-input/retained-charts-cover.zip \
  .tmp/aqda6-frozen/analyzer \
  /home/derrick/.dsh/projects/aerobeat/.backend2-musical/.venv/bin/python \
  .tmp/aqda6-frozen/vendor .tmp/bz8n9-fresh-304ea-qa 0.3 \
  ../.backend2-musical/.tmp/retained-304ea-export-final/audio-manifest.json \
  .tmp/aqda6-v2-selection.json
```

PASS, exit0; log `.tmp/bz8n9-fresh-304ea-qa.log`. Fresh output `.tmp/bz8n9-fresh-304ea-qa/`: summary.json, converted.json, audio-manifest.json, musical-variants.json, Easy/Normal/Hard/Expert/ExpertPlus.aeropkg and QA-only qa-omission-diagnostics.json. Actual events are original-PCM-analysis then existing-archive-replay-NOT-model-inference. Five final strict v6 packages with AEROPKG1 metadata v2 load/reload through the closed consumer, preserving ordinary charts and matching archive audio bytes. Cache response is byte-identical.284 aligned points, lead0.3s once,12sections/4drops, five root bindings/20charts,12,585 reservations. No downloads, new audio/model inference, hardware/browser/auth or public actions.

## Why actual zero cuts/knees is correct

Read fresh raw summary/events/analysis and checked actual candidate windows against complete reservations without changing charts/configuration. Diagnostics artifact contains evidence/reasons and conflict examples, not just density counts.

- All four drops have nonzero strength/confidence and actual acoustic evidence (bass-power/onset increase and sustained-energy/build release). Contact times are2300,16300,72300,197300ms. First preparation begins−900ms, outside song. Remaining full windows [13100,17100], [69100,73100], [194100,198100] overlap left/both/right reservations respectively223/255/221,333/378/326,123/144/124 times. Thus every requested hand profile safely omits all knees.
- Source-start section is excluded; equal-time section/drop opportunities deduplicate. Eleven directional candidates have all205 allowable quarter-beat grid points blocked by ordinary activity. Final candidate258800ms exceeds authored259000ms endpoint minus500ms recovery. Zero cuts occurs BEFORE finish-forward cycle truncation, not because the analyzer failed or only an incomplete cycle existed.

## Boundary verdict and remaining gaps

GO: trusted explicit analysis1.0.0 + selection2.0.0 requires complete durations/profiles; existing public planner is reused. Full four phases reserve T−3200..T+800 for involved hands across ALL bound charts/variants/difficulties; global activity/transitions reserve both. Contact is not moved/snapped; ordinary notes remain unchanged; no leg fallback/new endpoint/cache/UI. Passing synthetic positives cover all profiles, same Seated timing, other-chart and recovery-only conflicts, tuning, complete4/12 cycles and strict preduration even with zero recovery. V1 and strict v6/audio binding remain intact.

Actual304ea is NEGATIVE/safe-omission evidence only, not positive music knees/turns, acoustic-quality, physical reach/tuning or installed/release acceptance. Paired-client hold remains; NO more playable work before Derrick DESIGN look approval. No in-scope likely bug found. Concrete inherited complexity: tuning changes generation identity and can require regeneration; conversion-only tuning would be cheaper but needs existing queue result-selection semantics fixed first. Keep accepted mechanism, no second cache or speculative gate.

Only this QA note is intended for commit/push. Foreign DMCA documentation and existing .tmp are preserved. Parent receives the pushed commit and owns aqda6 disposition.
