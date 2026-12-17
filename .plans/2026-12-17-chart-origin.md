# Manual BeatSaver chart choice

In progress · Backend2 · assembly 0ruxr.44 / #1566 · service ticket requested from 839 · Maximum safe integer

Decision: add an opt-in package read, not a new generation path. Release 467 owns the control and label. No deployment. First check: request Hard against a local BeatSaver archive and verify the converted chart uses the mapper's Hard file, never a neighboring level. A missing Hard must return an explicitly marked AeroBeat package.

## Scope

1. Preserve package access, eligibility, takedown, timeout and cache checks. Use only the existing BeatSaver lookup and archive. No paid calls, job submission, bsgen, regeneration, cache writes or cache bust. Omission keeps today's response. Auto and Easy remain AeroBeat-only.
2. On explicit original preference, match Standard Normal, Hard, Expert or ExpertPlus exactly. Return the requested playable original with source timing, or label the cached generated fallback. Never reuse generated annotations on different notes. Confirm selected-v1 in-memory annotation scope with Coordinator before applying it.
3. Document fields in README. Exercise local baseline, selected-v1 and fallback through the package handler with real conversion and stubbed external I/O. Verify package integrity, unchanged defaults and no extra provider calls. Fresh independent review, scoped push and handoff to 467 and Coordinator. Installed verification requires a separate coordinated release.

References: December 12 generated chart service decisions; assembly 0ruxr.44; session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb acceptance keys origin-baseline, origin-selected, origin-fallback (nonvisual HTTP, screenshots N/A). Installed source-audio and archive reuse paths differ from main; verify the local candidate against the last installed bundle rather than replacing those paths.
