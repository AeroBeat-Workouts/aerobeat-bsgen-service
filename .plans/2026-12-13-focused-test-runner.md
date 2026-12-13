# Focused service tests — teii8

Backend2 • in progress • branch review/paired-014-recordings • parent goal cap Maximum safe integer.

## Diagnosis and plan

Problem: Node file targeting should run the selected cases, not every suite.
Observed symptom: importing the helper alone with argv[2] set to focus-probe exits 2: `unknown suite "focus-probe". Known: all`.
Root cause: selected-musical-baker.test.js imports suite/test from scripts/run-tests.js. Its unconditional main call reads argv and defaults to all. loadSuite then imports every file. Node cannot filter the private case array.
Evidence: `node --input-type=module -e 'process.argv[2]="focus-probe"; await import("./scripts/run-tests.js")'` reproduces without Node discovery or any referral code, ruling both out as causes.
Failed approaches: file selection alone still ran unrelated tests. No previous source fix.
Verification test: helper import should not dispatch. Run the real baker file, select one case by name, and compare normal suite registration and failures with baseline.
Corrective action: keep the existing CLI as the only all-suite entry. Use Node’s built-in test registration for imported cases. No assertion or business logic changes. Document the command in README.
Related files/components: scripts/run-tests.js, README.md. No UI or deployment.
Remaining uncertainty: current full-suite failures and case count. Verify before closing and pushing.
