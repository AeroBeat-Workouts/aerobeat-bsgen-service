# Restore recording export and erasure

Dec 26, aerobeat-web-ui-bfbg.24, a647 for bb75. Source only. Keep the main deployment hold. No production checks, deployment, IAM, metered analysis, UI or Search work.

1. Compare installed ZIP 0c899c38 (verified in bfbg.22) and current paired source. The installed account export and deletion use recordings; service 83d66b3 and AWS 4ca64d9 omit them. Identify other live differences without importing unrelated branches.
2. Use review/bfbg24-recording-rights. Lead owns service (reference 71e6e8e) and integration; AWS worker owns storage and Lambda composition (reference a3d75cf). Preserve current behavior and installed privacy boundaries.
3. Exercise self-only media and analysis export, deletion, isolation and retry using existing offline tests and paired local Lambda. Record actual results and parity gaps here and in README. Get fresh independent QA, push isolated refs and request bb75 GO before any merge. No deployment.
