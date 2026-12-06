# Winter Nights Boxing runtime diagnosis — h3dir

## Decision

**The observed frozen app's source flattens authored punch rows in BOTH judging and rendering. Guards are supported end to end; their actual absence remains unexplained without the selected song bytes/difficulty.** Do not conflate these two symptoms or patch build40.

This revision supersedes the initial current-source exploration committed at719d41c. The initial canonical assembly240a787 and newer gameplay89a5c28 are NOT the observed build. All causal citations below use immutable Git objects from the observed release closure, not mutable working files.

## Observed failure and limits

C4 reports physical Quest Boxing had no blocks and no varied punch heights in Winter Nights daily567→238a→16894→27306. Expected: authored guards remain visible/scored, and native authored punch tiers remain distinct at calibrated heights. This worker performed no browser/hardware rerun. Exact selected difficulty, package/hash/chartKey, game setup and per-song guard/row counts remain UNKNOWN. No actual-song artifact was supplied to this lane; no full ZIP/audio was downloaded.

Parent supplied Root's retained read-only diagnosis, `/home/derrick/.dsh/projects/aerobeat/aerobeat-web-assembly-menu-integration/.tmp/013-quest-238a-diagnosis.md`. It binds public40 source to assembly `faa0ffda`, not dirty014. Root observed a CURRENT238a API package404 at21:45; that does not establish the response/branch seen on Quest. Frozen guest logic does no pick POST, and API403/404/410/422 returns null for ordinary BeatSaver foreground import. There is no selected-v1 generation/poll path in this frozen app. Therefore selected-v1 cached packages alone cannot establish what this session played.

## Exact source closure inspected

Paths below relative to `/home/derrick/.dsh/projects/aerobeat/`. Immutable `faa0ffda:scripts/release-fingerprint.js` declares:

| Owner | Exact supplier commit |
|---|---|
| Assembly (`aerobeat-web-assembly-menu-integration`) | `faa0ffda` |
| Gameplay (`aerobeat-web-gameplay`, G) | `10b294c1784e412fa922813da5f52f4c01ee797f` |
| Content (`aerobeat-web-content`, C) | `8401eca1588839bc43afeb620bc60c3d51c51777` |
| Renderer (`aerobeat-web-renderer`, R) | `445e1d18801c522f1ce1a6e6ffc12d54ec23d0ba` |
| Authoring (`aerobeat-web-content-authoring`, A) | `8f345677b89e04b276f6f9d8bc0520463986a1d2` |
| Input | `77f52d3ae7f9fb8e0a7ef41cb0278b8b4548d9ba` |
| Contracts | `5b6e536edc0a3502beeb77d0b5f6bcab66aa8f1f` |
| BeatSaver vendor | `86f98830332253cf4fef596865e6e5deececeb8d` |
| Audio / hash | `0038445dcd6b5c32c2a512eeab08fe492dddf31d` / `60de87b9b1b54c852dae79feb1162a7bd8c04fe6` |

README responsibilities/rules were read; relevant frozen README sections were compared through Git objects. No checkout/branch/dependency/product file changed. Frozen objects were read with `git show` and line-numbered in memory. This is source evidence, not a new installed result.

## Execution path and producer fields

### 1. Import and Boxing selection

Root's frozen path: Assembly `src/index.js:1459–1471` native `importBeatSaverById` → pinned vendor acquire/inspect → `convertAcquired` → A `convertAllStandardAndPersist` → persisted per-difficulty package. Assembly `src/index.js:1922` passes guard spacing, optional repeated-guard replacement and knee chances among converter settings; these are import-time choices, not later runtime deletion.

A `src/converter.js:221–243,279–300,354–357` explains why **source simultaneous notes are NOT evidence of guards** in this version:

- Both source hands at once become one punch, never an automatic guard.
- `guardSourceNote` admits only single up-diagonal direction4/5 on middle/bottom source rows (`topLeftRow(cell)>=1`).
- Guard immediately after uppercut is changed to a punch; the12% running share cap can also change a guard candidate to a punch.
- Repeated-guard replacement and knee conversion occur before emission when selected; VR chart itself is no-knee.
- `emitGuard:564–569` emits literal `type:"guard"`, `guardTarget:{leftCell,rightCell,sourcePair,spacing}`, instantaneous checkpoint and timing/freshness fields; `guard_no_legal_pair` is an explicit drop. `chooseGuardPair:573–587` uses a fixed bottom-row guard pair with same-side columns and optional profile relocation constraints.
- Punch emission333–336 carries `spatialTarget.targetCell`; `targetRowFor:688` balances row-family punches over native rows (uppercuts0/1, other families0/1/2). Those are supported discrete authored tiers, not a free numeric Y alias.

These are rules, NOT counts for Winter Nights. Producer sibling owns actual source/final counts and drop reasons.

Frozen Assembly `src/gameplay-mode-selection.js:62–65`: `preferredBoxingColliderVariant(variants,kneeStrikesEnabled,xr)` chooses `boxing_collider_vr_v1` for XR, falling back only to existing `boxing_collider_v1` if VR is absent; it does NOT pick webcam knee for XR. `src/index.js:736–742` explicitly invokes that XR choice at Start and retains requested modifiers. `rendererPresentationForVariant:85–90` maps all three collider rulesets, including VR, to `boxing_collider`. The older canonical selector's missing VR entry is NOT this release's behavior.

C `timelineFor`, `src/content-runtime.js:726–740`, maps every selected beat to version3 resolved envelope with unchanged `authoredBeat`, selected `chartId/variantId`, `eventId`, and `centerTimestampMs=beatToTimelineMs(beat.start)`. Intervals get mapped start/end. No guard/height filtering occurs here.

C `composeRuntimeVariant`, `src/package-content.js:246–265`, removes squats for `no_squats`, weaves for `no_weaves`, Flow obstacles for `no_obstacles`; punch modifiers attach only to punch types. None removes ordinary guards or rewrites punch rows. `rejectLegacyCrossedGuards:721–734` rejects crossed types/flags/modifiers or reversed hand columns for the PACKAGE; it does not silently delete a valid guard.

Assembly `src/index.js:2052–2057` configures only events matching selected variant/chart. If no events match it passes through for strict rejection instead of silently configuring empty content.

### 2. Native schedule retains fields or rejects invalid ones

G `normalizeEvents`, `src/session-coordinator.js:2370–2394`, spreads `authoredBeat` into the envelope, retaining `spatialTarget`/`guardTarget`; checks unique IDs and source lineage, exact selected chart/variant and version3 timing identity, then validates and orders events.

`validateEventForVariant:2410–2425` accepts `straight_left/right`, `hook_left/right`, `uppercut_left/right` with collider `spatialTarget.targetCell` integer0..11. Top/middle/bottom row is `floor(targetCell/4)`. An arbitrary producer `height` or `block` alias is not this contract.

`validateGuardTarget:2447–2451` requires literal action `guard`, integer0..11 `guardTarget.leftCell/rightCell`, left column0/1, right column2/3 and no own `crossed` field. Renderer additionally requires same-height, distinct pair cells. Squat/weave walls are separate interval/geometry/checkpoint actions, NOT guards; obstacle enable settings do not remove ordinary guards.

### 3. Exact frozen calibration-to-height failure

Assembly `src/xr-equipment-source.js:323–331` defines `xrBoxingTargetHeightOfShoulder=.769/.818` and:

`xrBoxingTargetWorldY(calibration) = 1 + ((.769/.818)-1) * shoulderHeightM/cellMetres`.

This is a calibrated upper-chest anchor BELOW shoulderY1, not the initial canonical exploration's constantY1. The frozen XR point mapping uses physical displacement about the calibration; it does not modify chart beats.

Assembly `boxingHeightTuning`, `src/index.js:3488–3493`, supplies this one chest anchor plus five family offsets for VR Play/Test. `src/game-setup-coordinator.js:19–20` defaults all five offsets to0. Every advancing frame sets that tuning (`src/index.js:2433`).

**G frozen `setBoxingHeightTuning:334–348` accepts EXACTLY TWO keys, shoulderWorldY and offsets. It has NO tier-spacing argument.** `boxingTargetCenter:352–354` first computes the row-reach center, then replaces its Y with:

`boxingHeightTuning.shoulderWorldY + boxingHeightTuning.offsets[family]`.

Thus a supported authored row survives import/schedule as data, but is discarded when forming the scored target. Same-family rows ALWAYS collapse under tuning. With default zero offsets, all ordinary punch families collapse to the same calibrated chest plane; nonzero family offsets can distinguish families but cannot restore rows within one family.

Assembly `rendererFrame`, `src/index.js:3558`, independently assigns that exact row-free `heightWorldY` to collider punches/guards/knees. R `targetPositions`, `src/gameplay-scene-model.js:533–561`, honors it over row reach, preserving authored X and both guard Xs. Therefore this is NOT merely a visual flattening or merely an invalid calibration hypothesis: the exact frozen source deliberately gives both score and presentation one plane per family. The actual configured offsets/calibration and selected authored row distribution remain needed to quantify this run's displacement/content loss.

### 4. Exact frozen guard presentation and scoring survive

Assembly `src/session-render-projection.js:21–62,96–156`: guards are indexed with ordinary spawn/sky/bounce and late/feedback windows. Missing spawn timing suppresses ALL targets, not guards alone; shared128-target frame cap remains. Only arcs/bursts are explicitly omitted. `renderFeedbackTarget:226` emits guard `{kind:"guard",hand:"both",cells:[leftCell,rightCell]}`; lines228–230 preserve punch family/hand and `cell:targetCell`. `isRenderableFeedbackType:236` includes guard. Assembly3558 filters disabled `obstacle` kinds only; guard remains guard.

R `assetForTarget:531` chooses guard GLB; `targetPositions:543–550` emits both authored hand positions at supplied height, rejecting malformed pair geometry instead of silently removing it. Bounce/sky offsets are presentation motion, not authored tiers.

G `evaluateBoxingColliderNotes` guard branch1907–1920 builds both target centers, sweeps each current valid hand's resolved glove and requires BOTH contacts. Native punch branch uses its targetCell through the SAME height center and preserves XR real velocity/direction qualification. Gesture-mode guards use `evaluateBoxingColliderGestureFrames:1970–1982`, current measured pose and existing checkpoint/default window. `finalizeBoxingColliderEvents:1997–2013` retains guard-specific deadline/miss behavior. Input/equipment/calibration/freshness gates can yield misses; they do not erase scheduled guard visuals.

`recordJudgementAt:2124–2141` appends accepted guard/punch judgement once, consumes event ID and calls normal collider `updateScore`; no guard-specific score omission was found. Do not weaken two-hand, motion, freshness, timing, calibration or score identity checks to compensate for missing content.

## Likelihood, alternatives and impact

1. **Height loss: confirmed source mechanism in the observed frozen closure, highly reproducible.** Any tuned same-family different-row punches score/render at equal baseY. At default offsets all families flatten too. Impact is entire-song tier loss. Actual selected final chart must still contain varied rows before claiming those particular song tiers were lost.
2. **Guard absence: producer emitted none/few under restrictive0.1.1 conversion, or selected stale/different chart.** Leading open hypotheses because valid guards survive traced runtime boundaries. Actual selected chart counts/profile/difficulty are unavailable; do NOT substitute another cached recipe/family. Impact can span an entire song.
3. **Import-time replacement/profile feasibility.** Frozen candidate gates above can turn guard candidates into punches or drop no-legal-pair cases; actual converter profile/repeated settings and traces distinguish this from no source candidates. Runtime does not recover removed guards.
4. **Guard visual window/cap or invalid target pair.** Only relevant if positive selected guards reach projection.128 cap and timing could hide a dense-frame target, but no actual song case demonstrates it. Invalid crossed/pair geometry normally rejects/throws, not silently leaves an otherwise normally playing guard-free chart.
5. **Calibration/motion/judgement failure.** Can explain guard misses, not missing authored icons. Lower likelihood for the reported absence. Flattening itself does not remove guards; these symptoms need not share one cause.

No prior fix was attempted in this task. Initial current-source findings were replaced by the exact frozen closure when Root's pin arrived. No tests/build/browser/install or acceptance claims were made. Earlier pure-helper arithmetic at newer89a5c28 is synthetic compatibility illustration only, not evidence about frozen10b294c capabilities or Winter Nights.

## Guest/already-cached follow-up — human fact received23:58ET

Derrick confirms BOTH runs were guests playing Playlist of the Day/Winter Nights, with songs already cached; he suspects charts predating guard/height/knee work. This establishes user/cache context, **not exact IndexedDB age, selected family or cache layer**. No actual Quest cache is available. Producer owns published/daily metadata dates; none were duplicated here.

### Frozen reuse and refresh decisions

- **Daily/API path is not an old-native-library lookup.** Assembly `src/integration/app.js:703–712` takes next-song/API preparation's returned selection. `prepareApiSong`, `src/integration/api-content.js:265–289`, skips guest pick POST but still builds/imports the API response, returning null on ordinary BeatSaver fallback. XR fallback `src/index.js:2536–2555` calls `importBeatSaverById(map.id)`;1459–1471 uses cached browsed metadata, then ALWAYS acquisition and conversion. There is no converted IndexedDB song-by-mapId hit in those functions. Cached network/service bytes and old native collections are different hypotheses. Human “already cached” does not identify the branch, and the code does not disprove cached music.
- **Explicit library selection reuses hash-bound stored packages.** `selectLibraryPackage:4466–4509` loads exact collection/package keys, optionally using a current prepared-family token. `performSelectContent:1233–1254` activates that token or strictly loads the persistence handle. `src/service-graph.js:65–70` injects IndexedDB authoring load/read/export; A `src/service.js:351` returns stored package/handle/assets without comparing the installation's Git SHA.
- **Selection attempts Boxing refresh, so not every old beat necessarily survives untouched.** Assembly4504–4509 calls `authoring.reprocessBoxing`, unless already prepared; only `source_cache_unavailable` is swallowed. Preparation2884–2892 and adaptive siblings3002–3004 attempt the same refresh.
- **Refresh is ephemeral and shape-preserving, NOT a complete migration.** A `reprocessBoxing`, `src/service.js:212–275`, verifies cached original difficulty bytes/source summary, regenerates ONLY stored one/two/three collider slots (`[standard,knee,vr].slice(0,boxingBefore.length)`,225–229), reuses stored `source.converterProfile`258 and omitted stored repeat/knee chances232–245, and leaves Flow/audio alone. Missing cached difficulty keeps original stored charts; malformed/hash-invalid/unsupported errors propagate. Lines273–275 explicitly do NOT persist the preview. Therefore exported persisted bytes can differ from the reprocessed chart actually selected.
- **Old VR-family fallback exists.** Preferred XR selector62–65 chooses no-knee `boxing_collider_v1` if VR is absent. Reprocessing cannot add VR/knee slots, so an accepted old single-chart family can remain fallback even after refresh. VR itself never selects webcam knee; absence of legacy leg knees in VR is not alone evidence of old cache. Very old incompatible/crossed/non-collider packages normally reject/reimport rather than silently upgrade.

### Durable age/provenance and invalidation

A `src/persistence.js:9–11,34–36,116–137`: DB `aerobeat-web-content-authoring`, version8; namespace `aerobeat.authored-packages.v2`; stores packages/key, collections/collectionId, assets/contentHash and meta/key. Package rows retain full hash-bound package, packageHash, sourceCache, createdAtMs, schemaVersion, writeToken. Collections retain provider/sourceId/sourceVersionHash, converterProfileId/hash, modifiers, per-difficulty package keys and createdAtMs. Freshness metadata tracks official DB writes, not converter implementation recency.

A `src/service.js:185–197`: package key is `packageId@<first12 packageHash hex>`; ordinary native collection identity hashes source provider/ID/version + converter profile ID/hash + modifiers + ALL package hashes. Explicit selected reimport preserves replaceCollectionId. Changed output/profile gives different identity WHEN conversion runs; identity is not an automatic migration trigger merely because Assembly/authoring code changed.

Package source/trace/chart prototypes retain source hashes, profile and recipe/ruleset version/hash/content identities (A converter110–128,197–210). Frozen recipe/ruleset versions are1.0.0 (`definitions.js:10–11`), not the app build number. No exact Assembly/authoring Git SHA or import-build stamp is stored in these row fields. createdAtMs dates a local write, not necessarily production of server-supplied charts; ephemeral refresh leaves that date unchanged.

There ARE explicit stale-contract rejections: A `resolveRecordAssetsSteps`, `src/persistence.js:388`, rejects legacy package1–4, Flow orientation/obstacle/palette/Grid or v5 collider generations and crossed guards. IndexedDB migration preserves old bytes with reimport-required dispositions rather than reauthoring. C validates coherent profile equality WITHIN source/top trace/every Boxing trace/chart (`src/package-content.js:310–358`), supported rulesets and hashes; recipe/ruleset version fields126–129 are required strings/hashes, not installed converter Git comparisons. Assembly `synchronizeConverterProvenance:2138–2146` records a known applied profile/pending desired choice, NOT a reimport. Consistent accepted older profiles can survive current defaults.

For API imports, Assembly `src/integration/library-import.js:44–74` keys collections by incoming package hashes, stores provider `aerobeat-api-<provider>`, sourceVersionHash=package hash and sourceCache EMPTY. Native BeatSaver/local Reimport intentionally excludes these; native refresh has no original difficulty. A new API fetch can still supply historically produced bytes. Actual selected provenance is required to distinguish that from old native content.

### Minimal014 selective choice — proposal only

If actual stale native content is established, use EXISTING **selected-song Reimport**, not clear-all. Assembly `reimportSelectedLibraryCollection:1531–1555` reads exact persisted source identity; local ZIP rebuild1520 uses verified cached Info/difficulties/audio; BeatSaver uses the recorded exact source version, verifies it, then `convertAcquired(...,replaceCollectionId)`. A batch conversion197/persistence collection transaction replaces that ONE collection only after all difficulties validate; it preserves source identity and removes its old keys atomically. No such reimport/download was performed here, and this is NOT a40rerun request. Incomplete local source needs separate authorized reacquisition; API collections need their existing import route with the approved replacement package, not fictitious native reconstruction.

If014 requires a version-selection rule, reuse existing source identity + converter-profile hash + package hashes/required ruleset presence to select the approved family or route only the affected native collection through existing reimport. Do not call legacy no-knee fallback freshly upgraded. No new cache framework/database, global version purge/date cutoff or automatic server generation is warranted. Which profile/version to select remains the014 owner's approved choice.

Minimal read-only discriminator: actual Quest collection/package createdAtMs, source/trace/profile and ruleset list, sourceCache availability, selected difficulty/chart/hash and any ephemeral replacement. Code proves reuse policy, **NOT the actual age or cause of this session's missing guards**. **Fresh regeneration/reprocessing alone cannot fix the independently proven frozen judge/render height flattening.**

## Minimal distinguishing check and smallest proposal

Next READ-ONLY check: obtain the actual selected native package/difficulty/chartId/hash, modifiers/setup and (if retained) original response branch. Count final literal guards and per-family `floor(targetCell/4)` rows; bind the final bytes to A8f345677's import or actual API producer. For first guard, compare authored pair -> selected resolved event -> projected guard -> two instances/native judgement. For two different-row same-family punches, evaluate frozen chest tuning + score/renderY. This separates producer absence, wrong selection, flattened rows and projection loss without generation or device rerun. Current238a404 is not retrospective branch proof.

**014-only conditional recommendation:** Assembly owns consistent authored-tier integration, composed with the existing newer gameplay shared-helper work in `.normal-lane-turns-gameplay-71`89a5c28 (documented in `.plans/2026-12-03-boxing-shared-height-helper.md`). That API provides optional validated `tierSpacingWorldUnits` and shared `boxingTargetHeightWorldY`. Frozen10b294c does NOT have it: simply adding the new field to build40 would REJECT. Use the approved014 supplier, pass the approved nonzero spacing, and use the SAME helper for judge, renderer and aftermath around the intended calibrated anchor. Preserve omission/zero compatibility, strict setter validation, calibrated chest/shoulder policy and score/timing guards. No new default spacing is prescribed by this diagnosis.

If exact selected bytes have zero guards, no runtime patch can invent truthful blocks. Producer owner must isolate the actual candidate/selection/drop rule and propose the smallest supported change; no blanket relaxation of guard feasibility/share/score guards is justified here.

After separate approval, regression should use an actual selected song package through closed load/selection/native configure: guard counts survive, first guard produces both shields and normal score, multiple same-family rows have matching distinct judge/render/aftermathYs, wrong/crossed/invalid inputs still reject, zero-spacing compatibility and XR motion/calibration/timing/score boundaries remain unchanged. Integration owns genuine private014 assembled/Quest verification. **Stable0.1.2 stays;0.1.3 is abandoned. No build40fix/rerun/promotion/review-button change.**

## Debugging record

Problem: Winter Nights physical Boxing lacks guards and height variety.
Observed symptom: C4's Quest report, no new rerun.
Root cause: frozen host+SDK demonstrably flatten scored/rendered rowY; guard absence not yet assigned.
Evidence: faa0ffda fingerprint and immutable supplier functions above; no actual-song counts.
Failed approaches: none; initial canonical-only attribution explicitly superseded.
Corrective action: evidence-only;014 shared-helper composition proposal, producer change only if actual data supports it.
Verification test: exact selected bytes and frozen field-boundary comparison, later approved014 genuine product check.
Related components: native import/converter selection, content timeline, gameplay Boxing, XR calibration, render projection/target positions.
Remaining uncertainty: actual selected native package/difficulty/profile/setup/branch and first positive guard, if any.
