# Restore cached downloads and enable guest Flow

Status: COMPLETE for the two C4-approved API repairs. Production checks passed December7,2026. Backend2 owner: session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Coordinator: session-43415b9f-d800-4133-977e-393b093a76a8. Owning assembly Bead: aerobeat-web-assembly-qut97.

## Outcome
The four daily songs download from their original cache again. Guests can pick cached songs and request a genuinely uncached song through the server. One real cold request completed and its package downloaded. The separate browser/VR frame-freeze investigation remains Integration's work; this API result does not pass that UI acceptance.

## Decision and cause
The installed API changed an omitted musicalAnalysisVersion to1.0.0. That added analysis to the recipe fingerprint, so existing December1 packages were looked up under different keys. Their bytes were present; the default recipe was wrong. Checkpoint3151889 recorded the diagnosis before editing. Source225118b restores omitted analysis to null and tests its exact legacy key; explicit1.0.0 remains separate. Analysis-focused fixtures now request it explicitly.

C4 approved the first code-only repair at19:06 and the second, public Guest Flow intake, at19:20 after the first was verified. Reuse the existing handler, queue, provider checks and generation worker. No new cache, framework, account surrogate or service was needed.

## Completed work
1. Restored the omitted default; first installed buildbljj passed all four daily lookups and packages at19:21.
2. Applied ONLY edde4b2→3d34c1c→1083212→dce3d56 as e4c3faf/65ead76/cd1f86e/1843f5f. Bounded adaptatione527692 keeps the frozen supported-v1 schema, corrects imported fixtures and carries explicit supported selection through GET parsing. Existing recording/account blocks and null-default identity remain. EXCLUDE7e83b27, unrelated main/Kai and newer selected-v1 ancestors. Details: docs/paired-014-guest-intake.md.
3. Passed service477/477 plus admission11/11; AWS182/182; worker-runtime9/9; actual Node22 bundle/import smoke. Unavailable emulators were explicitly skipped, not passed. Frozen dependency loader is required; plain canonical-sibling tests are not equivalent.
4. Built and deployed the frozen paired ZIP, source37f60a687a2f28802b72d38cfef47a36a531d2dc. It has690inputs and994785bytes. AWS48afbc2, Cognitoaa5f21c and Stripe64852a9 stayed fixed. The exact built source was pushed and verified on origin/review/paired-014-recordings.
5. After the second deploy, all default lookup/package calls returned200/cachehit for15c6,2c785,11b49,1a0b8, with matching package-SHA headers and4.5–6.2MB actual payloads. GET me/data/recordings stayed401 and OPTIONS204. Anonymous cached POST/picks and POST/requests both returned200/done with counted:false.
6. Completed ONE real cold anonymous POST/picks for known-public15c6 with seed43. Both matching lookup/package were404 beforehand. Job293a2ab4-e978-4a86-b0c3-8b6909cf2a46 returned202 in3.521s; poll200 progressed queued→leased at298.778s→done at584.122s, attempts1. The same-recipe package returned200,7043812bytes, five packages, valid converted-chart schema and matching SHA. Total9m47.816s. No duplicate cold POST, paid account or recording job.

## Installed target and rollback
Current Lambda codeSHA: `2YE2fFSwysPCzUxIWNq7QBsxL5/Bjks9yWM+gl4wcSE=`. Revision: `c790cd4c-7f19-41ee-9468-0f1158cd4098`, Active/Successful. Both updates changed code only. Fresh before/after checks matched Environment, Role, Runtime, Handler, MemorySize, Timeout, Architectures, Layers and VpcConfig.

Use the existing AWS_PROFILE=aerobeat and revision-guarded Lambda code-update route. Do NOT run the infrastructure-wide ops/deploy.sh for a code repair. Original1wSV and immediate-priorbljj ZIPs were downloaded from the actual installed function and SHA-verified before mutation. Private rollback/configuration files remain in the AWS root under .tmp/daily-hotfix and .tmp/guest-flow, mode0600; never commit them. The older m3yN pre-paired backup is NOT this release's immediate rollback.

The read-only daily guard used the ACTUAL paired service root. It matched the December1 fingerprintae4c and all eight today/tomorrow metadata/package GETs before deployment. Another owner's19:45 run saw one HTTP502 on11b49 metadata. No deployment occurred then. Direct metadata/package returned200 at19:47; all eight passed again at19:49. Lambda19:43–19:48 had35events/12reports, no error/timeout/runtime failure, max240MB of1024MB. The isolated502's root cause is unproven; do not label it fixed or hide it.

## Worker timing and cost
The normal existing overflow launched one on-demand g6.xlarge, i-07627eaaa7637df94, at19:52:51. Cloud-init started its worker at19:55:48. Its actual user data matched API version1.5.3, weights9616d0…958f235c, converter105a65b55f8c, MIN_PRIORITY1 and IDLE_MINUTES10. No manual worker, Spark service, launch-template, IAM or environment change was made.

At the published$0.8048/hour compute rate, package-ready compute is approximately$0.13. The normal automatic idle/shutdown was actually observed at20:14:48: instance state shutting-down, with no manual stop command. Roughly22minutes from launch through shutdown is approximately$0.29 compute total. This is an estimate, not a final metered bill; storage, transfer and taxes are separate. The normal ten-minute idle policy plus shutdown delay worked; no always-on test service remains. Keep the useful generated seed43 cache entry.

## Evidence and follow-ups
Native acceptance belongs to the owning Backend2 session, row keys p0-daily-default-cache-installed and public-guest-flow-installed. Both have actual installed results. Historical A16/full-recording/Kai rows remain separate and are not repinned to a new build without rerunning them. Screenshot N/A: API-only work. ui_fidelity: not_applicable.

Actual receipts are in the AWS root: .tmp/daily-hotfix/installed-http-result.json and .tmp/guest-flow/cold-{submission,progress,result}.json. Parent collected all relevant build/test/deploy jobs and both coder results; no unfinished child work remains. Source477 log: /tmp/paired-014-guest-intake-check-final.log. Normal source tree retains its pre-existing untracked node_modules link.

Integration owns browser/VR freezes. C4/bsgen own separate nightly prevention Bead2yuve, including priority0 worker compatibility, bounded backfill and real health alerts. It needs its own usable source handoff and explicit deployment/configuration GO; no partial nightly code was taken here. Deferred7e83b27 remains Beadj6w1s. Earlier Kai vendor erasure limitation remains separate follow-up4uwnw; no Kai work was reopened.
