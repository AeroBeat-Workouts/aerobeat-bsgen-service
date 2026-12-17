# Correct one playlist song’s display metadata

Backend2 · assembly mw7f / #260 · local only · Coordinator approved December 17 at 2:42 AM ET. No AWS, deployment or production edits. Derrick must approve live writes separately.

1. Checkpoint main at 726f065 before implementation. Reuse playlist title permissions, status rules and audit convention. PATCH /v1/admin/playlists/:id/songs/:provider/:mapId accepts title, artist or both, trimmed 1–200. Require a single matching song. Preserve identity, order, calendar, review and evidence. No write for identical values.
2. Parent implements domain, handler and README. Worker tests the route using existing playlist harness. Verify local built HTTP with synthetic data, including denied and invalid edits, persistence and no-op. Independent review before handoff. Nonvisual acceptance: session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb keys song-edit-preserve and song-edit-reject.
3. Push scoped work, update assembly Bead, report results and stand by. No historical data corrections.
