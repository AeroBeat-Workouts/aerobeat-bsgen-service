# Focused service tests — teii8

Backend2 • verified • detached checkout pushed to review/paired-014-recordings • parent goal cap Maximum safe integer.

## Diagnosis and plan

Problem: Node file targeting should run the selected cases, not every suite.
Observed symptom: importing the helper alone with argv[2] set to focus-probe exits 2: `unknown suite "focus-probe". Known: all`.
Root cause: selected-musical-baker.test.js imports suite/test from scripts/run-tests.js. Its unconditional main call reads argv and defaults to all. loadSuite then imports every file. Node cannot filter the private case array.
Evidence: `node --input-type=module -e 'process.argv[2]="focus-probe"; await import("./scripts/run-tests.js")'` reproduces without Node discovery or any referral code, ruling both out as causes.
Failed approaches: file selection alone still ran unrelated tests. No previous source fix.
Verification test: helper import should not dispatch. Run the real baker file, select one case by name, and compare normal suite registration and failures with baseline.
Corrective action: keep the existing CLI as the only all-suite entry. Use Node’s built-in test registration for imported cases. No assertion or business logic changes. Document the command in README.
Related files/components: scripts/run-tests.js, README.md. No UI or deployment.
Baseline: 562 passing and five existing referral failures (567 cases). This paired checkout needs `--preserve-symlinks` for the linked content package to find authoring. No dependency changes. Helper import now exits cleanly. The real baker file ran 13/13 and `--test-name-pattern='equal duplicate beats'` ran only 1/1. Full before/after result lines matched exactly, including all five inherited referral failures. Selecting one known failing refund case returned one failure and exit 1. QA 835af29a-f3f1-450c-85db-af1243d5b815 registered running, then independently confirmed the helper import and both focused commands (GO). Added the linked-checkout note as suggested. Referral logic remains out of scope.
