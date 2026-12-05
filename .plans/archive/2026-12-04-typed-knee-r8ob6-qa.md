# Typed knee-priority source QA — GO

QA task: aerobeat-web-assembly-r8ob6 (discovered from tqu6z). Parent owns acceptance and task closure. Scope: Derrick/C4's18:25 approved knee priority and MODE2400/TURN600/STANCE1000, opt-in/defaultOFF, end12 HARD. Owning plan: `.plans/archive/2026-12-04-positive-generated-mixed-package.md`. Parent accepted and closed r8ob6/tqu6z/tc8x4 after verified push and private71 handoff.

## Exact boundary checked

Service23912e058d94cfab169b31f2451b3d863de2d370, isolated `.tmp/tqu6z-service-source`; existing closed-v3 authoring7bf1625d65e0e8396894aacb64148f811228f94f / contentf52a6743c6717064afa7eacae32ce9cdf5ded55c in `.tmp/tqu6z-frozen`. Independently byte-compared every archived file: service159, authoring127, content51; unchanged pinned contracts81/hash16/vendor49/analyzer127 files also match the owning plan's exact commits. Stage package links use this new closure. Old root links/aqda6/71 lanes untouched. No authoring/content codec edit or compatibility rewrite.

## Actual commands/results

```sh
npm --prefix .tmp/tqu6z-service-source run check
node .tmp/tqu6z-frozen/authoring/scripts/validate-musical-variant-planner.js
node .tmp/tqu6z-frozen/authoring/scripts/validate-musical-knee-planner.js
node .tmp/tqu6z-frozen/authoring/scripts/validate-musical-variant-annotations.js
node .tmp/tqu6z-frozen/authoring/scripts/validate-musical-knee-annotations.js
node .tmp/tqu6z-frozen/authoring/scripts/validate-musical-variant-export.js
node .tmp/tqu6z-frozen/authoring/scripts/validate-authored-stance.js
node .tmp/tqu6z-frozen/content/scripts/validate-musical-sidecar.js
node .tmp/tqu6z-frozen/content/scripts/validate-musical-transport-integration.js
```

All PASS. Source403/403; log `.tmp/r8ob6-source-check.log`. The first command was executed equivalently as `npm run check` with the stage as cwd. Existing stance checks cover exact2400/600/1000,7binding/concurrency/knee/forward negatives,52finish12 prefixes,19stance negatives. Closed unknown/missing/extra/binding gates remain rejected; v3 is SUPPORTED, not an unknown version. Existing transport covers annotation v1/v2/v3 load/reload/clear.

Read-only Node assertion batches ran from the stage (`node --input-type=module` via stdin), using existing `inspectAuthoredPackageExport`, `validateRuntimePackage`, `createAeroContentRuntime.loadPersistenceHandle/reload/getMusicalVariants/readAsset`, and the normal `collectMusicalVariantReservations`. Results: `.tmp/r8ob6-packet-check.json` and `.tmp/r8ob6-identity-check.json`. No new runner/framework/schema/gate or CPU-analysis replay.

## Actual packet and historical compatibility

NEW `.tmp/typed-knee-priority-6b55-Hard/typed-knee-priority-6b55-hard-v3.aeropkg`: SHA256 **958670ecb0f07232f95e81b93c4843cf94f1ce13a9e62ebd5d8d0041b61aebf6**,11,731,430bytes. Strict inspect/load/reload PASS with final consumer. Full strict package equals original unmodified6b55Hard input, including all1289events/4charts and package hash `sha256:7f1d195ad31c2a136f72673c4964f0bebcb632d82a2d54d42ed5655783dfb326`. Every asset is byte-exact;10,974,157audio bytes match original package AND an original ZIP entry, audio SHAbeb038528522b98dd48b8d8db456c5258093ac7047dec69590ed2010cf8835af. Source ZIP/input digests independently match summary.

Same packet:8Mixed MODE cuts with2400ms cues,8ninety TURN cuts with600ms cues (two complete excursions ending12, all strictly before259000ms),0full-circle cuts, one knee per alternative left/both/right profile. Each retains phases64800/66800/67400/68000/68800ms and exact analyzed contact+lead once. All1289full ordinary spans and complete root chart bindings match the actual collector; no ordinary hand/global conflicts. Checked ALL120global-window pairs and48global/knee-profile pairs: disjoint over preparation THROUGH recovery. Both-hand global reservations retain every requested profile's full knee window. No ordinary note moved/deleted, no leg fallback. StanceActions empty:1000ms stance is proved by existing contract tests, not invented actual stance detection.

Immutable old plain15e09 metadata-v1 packet (ed4722d5…) and cached annotation-v2 packets276b30d4… /029e0d18… /b6d302b2… retain exact historical binary hashes and all strict-load/reload/assets with FINAL consumer. They are historical compatibility fixtures, NOT new typed acceptance. Existing transport separately verifies annotation-v1. Direct imports of historical f17f349 identity versus final stage show EXACT normal generator/intermediate(queue)/converter/chart hashes for default and nondefault recipes. Direct701a23b comparison also preserves v1/v2 normalized shape and all hashes. New3.0.0 typed selection misses old v2 identity through the EXISTING semantic recipe fingerprint; converter identity unchanged. Full values retained in identity result, not merely default-null assertions.

## Disposition

GO for SOURCE/local-built backend DATA slice. No demonstrated in-scope failure. Relevant complexity is bounded: same68s knee window appears in three alternative profiles; a unique-window projection could reduce duplicate occupancy inputs, but existing baker merges them and three-profile bounds make that cleanup unnecessary here. Keep the direct implementation; no second cache/flag/planner/provenance layer.

No media/binary/raw arrays/private fields committed. No source/link edits, new inference/media/analysis, network validation/browser/hardware/cloud/deploy/default activation. Screenshot N/A backend. Actual artifact came from coder's fresh normal typed producer; this QA independently READ it, not reran its analyzer. Local data is NOT installed UI, physical reach/tuning or acoustic-quality acceptance.1059c excluded; no commercial/public redistribution grant. Knee/Ghost/design-look and publication holds remain with parent. Only this short QA note is owned for commit/push; parent closes r8ob6/tqu6z/tc8x4 after acceptance.
