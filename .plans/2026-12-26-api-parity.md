# Reconcile non-recording API behavior

Dec 26 · aerobeat-web-ui-bfbg.25 · a647 for bb75 · source only. Keep DO NOT DEPLOY. Do not change production, Search, IAM, infrastructure or paid jobs. No live calls, generation or release packaging.

1. Compare static installed ZIP 0c899c38 (verified in bfbg.22) against the paired local build 1a799bce. Start from service 1d146c2 and AWS d22d2d4 on review/bfbg25-api-parity. Neither the historical paired-014 branches nor the later Radio refs alone are a replacement for main: e.g. the Radio refs omit recording rights.
2. Select only verified source deltas and tests. Cover profile metrics, email cards, ready charts, selected rulebook, source audio delivery, worker options, launch leasing, Radio and other confirmed runtime differences. Preserve account and recording rights. Report any conflict with held work rather than importing it.
3. Run relevant offline tests, compare the real paired local Lambda with installed behavior, document remaining differences and operator implications, and obtain independent review. Push isolated review refs only, then request bb75 GO. No merge without GO. No deployment.

## Dec 26 · 1:15 PM ET — independent review in progress

Service 85194f1 and AWS 5ad3754 restore the verified runtime changes on review branches. The paired Node 22 Lambda bundle SHA-256 is 8f132e53791f0b3bdbfc2268b61c984e6210ef17ecff3a8bb278106d01e80b19. The installed index and Radio sidecar were read only. Search remains absent. The scheduler needs a sibling radio-years.json for new days; inclusion in a release package is unverified and outside this source-only review.

Offline results: 163 custom service cases, 70 Node-native cases and 10 selected-cache cases passed. The synthetic music fixture replaces a missing ignored ZIP. Level-award assertions now select level badges rather than counting new Radio badges. AWS nightly and station-job checks passed 50/50 after restoring risk emails. The local bundle returned server time, rejected guest station and private profile/data reads, and returned no route for held Search. These checks do not establish installed acceptance. DynamoDB Local was unavailable for the restart integration test.

## Dec 26 · 1:19 PM ET — ready for source merge decision

Reviewer fb66d00b found two missing selected-chart availability fields in completion and poll responses. Service c0c85e4 restores both, including explicit false values. Rebuilt Lambda SHA-256 9dc0388e8606397fa99911787771352498b2ef1ac935dda310e12a3098ed505e differs only by those two conditional fields. Fresh reviewer 998422ac verified the bundle delta against the installed reference and independently passed all 11 selected API checks. Verdict: GO for source/local parity only.

Account and recording regression checks passed 67/67. Adjacent pipeline tests passed 22/22 with verified synthetic source metadata and the installed rulebook expectations: three spaced drop anchors, mode-specific preparations and lane routes returning to 12. No runtime rule was changed to fit a fixture. Only test and documentation changes follow the reviewed build. Await bb75 GO before merging; do not deploy.
