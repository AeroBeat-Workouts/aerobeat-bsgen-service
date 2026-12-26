# Reconcile non-recording API behavior

Dec 26 · aerobeat-web-ui-bfbg.25 · a647 for bb75 · source only. Keep DO NOT DEPLOY. Do not change production, Search, IAM, infrastructure or paid jobs. No live calls, generation or release packaging.

1. Compare static installed ZIP 0c899c38 (verified in bfbg.22) against the paired local build 1a799bce. Start from service 1d146c2 and AWS d22d2d4 on review/bfbg25-api-parity. Neither the historical paired-014 branches nor the later Radio refs alone are a replacement for main: e.g. the Radio refs omit recording rights.
2. Select only verified source deltas and tests. Cover profile metrics, email cards, ready charts, selected rulebook, source audio delivery, worker options, launch leasing, Radio and other confirmed runtime differences. Preserve account and recording rights. Report any conflict with held work rather than importing it.
3. Run relevant offline tests, compare the real paired local Lambda with installed behavior, document remaining differences and operator implications, and obtain independent review. Push isolated review refs only, then request bb75 GO. No merge without GO. No deployment.
