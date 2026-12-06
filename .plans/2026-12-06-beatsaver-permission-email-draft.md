# Draft: permission request to BeatSaver

Status: draft only — not sent. Derrick can review and send later.
Owner: DMCA Lead session-8f8f563e-547b-49b1-ab48-49ff357f5109.
Requested by Coordinator43415b9f for Derrick on December 6, 2026.
Bead: aerobeat-web-assembly-2lj8k.
Scope: write this note, verify contact guidance, and commit/push it. No product changes or contact with BeatSaver.
Acceptance: the draft covers browser import, conversion, shared ID-reference playlists, monetization, caching, attribution and written permission. Documentation is the deliverable; code tests and screenshots are not applicable.

## Where to send it

I could not verify a general permissions/licensing email on BeatSaver's website.
The site links its [official BeatSaver Discord](https://discord.gg/rjVDapkMmj).
Ask its staff which email address or contact should receive this request; do not assume a specialist mailbox handles licensing.

The website lists `privacy@beatsaver.com` for privacy questions and `dmca@beatsaver.com` for copyright notices. Neither is identified as a commercial/API permissions contact. Do not address this draft to either without staff guidance.

Sources checked December 6, 2026:
- [Terms of Service](https://beatsaver.com/policy/tos), including the official Discord link, written-permission rule and commercialization restriction. Page states last updated January 6, 2025.
- [Privacy Policy](https://beatsaver.com/policy/privacy), for the privacy-specific address.
- [DMCA Policy](https://beatsaver.com/policy/dmca), for the copyright-notice address.
- [API documentation](https://api.beatsaver.com/docs/) and [API specification](https://api.beatsaver.com/docs/swagger.json), for API capabilities and mirror/load guidance.

## Email draft

**To:** BeatSaver team — permissions contact to be confirmed

**Subject:** Permission request: BeatSaver maps in AeroBeat

Hi BeatSaver team,

I'm Derrick, the creator of AeroBeat, a free/freemium fitness rhythm game for the web and WebXR. Players exercise using a webcam or a VR headset.

Our current BeatSaver import happens in the player's browser through your public API at play time. We never host BeatSaver maps or audio on our servers. We convert the chart data in the browser into AeroBeat exercise and gameplay data.

We'd also like players to build playlists that mix songs from our own catalog with BeatSaver maps, and share those playlists with other players. The BeatSaver entries would store map IDs as references, not copies of the maps or audio. Each player's browser would import the selected map from BeatSaver when they play.

I read your terms about written permission for use and derivative works, and the restriction on commercializing content. I don't want to assume that public API access or browser-only imports give us permission for this use. Could you give us written permission for the parts you can authorize, and clarify these questions?

1. **Import and conversion:** May AeroBeat import maps through the public API in the player's browser and convert their charts into our exercise and gameplay data, without hosting the original maps or audio?
2. **Playlists:** May players create and share mixed playlists that contain BeatSaver map-ID references alongside our catalog songs?
3. **Free, paid and ads:** Is this allowed in a free version, a paid subscription tier, or an ad-supported version? If BeatSaver imports stay free while other AeroBeat features are paid, does that change your answer? Are any commercial permission terms or API fees available?
4. **Caching and API load:** What metadata, downloaded files or converted gameplay data may we cache, where may we cache them, and for how long? What request limits, refresh/deletion rules or other API requirements should we follow?
5. **Mapper permission and credit:** Do we need separate written permission from each mapper for this use and conversion? What mapper/artist credits and links should appear in the game and shared playlists?

We're happy to follow your rate limits, keep requests modest, and add clear mapper attribution and links to the original BeatSaver map pages. Please let us know any other conditions you'd need us to meet.

We understand that your permission would not replace any separate permissions needed from mappers or music rights holders. If someone else handles these requests, could you point me to the right person?

Thanks for your time, and for supporting the mapping community.

Derrick Barra
AeroBeat / Gambit Games LLC

## Review result

All requested questions are covered. No permission has been granted or inferred, no email has been sent, and no product behavior has changed. The standing DMCA watchdog continues separately.
