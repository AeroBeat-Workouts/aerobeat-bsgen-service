# Larger Home covers for existing Daily playlists

Dec 17 · Backend2 · assembly mkya7 with UI z0vt · in progress

Derrick approved hosting opener artwork for existing playlists. Home enlarges a thumbnail that is normally only 256 pixels wide. The original archive has larger artwork for some songs, including today's 630-pixel image. Keep the existing thumbnail for small displays and fallback. Do not fetch song archives on Home.

1. Done: strong-read all 61 existing records. Supplied the cover Lead with opener IDs, version hashes from the thumbnails and pinned archive URLs. Pico scratch: /tmp/mkya7-ZCIQb16E. Spark C CPU only.
2. Add optional `coverLarge: {webp, ktx2}` with absolute HTTPS URLs to the public playlist projection. Test populated, absent and removed records. Document the field in README. Keep the deployment limited to the installed API plus the projection and artwork GET. No stable cross-origin asset host was found. Signed links expire and website synchronization deletes unmanaged files. Use existing private chart storage and binary API responses. Only serve the exact linked file of a released playlist, checking the opening song for takedowns. Eleven local playlist, discovery and chart tests passed. Installed checks pending.
3. Verify both files per opener against the handoff and upload with SHA-256 checksums. Use existing hosting without permissions changes. Confirm browser access and response bytes before exposing links. Update only the new field conditionally against fresh data.
4. Compare strong reads and installed Daily, Archive, Popular and detail responses before and after. Preserve schedule, moderation, tombstones, song metadata, order and all other fields. Revert only matching new fields if necessary. Have a fresh reviewer inspect installed behavior. Hand off to z0vt for actual Home checks.

Acceptance tracker: session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb, mkya7-assets and mkya7-api. This is not a playlist publication or gameplay change.
