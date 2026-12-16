# Public package timeouts — 4781l (mwfaq / 9qn7g)

In progress. Backend2 e5a42381; maximum safe integer rounds. Coordinator approved API-only correction. Next: test ordinary guest base GET for 133b. No cache bust, generation or worker changes.

Problem: RC019 guest Flow Hard stopped between 473a and 133b instead of continuing. Second package GET 403 at 9:34:30 AM ET after 4491 ms. Matching Lambda d0d6cacc ran 4355 ms. Prior GET 200. No prior fix attempted. The deployed handler returns bytes directly. BeatSaver ZIP range timeout after four seconds becomes available:false then forbidden_tier. This path explains the delay better than instant premium denial; exact upstream response unlogged.

1. Test and correct vendor-aws src/song-info.js and service src/api/handler.js. Only cached public packages with fresh safe metadata and known available safe catalog match may survive a range timeout. Otherwise retryable 503 on timeout. Preserve explicit blocks, takedown and premium. Document in README.
2. Check API-only artifact against installed ZIP, health before/after guarded code update and ordinary base GET. Fresh review. No visual change. 4a82 owns one RC019 Dec12 Hard rerun after handoff. Report to Coordinator and 467; commit and push.
