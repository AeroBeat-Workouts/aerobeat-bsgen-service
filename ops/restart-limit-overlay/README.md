# Restart limit overlay (l18vb part 1)

Players can start a failed or finished conversion again only 3 times per job in any 24 hours. The job is shared by everyone who asks for the song, so the limit is shared too. Joining queued or running work never counts. Operator backfill is not limited.

- At the limit, POST /v1/picks and /v1/requests answer **429** `{code: "restart_limited", retryable: true, details: {jobId, retryAt, retryAfterSeconds}}`. With a limit of 0, `retryAt` is left out.
- The number is the setting `conversion.restartsPerDay` (`PUT /v1/admin/settings`). It applies on the next press. A missing or bad value means 3.
- To clear one job after an outage: `POST /v1/admin/requests/<jobId>/reset-restarts` with `{"reason": "..."}` (admin only). It does not start the job. To clear many, raise the setting for a day.
- The count is the `restarts` list on the queue row. The write only succeeds if that list is unchanged since it was read, so simultaneous presses cannot pass the limit.

Build: `python3 overlay.py <live index.mjs> <out index.mjs>` (reads this checkout's source). Check: `bundle.test.mjs` and vendor `test/restart-limit.test.js` with `QUEUE_MODULE`, against DynamoDB Local.
Rollback: redeploy the previous live ZIP. Rows keep a harmless `restarts` attribute that older code ignores.
