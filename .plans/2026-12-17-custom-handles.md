# Claim a custom handle on save

Backend2 · aerobeat-web-ui-agyb.1 under #420 · local R2 only · Maximum safe integer

Derrick at 4:14 PM ET: “give the athlete the option to set their own handle... Would there be any issues with that?” Coordinator bb75 assigned backend. No deployment. Report first; deployment needs separate clearance, legacy name reconciliation and health checks.

1. In progress: keep the existing signed-in PUT, age rules, filter, 30-day cooldown and numbered public identity. Claim the case-insensitive base name with the profile and numbered lookup atomically. Return 409 handle_taken to a losing save. Preserve existing identities.
2. Pending: exercise simultaneous saves, validation, rename and deletion on synthetic local accounts. Verify AWS transaction construction locally, not on live data. Document API and send candidate pins to UI ca2d.
3. Pending: fresh local review, record results and push scoped changes. No UI or release edits.

References: assembly Friends design and UI account ceremony plans. Service owns domain, local store and handler. Vendor AWS owns DynamoDB writes. Screenshot N/A for backend. Acceptance owner session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb, row agyb-handle.
