# Winter Nights: producer diagnosis (q0gkk)

Status: bounded inspection complete; **actual observed package binding missing**. Updated December 5, 2026, 23:55 ET with frozen importer pin. No product changes or runtime acceptance. Parent6364 owns the ledger and reconciliation.

**Routing correction:** Root's read-only trace binds public40 importer to assembly `faa0ffda`, authoring `8f345677b89e04b276f6f9d8bc0520463986a1d2`, vendor `86f98830332253cf4fef596865e6e5deececeb8d`, content `8401eca`, audio `0038445d`, hash `60de`. Current238a package GET404 returns null in that frozen API path and permits ordinary browser BeatSaver import of ALL Standard difficulties. Thus the original service-cache-only investigation is insufficient: actual observed output may be a browser-persisted imported package, NOT selected-v1 or server-generated output. Current404 does not prove the historical headset branch. For fallback, obtain actual native selected/exported package, source version, converter settings and difficulty sequence; an S3 converted key is required only if the run used that branch. See frozen follow-up below.

## Exact observed failure and expected behavior

C4 reports physical Quest Boxing on Winter Nights (BeatSaver 567, 238a, 16894, 27306) with **no blocks and no varied punch heights**. This lane did not observe the headset. Desired behavior is authored guards/blocks and multiple native target heights in the selected Boxing chart, not Flow fallback or fabricated content.

## Actual output: unresolved, not zero

| Map | Observed difficulty/chart/ruleset | Actual converted key / final package hash | Guards/blocks | Body events | Punch target heights |
|---|---|---|---|---|---|
| 567 | not supplied | not supplied | unknown | unknown | unknown |
| 238a | not supplied | not supplied | unknown | unknown | unknown |
| 16894 | not supplied | not supplied | unknown | unknown | unknown |
| 27306 | not supplied | not supplied | unknown | unknown | unknown |

No other difficulty/profile/fixture was substituted. No newest package was called observed-song proof.

Checked existing service `.tmp` JSON artifacts for the map IDs and local AWS `ops/chart-sweep-2026-12-01-rows.json` (39 records): no matching map-bound producer output. Loose `238a` matches in service artifacts were unrelated 6b55 event-ID suffixes, not map IDs. The assembly Dec1 athlete-score grid report mentions raw 27306, but gives no raw object key or selected Boxing output; it cannot establish these counts.

**Exact required binding before more inspection:** for each map, provide its observed `converted/<chartKey>.json.gz` storage key (or existing local actual exported AEROPKG1 file), package hash, selected Boxing `chartId`, `difficulty`, `prototype.rulesetId`, recipe and `converterVersion`. Automatic play also needs the actual difficulty-switch sequence. Supply observed build/source tuple to distinguish its converter from today's checkout. A matching catalog record supplies `rawChartsKey`, `inputDigest`, `generatorFingerprint`, `converterFingerprint`, `packageSha256`, recipe and converter version. The hash value in the required object key is unknown; map ID alone does not determine it.

Known chart-bucket routing is documented in AWS ops, but converted object names are opaque hashes. Listing them cannot identify which bytes the observed client selected. No S3/API/provider read was attempted without that binding. Stop here rather than scan unrelated data or invoke a GET that resolves/downloads provider input.

## Source execution path (current source only)

Inspected service HEAD `c826a87cee1679590ab46961fac735a82fc7c7fe`; authoring HEAD `d5007521baed89561695f39f349fd82b746b4224`; AWS HEAD `0cfe881eade2161e4c8843e28ebd9f00b234ceaf`. These are **not** claimed observed-build pins. Authoring has a foreign untracked `.beads.gate.lock`; it was untouched.

1. `src/pipeline/generate.js:103–124`: provider audio goes into `compute.run` with stars, seed, BPM override, offset and format. This path was read, never executed. Generated Beat Saber charts pass intake, and charts-only raw bytes are retained at `raw/<intermediate>.zip` (`:126–154`).
2. `src/pipeline/convert.js:65–91`: `inspectBeatSaverArchive` → `prepareAllStandardSourceMaterials` → **one `executeWorkerConversion` call per Standard difficulty**. Exact converter owner is sibling `aerobeat-web-content-authoring/src/converter.js`, not generator model code or the client. Options preserve source provenance, spawn timing and difficulty. Service passes `modifiers: []`; a supplied converter profile is optional. This normal generation caller passes no converter profile (`generate.js:158–160`).
3. Authoring `reprocessBoxingChart` (`converter.js:136–188`) selects the row-family recipe and input variant, invokes `generateEvents`, then `colliderChartFor`. The output chart contains `mode`, `difficulty`, `prototype.rulesetId`, provenance hashes and `beats` (`:192–211`).
4. Service clones the returned package, validates it both bare and with attached audio metadata, and retains `{difficulty, packageId, packageHash, package}` (`convert.js:98–105`). It does not flatten target cells or remove guards in this wrapper.
5. `generate.js:163–170` adds audio manifest/raw key, trims past-audio overshoots, applies requested musical annotations and stores compressed converted JSON. Catalog binds raw/final keys, hashes, generator/converter fingerprints, recipe and converter version (`:183–206`). These later stages could matter and must be evaluated against the exact artifact; no claim that a source wrapper alone proves final bytes.
6. README describes consumer audio attachment and full-family export/import. Actual observed final AEROPKG1, importer and native behavior remain outside this producer proof and belong to the independent runtime lane.

Converter cache identity is a hash over sorted authoring `src/*.js` filename+bytes plus package version (`convert.js:32–51`); profile hash is separate. AWS `ops/converter-version` currently says `web-content-authoring@0.1.0+src.105a65b55f8c`. That is a deployment routing pin, **not proof the observed bundle uses today's authoring HEAD or that this source hash has been matched to a Git commit**. Recipe and input digest also bind identity; bsgen version alone is insufficient.

## Creation/omission conditions and height fields

References below are to authoring `src/converter.js`, verified **byte-identical** between frozen `8f345677b89e04b276f6f9d8bc0520463986a1d2` and inspected current `d5007521baed89561695f39f349fd82b746b4224` using immutable Git diff (empty). All cited straight-height and guard conditions therefore exist in the frozen importer, not only current014 source. This does not bind the actual selected native chart or establish its counts.

- Source `colorNotes` are grouped by time and same-hand simultaneous notes collapsed. Both hands together become one alternating punch. Only a single up-left/up-right note on low/middle source rows becomes a guard candidate (`:218–239`, `:354–357`). No generic `block` event is authored here: the block-like output is `type: "guard"`.
- Guards can be converted back to punches after uppercuts or by the 12% share cap (`:279–293`). Event spacing can drop them (`:263`); profile relocation can leave no legal pair (`:564–594`). Repeated-guard replacement/knee conversion are explicit settings, default zero (`:159–163`, `:242–243`). Do not assume those settings applied to the observed package.
- Emitted guards carry `guardTarget.{leftCell,rightCell,sourcePair,spacing}` plus instantaneous `checkpoint` (`:568`). Current `chooseGuardPair` fixes row 2 and limits profile-applied displacement (`:578–588`). A zero guard count could therefore originate from source candidate absence or later converter decisions; actual source/trace is needed.
- Body events are `squat`, `weave_left`, `weave_right` from normalized source obstacles. Resolution enforces bounded duration/cooldown; explicit `no_squats`/`no_weaves` modifiers or no reachable safe cell omit them (`:254–258`, `:338–348`). They are not guards. Knees are separate events; current VR variant has no knees (authoring converter history `c5372eb`).
- Punch wire fields are `type: straight_left/right|hook_left/right|uppercut_left/right`, `spatialTarget.{targetCell,acceptedSubcells,sourceCell,...}`; direction-sensitive types add `entryDirection` (`:327–336`, `:598–600`). Target row is `floor(targetCell / 4)` in the exported top-left grid; do not treat source Beat Saber row or semantic type as the final native height.
- **Concrete height-flattening condition:** `targetRowFor` balances generated rows (`:688`), but `spatialTarget` forcibly uses `targetRow=0` for **every straight punch** (`:598`). Hooks retain the chosen 0–2 row; uppercuts clamp to 0–1. Therefore varied source or balanced candidate rows do not guarantee varied exported straight heights. This condition is source fact, not yet the cause of this particular run.
- Source rows choose family (`familyFor`, `:686`); spacing, body windows and spatial feasibility may remove punches (`:263`, `:323–331`). The exported conversion trace records emitted kind/family/hand/target and omission reasons. Count final beats, then use trace/source to explain omissions; do not count candidates as playable events.

## Ranked diagnosis and distinguishing check

1. **Producer composition/target mapping (plausible, unproven for these songs).** Source has explicit straight-height flattening and restrictive guard creation/omission rules. Confirm by counting final selected chart beats and trace outcomes in the exact cached bundle, comparing each punch family against `spatialTarget.targetCell` rows and raw-source guard candidates. If final targets already lack variation/guards, runtime cannot recover authored content.
2. **Runtime selection/filtering/rendering (unresolved).** If the exact selected final chart contains guards and distinct target rows but they disappear at native scheduling/calibration, producer absence is contradicted. Runtime lane owns this comparison. Different rulesets/difficulties can produce different counts.
3. **Wrong/stale package or historical converter (unresolved).** Deployment pin and current checkout are not an observed binding. Match catalog key, package hash, converter identity and build before attributing current source conditions to historical output.

## Previous attempts, reproduction and recommendation

No fix attempted. No generation, model/provider request, music download, test execution, cache refresh, browser/hardware or cloud mutation occurred. A `python` inspection command failed because only `python3` exists; the same pure local metadata inspection succeeded using `python3`. No product test failure is claimed.

Minimal reproduction is the reported Quest Boxing daily with the exact build, selected chart/difficulty sequence and setup; missing identity prevents a reliable independent reproduction. The smallest next check is a read of already-cached bytes at the supplied converted key, followed by pure data counts, not a regeneration or framework.

**Recommended owning fix is conditional:** if bound data confirms straight heights were flattened, change the converter's straight target-row rule in private014 and reconvert the same raw cache under a new converter identity. If guards were dropped, change only the demonstrated candidate/omission rule responsible, with explicit intended guard behavior agreed first. If bytes contain both features, leave producer unchanged and fix the losing runtime boundary. No patch is justified solely by this report. Keep stable012 and abandoned013/build40 immutable.

Focused future regression: the exact affected raw difficulty through the owning converter must produce the intended nonzero guards and multiple final target rows, with expected trace reasons and the same native ruleset. Check actual private014 full export/import and native targets afterward. Preserve hand/lane semantics, spacing, body feasibility, closed package validation and historical identity; do not weaken safety checks to force a count. This is a proposal, not a new QA framework or release gate.

## Frozen importer follow-up and smallest audio-free inspection seam

Root report read: sibling `aerobeat-web-assembly-menu-integration/.tmp/013-quest-238a-diagnosis.md`, especially lines28–38. Its metadata/header observations are not chart-byte counts and do not establish the historical headset package. Source versions advertised there:238a `6b901c30686a9fa2935271177fc1b57dd072aae8`;567 `0f35805077a081d4e15b4a71147552aca93b88e8`. Neither archive was downloaded by this lane. Root likewise reports no full download. Remaining two maps' source versions and all selected native outputs remain unknown.

Frozen AA8f345 `src/index.js` publicly exports **`parseBeatMapDifficulty`, `reprocessBoxingChart`, `convertDifficulty`, `executeWorkerConversion`**. The minimal forensic seam is:

```js
const summary = parseBeatMapDifficulty(existingDifficultyBytes, actualFormat);
const { chart, trace } = await reprocessBoxingChart(summary, actualOptions, 'vr');
```

- `parseBeatMapDifficulty(bytes, format)` accepts existing chart-only difficulty data (`v2|v3|v4`).
- `reprocessBoxingChart(summary, options, variant)` in frozen `src/converter.js:136–188` consumes normalized notes/obstacles plus real difficulty, BPM, NJS, note-jump offset and verified spawn timing. Supply exact source provenance, converter profile/settings/modifiers from the actual import, not canonical/current defaults by assumption. Variant must match actual selection: `standard`, `knee` or `vr`; the proposed `vr` call is only appropriate once native ruleset selection is known. This public function returns just chart, trace and sourceHash and never reads audio, requests providers, invokes a model or persists output.
- For a full strict Worker-equivalent data check, public `executeWorkerConversion(request)` in frozen `src/worker-protocol.js:23–40` parses/hashes the supplied difficulty bytes, checks provenance and validates the full package. Its `narrowRequest` explicitly permits options `audioPath: ""`, `audioContentHash: ""` even against a manifest carrying audio metadata (`audioMatches` branch). It requires valid original manifest/difficulty palette/spawn hashes and does not acquire audio itself.
- `convertDifficulty(summary, options)` is also public and optional audio fields only add song audio metadata when both are nonempty (`src/converter.js:52–133`). It creates all three Boxing variants plus Flow; `reprocessBoxingChart` is smaller for a single selected Boxing diagnosis.

**Not executed.** Chart-only reconstruction would be converter-source evidence, not proof of actual headset bytes, cache selection or displayed heights. It needs already-existing permitted chart bytes and exact import options. Parent owns any data-acquisition decision. This lane acquired no provider/archive/audio data and changed no source/dependency/cache. All observed-song counts above remain UNKNOWN. For the fallback path, a future approved converter fix requires reimport/reprocess of the affected client collection, not merely server-cache reconversion; server identity changes cannot repair already browser-imported bytes.

## Cached daily age follow-up — December6, 00:04ET

Derrick now confirms BOTH runs were guest Playlist of the Day Winter Nights and all maps already cached. This confirms guest/cache use, **not which cache layer, import date or stored converter**. The actual Quest collection remains unobservable without its existing export/metadata.

### Daily references are not published chart snapshots

Current `src/domain/playlists.js:25–26` stores songs as `{provider,mapId,title?,bpm?,seconds?}`. `daily():77–88` reads settings/day/playlist stores, returning a scheduled playlist or released fallback. `src/api/handler.js:92–95,904–908` publishes these songs without attaching chartKey, selected difficulty, package hash, recipe or converter version. Thus playlist date is NOT chart-generation/import date; scheduling a daily does not freeze its playable charts. Root's earlier public daily observation binds Winter Nights order567→238a→16894→27306.

One safe public daily GET was made after inspecting this store-only path: **2026-12-06T05:03:05.636678Z (00:03:05ET), HTTP200**. Daily had rolled over to `daily-2026-12-06`, title **Level Up**, date2026-12-06. It no longer identifies Winter Nights. This is a current rollover observation, not evidence that Winter Nights or its chart caches were absent during Quest play. No account/archive route was used.

### Public chart GET is not a safe metadata-only cache inspection

Do NOT call ordinary public `/v1/maps/beatsaver/:id` or `/package` under the no-provider-download restriction. Inspected `handler.js:391,461` calls `pipeline.lookup`; `generate.js:385–399` invokes `provider.resolve` before catalog lookup. Production Lambda composes `createBeatSaverProvider` (`aerobeat-vendor-aws/src/lambda.js:62–69`). Its `src/providers/beatsaver.js:84–96` requests provider metadata **and downloads the full source archive** to compute the digest. These GETs do not mutate charts, but they are not download-free. This lane did NOT call them. Root's earlier238a package404 at Dec5~21:45 remains a current-at-that-time observation, not historical Quest absence or a statement about all stored recipes.

Existing catalog metadata lives in DynamoDB, not a discoverable S3 per-map catalog. `aerobeat-vendor-aws/src/index.js:209–211` implements a narrow read-only `Query` on table `aerobeat-catalog`, index `byMap`, `mapRef = beatsaver#<ID>`. This would provide exact per-map stored records without provider resolution. Requested parent confirmation for four narrowly scoped DynamoDB reads because the explicit external-storage permission named S3 GET/list. No catalog query or broad S3 scan was run pending that scope clarification. Already-inspected39-record local snapshot has none of these four maps.

Per-map **stored createdAt/converterVersion/profile/hash metadata remains UNKNOWN** for567,238a,16894,27306. Server catalog supports `createdAt`, `converterVersion`, full recipe, generator/converter fingerprints, inputDigest, chartKey, packageSha256 and raw/final keys (`generate.js:183–206`). Converted bundle carries converterVersion; authored charts retain sourceHash, recipeHash, rulesetHash, contentHash and optional converterProfile. Native authored package has source version/info/difficulty hashes and spawn timing, but the converter source Git commit is not an automatic field of that strict package. Need actual cached record/export; a playlist's maprefs alone cannot answer age.

### Fix revision history: frozen importer really is older, cache dates still unknown

Immutable Git history finds these existing changes on `origin/review/musical-sidecar-real-store`, **not** in frozen AA8f345:

| Change | Commit | Author date ET | Relevant condition |
|---|---|---|---|
| Singleton guard anchors | `55f98bf3c816b94e46dfa28ce8ff451c4e3b53f9` | Dec4 21:31:24 | `emitGuard` passes singleton semantic cues through canonical paired `[9,10]` anchors instead of duplicating the one source note for profile displacement checks. Original sourcePair remains provenance. |
| Music-led straight heights | `c35f10937587386b1594b3c981c3fa654c7a23b4` | Dec4 22:51:47 | After ordinary conversion, adjusts straight rows using matched musical analysis/energy and safe adjacency. Only applies with matching audio/source/difficulty binding and analysis; no analysis leaves the historical path exact. |

Both `git merge-base --is-ancestor <fix> 8f345...` checks returned1 (not ancestors, expected negative result). AA8f345 author date is Dec3 10:32:59ET. These facts establish the frozen importer lacks those fixes even for a fresh import; they **do not establish when the Quest cache was written**, or prove these changes were shipped anywhere. Frozen VR chart intentionally has no legacy knee strikes; newer musical knee annotations are a distinct opt-in contract, not something a cache date alone guarantees.

### Answer and smallest014 proposal

It is plausible already-cached content lacks later guard/height/knee authoring, and the identified public40 importer certainly predates the two named producer fixes. We cannot yet say the four published server records or actual Quest cache predate them because no per-map bound metadata/export is available. **Do not request model regeneration from this evidence.** First identify whether each actual cache is server-generated or locally imported. If an old server converter is confirmed, converter-only reconversion can reuse existing raw charts; if a native import is old, refresh/reimport only that collection with approved corrected014 sources and any required existing matched annotations. An unchanged public40 reimport cannot acquire fixes missing from its supplier tuple.

Independently, latest parent plan records frozen native judge/render Y being replaced by upper-chest tuning with zero family offsets. **Producer fixes or cache refresh alone cannot repair that height flattening.** Private014 must preserve actual authored heights through that owning runtime boundary as well. No refresh/reimport/reconversion/source change was performed. Observed content counts remain UNKNOWN; no chart reconstruction or archive download was started for this age question.

## Authorized four-map catalog result — December6, 00:08ET

Parent confirmed four narrow DynamoDB reads are within C4's existing-catalog request. Used existing `aerobeat` profile, `us-east-1`, table `aerobeat-catalog`, index `byMap`, exact `mapRef = beatsaver#<ID>` Query for567,238a,16894,27306. Projected only chart/provenance/recipe/date/package fields. All four queries succeeded, no denial, no alternate identity, no scan/write/provider call. Six records returned. The last three queries' sampling started `2026-12-06T05:08:35.790827Z`; first567 query immediately preceded them. Safe compact complete metadata is retained in sibling `catalog-summary.json` (common fields factored; exact key derivations documented).

| Map | Raw catalog `createdAt` UTC | Chart key prefix | Recorded converter |
|---|---|---|---|
| 567 | 2026-12-01T07:46:37.916Z | 7cd3af438226 | 105a65b55f8c |
| 567 | 2026-12-06T03:49:16.258Z | f13ddd0ccc58 | 105a65b55f8c |
| 238a | 2026-12-01T06:49:18.918Z | c08a6ee57015 | 105a65b55f8c |
| 238a | 2026-12-06T03:50:07.990Z | a9780eaffd00 | 105a65b55f8c |
| 16894 | 2026-12-01T06:01:31.490Z | 1991d43f545f | 105a65b55f8c |
| 27306 | 2026-12-01T08:59:55.684Z | 93435d6039c9 | 105a65b55f8c |

All six explicitly record `converterVersion: web-content-authoring@0.1.0+src.105a65b55f8c`, converter fingerprint `86f9637c94eaa435453a78941e0a882fa2bef1965c3816834c694491e9005ca4`, generator fingerprint `ae4c76432d1613a7e10a671be4e0b86adb64601d709f2530dc08e704cb732080`, bsgen1.5.3, seed42, stars2–6, v3, boxing+flow, zero offset and null BPM override. The weights hash is in the JSON. Each advertises Easy/Normal/Hard/Expert/ExpertPlus. `updatedAt`, `profileHash`, `converterProfile` are absent in projected items; recipe `musicalAnalysisVersion` and `musicalVariants` are **absent**, not recorded explicit null. No fix revision/source Git commit is stored in these rows. Exact raw/final keys, input digests and final SHA-256 values are in the JSON. Within567 and238a, old/new records have the same inputDigest and converter identity but different intermediate/raw/final keys; the projection does not explain the hidden identity difference. Do not guess a generator run or refresh cause from dates alone.

**Cache-age answer is now stronger:** a server catalog record created Dec1 exists for EACH named Winter Nights map, before Dec4 guard/height fixes. Two later rows (567/238a at Dec5~22:49/22:50ET, expressed as Dec6 UTC above) still retain the SAME historical converter identity as the Dec1 rows. Thus a new `createdAt` is not evidence of a newer converter. These rows do not claim opted-in musical analysis/variants, so they cannot be treated as fixed musical-knee/height packages by age alone. No package body or source-hash-to-Git closure was read in this four-query task; counts/annotations remain uninspected.

The stored238a records also show why Root's earlier package404 cannot mean “no charts stored anywhere.” Public lookup can select a recipe/input/converter key absent from the catalog while another cached identity exists. This is a source-supported possibility, not a proven explanation of that historical404. Catalog presence is neither a successful public package response nor proof Derrick used that record. No physical Quest cache import date, chosen package, ruleset or difficulty sequence has been observed. All **observed** content counts remain UNKNOWN.

**Smallest014 proposal remains converter/cache-owner specific, not model regeneration:** inspect the exact already-cached package chosen by native play; if its server conversion is stale, use existing raw-chart CPU reconversion with approved corrected converter identity/required baked analysis. If it is a locally imported collection, use existing reimport/reprocess under the corrected014 supplier tuple. Do not clear all caches or change the daily playlist; maprefs are not chart snapshots. The separate authoring worker owns fix.14.1, not this lane. Independently correct the demonstrated native height-judging/rendering override; refresh alone cannot repair that. Nothing was regenerated/reconverted/reimported or changed in product/cloud caches here.

## Actual six stored chart blobs — December6, 00:12–00:15ET

Authorized direct S3 GETs read ONLY the six exact `converted/<chartKey>.json.gz` keys in `catalog-summary.json`, from known chart bucket using the same existing AWS identity. No listing, provider/API lookup, audio/ZIP download, account operation or cache/product write. Raw chart JSON gzip stays in private `.tmp/boxing-winter-nights-readonly/`. **All six compressed SHA-256 values exactly match their catalog `packageSha256`.**

Parsed producer JSON and ran the existing owning `validateAuthoredPackage` on all30 embedded difficulty packages. **30/30 valid, 30/30 validated package hashes match wrapper hashes**. Actual installed reader resolves to `.tmp/aqda6-frozen/authoring`; validator source SHA256 `b697aa3d05f6e988be05e67ae09928a84518727e90de6c8c3a19db782be3bc12`. No validator/source/dependency was modified. This is stored-package structural/data proof, not native import or physical acceptance. Compact `stored-chart-stats.json` retains full per-record/per-package/per-chart identity, source/difficulty hashes, profile presence, annotation versions, type/family counts, target cell/row counts, guard pairs and trace omissions; no URLs/audio/credentials.

**Main finding: all70 stored Boxing charts contain guards, body events and punches across all three authored rows.** None has `type:block`; the actual block action is `guard`. Every straight punch remains row0. Every knee count is0, even in the knee-labelled variant. Thus “the six server caches contain no guards or any varied authored target rows” is contradicted by actual bytes. This does NOT contradict the human report: actual Quest selection and native displayed/judged heights remain unbound.

Counts below are vectors **Easy / Normal / Hard / Expert / ExpertPlus**, standard `boxing_collider_v1`. Knee-labelled charts have identical counts/rows to standard for every record. Body means squat+weave_left+weave_right, not guards or knees.

| Map / chartKey prefix / catalog date | Guards | Body events | Straight punches (all row0) | Shape per difficulty |
|---|---|---|---|---|
|567 / 7cd3af438226 / Dec1|25 / 66 / 82 / 145 / 175|20 / 36 / 16 / 18 / 22|48 / 67 / 96 / 83 / 96|standard+knee+Flow; NO VR|
|567 / f13ddd0ccc58 / Dec6UTC|30 / 7 / 23 / 23 / 39|38 / 31 / 14 / 4 / 42|61 / 130 / 106 / 84 / 118|standard+knee+VR+Flow|
|238a / c08a6ee57015 / Dec1|13 / 25 / 43 / 79 / 96|7 / 20 / 11 / 19 / 9|56 / 60 / 43 / 41 / 65|standard+knee+Flow; NO VR|
|238a / a9780eaffd00 / Dec6UTC|11 / 9 / 20 / 5 / 21|21 / 18 / 17 / 11 / 8|24 / 63 / 38 / 52 / 71|standard+knee+VR+Flow|
|16894 / 1991d43f545f / Dec1|48 / 67 / 112 / 174 / 178|23 / 13 / 11 / 16 / 15|105 / 107 / 151 / 101 / 90|standard+knee+Flow; NO VR|
|27306 / 93435d6039c9 / Dec1|19 / 42 / 70 / 110 / 166|16 / 21 / 15 / 13 / 12|102 / 97 / 85 / 73 / 100|standard+knee+Flow; NO VR|

New567 VR guards/body equal standard (30/7/23/23/39 and38/31/14/4/42). New238a VR guards are **11/10/23/6/29**, body21/18/17/11/8. New567 VR punch row triples `(row0,row1,row2)` are `(125,74,54)/(218,92,96)/(235,126,127)/(251,165,145)/(255,130,111)`; new238a VR are `(53,32,28)/(141,63,74)/(147,84,86)/(170,100,97)/(171,95,87)`. Exact standard/knee row and strike-family counts and each chart's sourceHash are in the JSON, not inferred from metadata. These are all available difficulties, **not a claim one was selected on Quest**.

All30 packages have absent source converterProfile, all70 Boxing charts have absent prototype converterProfile. All six bundles carry the same declared converterVersion105a, schema `aerobeat/generated-converted-charts` v1; all packages use song-package.v6. All six have NO `musicalVariants` annotation and NO `audioManifest.musicalAnalysis` (therefore no annotation/planner/analysis version to report). Knee-labelled charts alone do not prove knee content, and there are no musical knee annotations here.

### Identity comparison: dates and converter labels are insufficient

Despite identical declared converterVersion/fingerprint, Dec1 records lack VR charts while the later567/238a records include VR. Content also differs: old567 Easy hook has targetCell2/sourceCell1; newer567 Easy hook has targetCell1/sourceCell-1, matching the newer own-side direction-only rule. Old/new sourceHash values differ by difficulty despite identical per-map inputDigest. This is a concrete recorded-label/content mismatch; do not describe the label as a verified source closure. It does not identify the exact historical code used or why an intermediate key changed.

The Dec4 guard55f patch fixes profile-restricted singleton anchor relocation. These bytes have no converterProfile and already nonzero guards; that specific fix cannot be assumed to explain a zero-guard observation here. Dec4 height c35 requires matched musical analysis, absent in all six; all straight rows are indeed0, while hooks/uppercuts already produce multiple rows. Runtime chest-Y flattening independently explains how varied authored rows can still look flat; an authoring change or refresh alone cannot fix that judge/render override. No ancestry/label claim is made for uninspected014 source beyond the frozen/public and Dec4 facts already above.

### Smallest next action and stop

Do NOT launch model regeneration, blanket cache refresh or further chart reconstruction from these results. First compare the already-cached actual Quest package/ruleset/difficulty against these exact identities; old three-chart families require the existing native fallback-selection trace, not pretending VR charts exist. If it matches, guards are present at the producer boundary and the loss must be identified downstream. If it differs, inspect that actual collection/export. For knees, select an explicitly approved knee-producing014 path with valid annotations rather than treating a chart label or newer date as content. Separate fix.14.1 owner handles authoring; this lane has changed only evidence. Actual observed-play counts remain UNKNOWN. Bounded six-object inspection complete; stop here.

## Minimal private raw-data handoff and guard shape —00:19ET

Final cheap local-only inspection: **4,047 guards** across70 Boxing charts (count includes duplicated standard/knee/VR variants, not unique musical contacts). Per-record totals in catalog order:986,366,512,211,1158,814. Every guard has `guardTarget.leftCell`, `rightCell`, `sourcePair`, `spacing`; all pairs are exactly `[9,10]`. Missing required fields0; invalid cell range/side0 (`0..11`, left `%4<=1`, right `%4>=2`); crossed flags/modifiers0. Thus these stored targets satisfy the requested guard-side shape; actual consumer acceptance remains the frozen runtime owner's check.

`sourceCache` is **ABSENT**, not observed `[]`, at bundle, package wrapper and authored-package levels for all30 packages. Source hashes and conversion traces are present but are not original source difficulty bytes. Do not pretend these API-origin packages can be reprocessed using a nonexistent source cache; any future regression requiring conversion needs the already-existing raw source/chart material through its owning path.

Private compressed converted JSON files for parent/runtime read-only parsing (gunzip then JSON parse; **not AEROPKG1**, no audio):

-567 Dec1: `/home/derrick/.dsh/projects/aerobeat/aerobeat-bsgen-service/.tmp/boxing-winter-nights-readonly/7cd3af438226cb06857ec368930d5ce845d4478ae36853ec0298d6f2f09d76d7.json.gz`
-567 newer: `/home/derrick/.dsh/projects/aerobeat/aerobeat-bsgen-service/.tmp/boxing-winter-nights-readonly/f13ddd0ccc58659a699071d3317ce9fa32965e49e7961df83a700ab63a1d102e.json.gz`
-238a Dec1: `/home/derrick/.dsh/projects/aerobeat/aerobeat-bsgen-service/.tmp/boxing-winter-nights-readonly/c08a6ee57015781dd85bb5fe554feba1742b96aa00d6658c2c70d63b2950fef3.json.gz`
-238a newer: `/home/derrick/.dsh/projects/aerobeat/aerobeat-bsgen-service/.tmp/boxing-winter-nights-readonly/a9780eaffd00b71b9f9f20300bc3f35f3926a3909c535480ecb74d826a421520.json.gz`
-16894: `/home/derrick/.dsh/projects/aerobeat/aerobeat-bsgen-service/.tmp/boxing-winter-nights-readonly/1991d43f545f670a22849db14a0335e631feb9669968c027731220416fc7a4d3.json.gz`
-27306: `/home/derrick/.dsh/projects/aerobeat/aerobeat-bsgen-service/.tmp/boxing-winter-nights-readonly/93435d6039c9f5a669d8b215473f3267853ebdb0db1a2729491c81b47e716bc7.json.gz`

No new network/reconstruction/test source or product code changes in this final handoff. Stop after pushing this report.

## Debugging record

Problem: Winter Nights Boxing content appears absent/flat.
Observed symptom: C4 reports no blocks or varied punch heights on Quest.
Root cause: not established; actual selected artifact missing.
Evidence: current converter has guard filtering and forced straight row0; local inspected artifacts do not bind the four observed selections.
Failed approaches: none; no fixes attempted.
Corrective action: obtain exact cached converted key/package/chart binding, then change only demonstrated owning condition in private014.
Verification test: count exact final guards/body/punch target rows, compare trace/source, then compare native received targets.
Related components: service convert/generate; authoring converter; selected package/native runtime (separate lane).
Remaining uncertainty: actual historical branch and persisted/exported package hashes, import settings/modifiers, chart/ruleset/difficulty sequence and all actual counts. Public40 importer tuple is now supplied and its frozen converter conditions verified; that is source identity, not actual selected-output proof.
