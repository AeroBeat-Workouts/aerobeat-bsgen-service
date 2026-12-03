// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { summarizeReviewQueue } from "../src/domain/dmca-review.js";
import { createApi } from "../src/api/handler.js";

suite("DMCA human review queue");
const now = Date.parse("2026-12-06T23:00:00Z"); // Sunday; review targets do not pause on weekends.
const row = (id, hours, extra = {}) => ({ id, status: "received", receivedAt: new Date(now - hours * 3600000).toISOString(), items: [], ...extra });

test("pending suspicious/unresolved claims remain visible oldest first with operational deadlines", async () => {
  const notices = [row("new", 1), row("overdue", 48), row("due", 4), row("escalate", 24)];
  const before = structuredClone(notices);
  const q = summarizeReviewQueue(notices, { now });
  assert.deepEqual(q.notices.map((n) => [n.id, n.urgency]), [["overdue", "overdue"], ["escalate", "escalate"], ["due", "review_due"], ["new", "new"]]);
  assert.equal(q.pending, 4);
  assert.equal(q.escalated, 2);
  assert.equal(q.overdue, 1);
  assert.ok(q.notices.every((n) => n.requiresHumanReview && n.requiresTargetResolution));
  assert.equal(q.notices[0].reviewDeadlineAt, new Date(now).toISOString());
  assert.equal(q.clock, "elapsed hours, including weekends");
  assert.deepEqual(notices, before); // Listing is never rejection, action or data mutation.
});

test("queue excludes finished claims and does not expose claimant contacts or evidence", async () => {
  const q = summarizeReviewQueue([row("review", 2, { items: [{ kind: "song", key: "upload:test" }], claimant: { email: "private@example.invalid", address: "Private fixture address" }, work: "private evidence" }), row("closed", 80, { status: "closed" }), row("actioned", 30, { status: "actioned" }), row("counter", 30, { status: "counter_received" })], { now });
  assert.equal(q.pending, 1);
  assert.equal(q.notices[0].requiresTargetResolution, false);
  assert.doesNotMatch(JSON.stringify(q), /private@example|Private fixture|private evidence|claimant/);
});

test("missing receipt dates are surfaced for human correction rather than silently dropped", async () => {
  const q = summarizeReviewQueue([row("recent", 1), { id: "missing", status: "received" }], { now });
  assert.equal(q.missingTimestamp, 1);
  assert.equal(q.notices[0].id, "missing");
  assert.equal(q.notices[0].urgency, "timestamp_missing");
  assert.equal(q.notices[0].reviewDeadlineAt, null);
});

test("empty queues and future receipt-clock skew do not manufacture overdue claims", async () => {
  assert.equal(summarizeReviewQueue([], { now }).pending, 0);
  const q = summarizeReviewQueue([row("future", -1)], { now });
  assert.equal(q.notices[0].ageHours, 0);
  assert.equal(q.overdue, 0);
});

test("actual API queue route requires admin identity before reading protected notices", async () => {
  let reads = 0;
  const api = createApi({ pipeline: /** @type {any} */ ({}),
    resolveIdentity: async (token) => token === "admin" ? { subject: "reviewer", tier: "admin", verified: true } : token === "user" ? { subject: "athlete", tier: "paid", verified: true } : null,
    dmca: /** @type {any} */ ({ list: async () => { reads++; return [row("needs-human-review", 30, { claimant: { email: "private@example.invalid" } })]; } }),
  });
  const request = (authorization) => ({ method: "GET", path: "/v1/admin/dmca/review-queue", headers: authorization ? { authorization } : {} });
  assert.equal((await api.handle(request(undefined))).status, 401);
  assert.equal((await api.handle(request("Bearer user"))).status, 403);
  assert.equal(reads, 0);
  const result = await api.handle(request("Bearer admin"));
  assert.equal(result.status, 200);
  assert.equal(reads, 1);
  assert.equal(result.body.notices[0].id, "needs-human-review");
  assert.doesNotMatch(JSON.stringify(result.body), /private@example/);
});
