# Remove leftover under-13 account metadata

Status: SOURCE ONLY approved by Coordinator43415 at16:41ET December4. Do not deploy. Derrick must approve deployment after returning tonight. Keep the separately deployed old-token fix live.
Owner: Backend2/session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb.
Bead: aerobeat-web-assembly-daks5, discovered from djok2.

## Why

Friends' installed test removed a controlled under-13 account. Its Cognito user, athlete and identity/email links disappeared, and the old token correctly got401. Two older social rows remained. Source explains them: music-rights acceptance and an age-change audit written after removal. These contain timestamps and a pseudonymous athlete ID; the audit also retains the under-13 band. The Coordinator says neither has a required legal retention reason here. Exact installed row keys are being captured by Friendsce35 before replay. This is separate from token replay and must not be misreported as new replay writes.

## Smallest source change

Use the existing Friends setAge under-13 branch and existing generic social-store del/query methods. Delete ath#id/rights and all ath#id/audit# rows there. Do not write a new age-band audit after removal. Keep ordinary teen/adult age-change audits. Do not add a route, helper layer, tombstone, new store, retention framework or new Lambda permission. Do not touch unrelated accounts. Existing phone-based SMS consent/optout legal retention is unchanged.

Working source: this isolated review/under13-retention branch, baseline installed service87ddd2b65948d28fefdfba4e8ec72ffc24388c6f. Canonical and frozen service trees stay unchanged. Parent has already committed this plan before product edits.

## Tasks

1. IN PROGRESS — claim and checkpoint; bounded child implements the deletion and focused regression using existing tests.
2. NEXT — verify actual age-route removal deletes rights and multiple prior age audits, does not add a new under-13 audit, preserves another athlete and ordinary teen/adult audit behavior. Existing SMS legal records must remain unchanged.
3. NEXT — run relevant source tests and normal full check; parent reviews diff and reruns the actual combined API regression/build using reviewed provider aa5f21c and vendor c9d8d69.
4. NEXT — document source result, commit/push and send exact source pin to Coordinator. HOLD DEPLOY. Do not claim the installed two-row residue is fixed until a later approved rollout is tested.

Nonvisual API: screenshots do not apply. Synthetic source proof is not installed acceptance. Native acceptance lives in parent session e5a42381; prefix under13-retention.

## Current live version and boundary

Installed JWT fix: unchanged service87ddd2b + vendor c9d8d690781e757b95362b1b8ccd3d836df5c498 + Cognito aa5f21c190624b4ea1712026a459337d45a6557b. Lambda SHA cRTgyoTkOUl38sqXA6TysB5e1+7SFoGJ7hhdZMz/GQ4=, deployed16:27:55ET Active/Successful. This source follow-up MUST NOT replace it now. Source-only retention edits need a new explicit deployment approval; no workers, cloud benchmark, client release or live cleanup.

## Resume

Implement the targeted three-operation deletion in the existing under-13 branch, then regressions. Parent continues Friends' installed JWT checks independently. Source code is the deliverable for daks5 tonight; deployment remains a separate held step.
