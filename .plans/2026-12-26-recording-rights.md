# Restore recording export and erasure

Dec 26, aerobeat-web-ui-bfbg.24, a647 for bb75. Source only. Keep the main deployment hold. No production checks, deployment, IAM, metered analysis, UI or Search work.

1. Compare installed ZIP 0c899c38 (verified in bfbg.22) and current paired source. The installed account export and deletion use recordings; service 83d66b3 and AWS 4ca64d9 omit them. Identify other live differences without importing unrelated branches.
2. Use review/bfbg24-recording-rights. Lead owns service (reference 71e6e8e) and integration; AWS worker owns storage and Lambda composition (reference a3d75cf). Preserve current behavior and installed privacy boundaries.
3. Exercise self-only media and analysis export, deletion, isolation and retry using existing offline tests and paired local Lambda. Record actual results and parity gaps here and in README. Get fresh independent QA, push isolated refs and request bb75 GO before any merge. No deployment.

## Local results

The Coordinator split non-recording parity into linked P1 aerobeat-web-ui-bfbg.25. Both Beads must resolve before lifting the hold. This port does not include body metrics, email cards, ready-chart, selected rulebook changes, source audio delivery, worker options, launch leases or Radio.

Service 29864e3 and AWS 0575ba0 (runtime 2b1302e) restore private storage, recording routes, export and erasure. The older AWS adapter allowed raw chunks through ordinary playback signing. The media regression exposed this mismatch. Applied the installed behavior from service ef77144 and AWS 7ce7954: only account export explicitly requests a source chunk.

Offline: 67 service cases plus 11 admission tests and 60 AWS cases passed. The ten paired Lambda source cases include byte-identical owned media and unfinished chunks, personal analysis, second-account isolation, deletion before identity removal and retry after a failed cleanup write. No real account or paid job was used.

Local bundle SHA256 1a799bcec389853b09ef49e979155fb911dc7fcc9ad5b5a6cd423c00b630d96f returned 401 for anonymous and admin callers on all three routes (6/6). The recording route checks account standing first, so the offline fixture supplied an empty loopback DynamoDB response. No installed runtime claim.

Fresh reviewer dfcf7860-fd53-4817-93a9-31a603a247bc: GO for source only. Independently reran 10 composition and 8 media cases (all passed) and compared the built recording paths against installed code. No actionable mismatch. Await bb75’s decision before merging; retain both deployment warnings.
