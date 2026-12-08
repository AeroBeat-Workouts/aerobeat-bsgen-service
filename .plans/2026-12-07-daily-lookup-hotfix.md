# Restore daily cached map lookup

Status: ACTIVE. C4 production GO December7 19:06. Bead aerobeat-web-assembly-qut97 (assembly ledger), owner Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb.

## Decision and next check
Restore omitted musicalAnalysisVersion to null in the frozen paired API service. Keep explicit analysis and recording/account behavior. Run existing service/AWS checks, save deployed ZIP rollback, deploy code only via normal route, verify default lookup/package200 for daily IDs15c6,2c785,11b49,1a0b8 plus health/auth/recordings smoke. C4 owns overall client acceptance; don't claim the independent render-freeze diagnosis solved.

## Diagnosis (before editing)
Observed: bsgen inspected actual deployed1wSV ZIP and reported default lookup404 against existing Dec1 cached converted packages. Local paired identity.js115–117 independently confirms omitted version defaults1.0.0. generatorFingerprint includes a non-null version, changing the key; a null version leaves the legacy hash object unchanged. Existing identity tests incorrectly require the new default and do not exercise default normalized recipes against legacy keys. Explicit1.0.0 requests must retain their separate identity.
Expected: an omitted version retrieves the historical catalog, not a newly analyzed variant. Execution: default GET→normalizeRecipe→generatorFingerprint→intermediate/chart key→missing cache entry404→client fallback. bsgen verified legacy S3 converted rows exist/nonempty. Missing cache bytes is therefore contradicted; separate client rendering stalls may remain. No prior repair attempted in this slice. Unknown: installed post-fix behavior until deployment verification. Minimal reproduction: compare normalized omitted and explicit-null keys, then fetch default lookup/package on the live API. Verification: regression pins legacy object/key and explicit analysis separation; actual4daily HTTP200 distinguishes the cache identity issue from client rendering. Smallest fix: change one default literal, not key format, cache rows, converter or permissions.

## Milestones
1. In progress: checkpoint this approved plan, fix default and focused regression.
2. Pending: service/AWS checks and correct frozen-dependency build.
3. Pending: save rollback ZIP/hash/revision, deploy code only and verify4daily200 plus auth/recordings health.
4. Pending: document result, commit/push intended files, update Bead/native evidence and report C4/Integration.

Documentation is this expedited operator-facing plan; no unrelated docs or runtime configuration changes. Native acceptance remains in owning Backend2 session. Screenshot N/A for nonvisual HTTP/cache identity; Integration owns real UI/VR acceptance.

Research child5b02d47b-ee50-47bd-9778-aee497e2119d locates existing paired build/deploy interface read-only while Parent owns code/deployment. No excluded7e83b27 intake, no Kai/whole-main merge. Current source ef771449c6b67d1c1e0445d15b812d2fdd87e9b7; paired recordings/account closure preserved.

ui_fidelity: not_applicable — API-only repair.
