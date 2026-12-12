# Knee sequence: grab, ready, one strike, recovery

Status: approved source assignment from C4, relaying Derrick at20:24ET on December11.
Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb.
Coordinator: pico/session-43415b9f-d800-4133-977e-393b093a76a8.
Bead: aerobeat-web-assembly-fg1j8. C19 owns renderer/gameplay.
Goal: existing same-session goal; maximum safe integer rounds.

## Current decision and next check

Use the existing four canonical phases, not another runtime clock or choreography format. Proposed durations are prepare2000ms, hold1000ms, descent600ms and recovery800ms. C19 is confirming the contract: rings/grab during prepare, grab complete by holdStart, a READY gap through descentStart, then one target until the real-drop contact, then recovery before ordinary targets resume. The gap is approximately one second and the recovery approximately one beat; no beat-derived scheduler is required unless C19 identifies an actual need.

Every grab-hand profile must start with the LEFT knee and alternate LEFT/RIGHT. Grab hands and knee side are different concepts. Mirror remains the existing consumer transform. Preserve actual drop anchors, at least20seconds between contacts, minimum3 strikes and existing maximum6. Preserve priority, native judging, presentation/grace protection, source audio/raw identity and unrelated lane choreography.

Next passing check: focused regression proves identical left-first alternation in all three hand profiles, the agreed READY interval, exactly one endpoint per cue and full replacement protection through recovery. Then bake the four genuine saved December11 Daily songs with knees enabled and validate actual packages/annotations.

## Diagnosis before edits

Observed source: selected-rulebook-body.js4 defines left-only/both/right-only grab profiles. Lines53-54 choose a constant endpointSide for single-hand profiles, so only the both-hand profile alternates. Existing phases are2000/600/600/800ms, leaving only600ms hold. selected-musical-baker.js22 supplies those phases and the body scheduler rejects any other values. Private replacement windows already cover prepareStart through recoveryEnd; normal editing additionally accounts for presentation and native grace. These are producer policy decisions, not evidence of a renderer clock defect.

Expected: rings first, minimum READY gap, one alternating knee target, respite before normal notes. No prior fix to this newly changed requirement is claimed. Renderer visibility/grab-deadline behavior is C19's separate diagnosis. Unknown: C19's exact current grab deadline and whether it already hides targets until descentStart. Resolve through the shared phase contract, not a parallel producer timer.

Minimal source reproduction: call bakeRulebookKnees with three eligible real drop moments and inspect all profiles; left-only currently produces LEFT/LEFT/LEFT and right-only RIGHT/RIGHT/RIGHT. The focused regression distinguishes producer side selection from renderer/mirror behavior.

## Scope and gates

- Source/test changes only in the owning service, preserving current branch/history. Checkpoint this plan before code changes.
- Advance only selected preset identity for changed selected output; raw generator identity remains unchanged.
- Reuse genuine cached analyzed Daily bundles63ea/a83b/b7aa/18cc. No new raw/model/GPU or cloud operations.
- Keep live lane release dc0ef66/ZIPd8cca8a4/revision4dd64f7b/preset1.2.3/2048MB unchanged. No Root pins or deployment without coherent C4 intake. The canonical review branch contains an optional raw guard that must not be accidentally deployed.
- Relevant existing body/baker/lane checks, real Daily knee-enabled packages and one fresh independent artifact review protect this explicit change. No new security, provenance or unrelated test gates.
- Native acceptance tracker owner is this session; add knee-rulebook-source and knee-daily-native rows. Screenshots are N/A for these nonvisual producer checks; C19/Root own actual visual acceptance separately. Preserve historical rows/build evidence.

## Tasks

1. IN PROGRESS: coordinate canonical phase values with C19; record the diagnosis and baseline checkpoint.
2. PENDING: make the smallest producer/preset change and focused regressions. Do not change raw generation, public DTO, native judgement or mirror implementation.
3. PENDING: exercise actual baker on all four saved real Daily bundles, Flow/Boxing kneesON plus a Mixed/lane coexistence case. Verify counts, alternating sides, phase gaps, spacing, priority, native hashes/bindings and unchanged audio/raw sources.
4. PENDING: fresh independent reviewer inspects the changed source and real output artifacts. Fix only actionable in-scope findings and rerun affected checks.
5. PENDING: document the shared contract in README and this plan, commit/push explicit files, send C19/C4 exact source/artifact handoff. Keep installed acceptance separate.

## References

- C4 knee redesign relay20:24ET and C19 renderer coordination message20:28ET.
- Existing selected-rulebook-body.js, selected-musical-baker.js and selected-musical-profile.js.
- Existing lane plan: .plans/2026-12-11-energy-lane-correction.md; that work still awaits Root videos.
- Genuine inputs: /tmp/aerobeat-lanes-w4hsi-20261211/corrected/{63ea,a83b,b7aa,18cc}-base.json.

## Results and exact continuation

No code changed yet. The live backend and four warmed OFF selections remain unchanged. Resume at the producer regression once the shared phase values are settled; do not replay successful live requests.
