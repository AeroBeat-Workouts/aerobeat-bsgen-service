# BeatSaver package caching

Active Dec 18 · Assembly yc8kc.1 under yc8kc #1943 · Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb · Maximum safe integer

8:03 PM ET · yc8kc.2 #1943 installed. Guest fffff/package changed from 404 without Cache-Control to 404 with no-store and no ETag. This prevents new misses from hiding completed jobs. Guest b769 returned identical gzip bytes and an empty conditional 304. Both retained public, no-cache, the same strong tag and Vary: Origin, Accept-Encoding. Health passed 6/6 before and after. No CDN, client, data or other route changes. Tracker row yc8kc-errors.

bb75 authorized one API-only install at 7:54 PM ET and received notice before deployment. Vendor c09f254 passed 2/2 at source and 2/2 in ZIP 24196565. Independent reviewer 6934b2e7 verified both actual ZIPs, including 404/503 and unchanged private responses. No outage forced. Lambda settled at 20192984-c294-427e-a597-a0f10cd109f7 with unchanged configuration. Rollback ZIP 4fcda894 retained. Evidence: Pico /tmp/yc8kc2-e5-Po0MSzQr/install.log and post-*.headers. No replay.

Installed at 1:35 PM ET: 1e93710 bundled as 51fd6465, Lambda revision 0be6f131-a949-4f3e-943c-68405260fff3. Exact baseline ZIP 2533f22d retained. Health 6/6 before and twice afterward, configuration unchanged. Actual 860 returned unchanged 358,972-byte gzip, matching tag gave 304 with zero bytes, stale tag returned 200. Vary: Origin, Accept-Encoding. Mandatory revalidation accepted by bb75 and 5ba9 instead of shared freshness. No DNS or CDN changes. Client timing belongs to 5ba9.

Decision: preserve public eligibility checks. A map ID can serve replacement charts and count metadata. Never mark that URL immutable. For public hex BeatSaver IDs only, verify access before returning a validator or 304. Check whether an edge hit can honor current takedowns before enabling shared freshness. 5ba9 owns the client.

At 1:20 PM ET the installed API remains dbd249ca. No API CloudFront alias exists in the account. A fresh shared hit would skip availability, takedown and explicit-content checks. Proposed mandatory revalidation to bb75. Source and local candidate 51fd6465 passed 2/2 each including gzip, changed bytes, 304, errors and private exclusions. Fresh QA f75977e4-758e-4bcd-9e2b-830d6ac8f6ef verified running and returned GO for local revalidation. Real 860 payload (5,453,627 bytes) replayed through the bundled response path: gzip 358,972 bytes even for identity due to the existing Lambda size guard. Matching validators returned empty 304. Changed bytes returned 200. Private and denied responses excluded. Only index.mjs changed. No deployment.

1. Inspect actual routing, query selectors and CORS. Guest 860 returned 200 gzip with Vary: Origin, no Cache-Control or ETag. Counts describe charts, not athletes.
2. Test strong tags on final bytes, gzip and identity, conditional responses and rejection paths. No caching of private uploads, errors or other endpoints. Document final headers and URL in README.
3. Review the built candidate. Notify bb75 before serialized API deployment. Verify health before and after, retain exact rollback, then check conditional requests and CDN behavior. Report limitations to bb75 and 5ba9. Nonvisual tracker row yc8kc-cache.
