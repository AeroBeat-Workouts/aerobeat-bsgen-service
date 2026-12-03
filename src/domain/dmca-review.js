// @ts-check
// A protected operator view, not an automated judgement of a claim's merits.
const HOUR = 60 * 60 * 1000;
export const REVIEW_TARGET = Object.freeze({ firstReviewHours: 4, escalationHours: 24, maximumHours: 48 });

/** @param {any[]} notices @param {{now?: number}} [options] */
export function summarizeReviewQueue(notices, { now = Date.now() } = {}) {
  const pending = notices.filter((n) => n.status === "received").map((n) => {
    const received = Date.parse(n.receivedAt);
    const known = Number.isFinite(received);
    const ageHours = known ? Math.max(0, (now - received) / HOUR) : null;
    const urgency = ageHours === null ? "timestamp_missing" : ageHours >= REVIEW_TARGET.maximumHours ? "overdue" : ageHours >= REVIEW_TARGET.escalationHours ? "escalate" : ageHours >= REVIEW_TARGET.firstReviewHours ? "review_due" : "new";
    return {
      id: n.id, status: "received", receivedAt: known ? new Date(received).toISOString() : null,
      ageHours, urgency, requiresHumanReview: true,
      requiresTargetResolution: !Array.isArray(n.items) || n.items.length === 0,
      reviewTargetAt: known ? new Date(received + REVIEW_TARGET.firstReviewHours * HOUR).toISOString() : null,
      escalateAt: known ? new Date(received + REVIEW_TARGET.escalationHours * HOUR).toISOString() : null,
      reviewDeadlineAt: known ? new Date(received + REVIEW_TARGET.maximumHours * HOUR).toISOString() : null,
    };
  }).sort((a, b) => (b.ageHours ?? Infinity) - (a.ageHours ?? Infinity) || String(a.id).localeCompare(String(b.id)));
  return {
    owner: "designated agent", clock: "elapsed hours, including weekends", targets: REVIEW_TARGET,
    pending: pending.length,
    escalated: pending.filter((n) => n.urgency === "escalate" || n.urgency === "overdue").length,
    overdue: pending.filter((n) => n.urgency === "overdue").length,
    missingTimestamp: pending.filter((n) => n.urgency === "timestamp_missing").length,
    notices: pending,
  };
}
