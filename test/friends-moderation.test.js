// Real local-store regressions discovered by scripts/run-tests.js.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test as registerTest } from "../scripts/run-tests.js";
import { createLocalSocialStore } from "../src/local/settings-picks.js";
import { createFriendsModeration, getFriendsModeration } from "../src/domain/friends-moderation.js";

const AT = "2026-12-03T12:00:00.000Z";
const snapshot = { handle: "Reported#1234", changedAt: AT };
const cases = [];
const test = (name, fn) => cases.push({ name, fn });
async function fixture(fn) {
  const root = await mkdtemp(join(tmpdir(), "friends-moderation-"));
  const social = createLocalSocialStore({ root });
  const resets = [];
  const resetReportedHandle = async (target, value) => { resets.push({ target, snapshot: value }); return { reset: true }; };
  const service = createFriendsModeration({ social, resetReportedHandle, now: () => Date.parse(AT) });
  const put = (id, extra = {}) => social.put(`report#${id}`, "report", { id, reporter: "reporter", target: "target", reason: "offensive_handle", handleSnapshot: snapshot, status: "open", at: AT, ...extra });
  try { await fn({ social, service, resets, put, resetReportedHandle }); } finally { await rm(root, { recursive: true, force: true }); }
}
const invalid = fn => assert.rejects(fn, { code: "invalid_request" });

test("ordinary open/actioned/dismissed and historical closes never strike", () => fixture(async ({ put, service, social, resets }) => {
  for (const status of ["open", "actioned", "dismissed"]) {
    await put(status);
    const r = await service.closeReport(status, { status }, "admin");
    assert.equal(r.status, status);
  }
  for (const status of ["actioned", "dismissed"]) {
    await put(`old-${status}`, { status });
    const r = await service.closeReport(`old-${status}`, { decision: "uphold_handle" }, "admin");
    assert.equal(r.status, status);
    assert.equal(r.finalDecision.decision, null);
  }
  assert.equal(resets.length, 0);
  assert.deepEqual(await getFriendsModeration(social, "target"), { strikes: 0, warnings: 0, restricted: false });
}));

test("upheld handle uses stored snapshot, records metadata and retries only chosen decision", () => fixture(async ({ put, service, social, resets }) => {
  await put("a");
  const r = await service.closeReport("a", { decision: "uphold_handle", reason: " confirmed " }, "principal-subject");
  assert.equal(r.finalDecision.actor, "principal-subject");
  assert.equal(r.finalDecision.reason, "confirmed");
  assert.equal(r.status, "actioned");
  assert.deepEqual(resets, [{ target: "target", snapshot }]);
  const retried = await service.closeReport("a", { decision: "reporter_abuse" }, "different-admin");
  assert.deepEqual(retried.finalDecision, r.finalDecision);
  assert.equal((await service.closeReport("a", { status: "open" }, "admin")).status, "actioned");
  assert.equal(resets.length, 1);
  assert.equal((await social.get("report#a", "report")).finalDecision.decision, "uphold_handle");
  assert.deepEqual(await getFriendsModeration(social, "target"), { strikes: 1, warnings: 1, restricted: false });
  assert.equal((await getFriendsModeration(social, "reporter")).strikes, 0);
}));

test("duplicate reported conduct counts once, generation separates later conduct", () => fixture(async ({ put, service, social, resets }) => {
  for (const id of ["one", "duplicate"]) {
    await put(id);
    await service.closeReport(id, { decision: "uphold_handle" }, "admin");
  }
  assert.equal(resets.length, 1);
  assert.equal((await getFriendsModeration(social, "target")).strikes, 1);
  await put("new-generation", { handleSnapshot: { ...snapshot, changedAt: "2026-12-04T00:00:00Z" } });
  await service.closeReport("new-generation", { decision: "uphold_handle" }, "admin");
  assert.deepEqual(await getFriendsModeration(social, "target"), { strikes: 2, warnings: 2, restricted: false });
  await put("third-handle", { handleSnapshot: { handle: "OtherReported#9876", changedAt: null } });
  await service.closeReport("third-handle", { decision: "uphold_handle" }, "admin");
  assert.deepEqual(await getFriendsModeration(social, "target"), { strikes: 3, warnings: 2, restricted: true });
}));

test("reporter abuse first two warn, third restricts; standing survives profile deletion", () => fixture(async ({ put, service, social }) => {
  await social.putProfile("reporter", { enabled: true });
  for (let n = 1; n <= 3; n++) {
    await put(`abuse-${n}`, { reason: "harassment" });
    await service.closeReport(`abuse-${n}`, { decision: "reporter_abuse" }, "admin");
    assert.deepEqual(await getFriendsModeration(social, "reporter"), { strikes: n, warnings: Math.min(n, 2), restricted: n >= 3 });
  }
  await social.deleteProfile("reporter");
  await social.putProfile("reporter", { enabled: false });
  await social.del("ath#reporter", "friend#target");
  assert.deepEqual(await getFriendsModeration(social, "reporter"), { strikes: 3, warnings: 2, restricted: true });
}));

test("already-safe handle is not reset but original confirmed conduct still counts", () => fixture(async ({ social, put }) => {
  await put("stale");
  const service = createFriendsModeration({ social, resetReportedHandle: async (target, value) => {
    assert.equal(target, "target"); assert.deepEqual(value, snapshot); return { reset: false };
  } });
  await service.closeReport("stale", { decision: "uphold_handle" }, "admin");
  assert.equal((await getFriendsModeration(social, "target")).strikes, 1);
}));

test("invalid decisions/body/combinations and missing snapshot reject without effects", () => fixture(async ({ put, service, social, resets }) => {
  await put("invalid");
  for (const body of [null, [], {}, { status: "resolved" }, { decision: "unknown" }, { decision: null }, { decision: "uphold_handle", status: null }, { decision: "reporter_abuse", status: "dismissed" }, { decision: "uphold_handle", status: "open" }, { status: "dismissed", reason: 123 }, { status: "actioned", reason: "x".repeat(1001) }, { decision: "uphold_handle", actor: "spoof" }]) {
    await invalid(() => service.closeReport("invalid", body, "admin"));
  }
  await invalid(() => service.closeReport("invalid", { status: "actioned" }, ""));
  await put("legacy", { handleSnapshot: null });
  await invalid(() => service.closeReport("legacy", { decision: "uphold_handle" }, "admin"));
  await service.closeReport("legacy", { status: "actioned" }, "admin");
  await put("anonymous", { reporter: null });
  await invalid(() => service.closeReport("anonymous", { decision: "reporter_abuse" }, "admin"));
  await put("wrong-reason", { reason: "cheating" });
  await invalid(() => service.closeReport("wrong-reason", { decision: "uphold_handle" }, "admin"));
  assert.equal(resets.length, 0);
  assert.equal(await social.owner("moderation-report#invalid"), null);
}));

test("failed strike materialization retries chosen side effect without resetting again", () => fixture(async ({ put, social, resets, resetReportedHandle }) => {
  await put("failure");
  let fail = true;
  const injected = { ...social, async put(pk, sk, value) {
    if (pk.startsWith("moderation#") && fail) { fail = false; throw new Error("injected put failure"); }
    return social.put(pk, sk, value);
  } };
  const service = createFriendsModeration({ social: injected, resetReportedHandle });
  await assert.rejects(() => service.closeReport("failure", { decision: "uphold_handle" }, "admin"), /injected/);
  const r = await service.closeReport("failure", { status: "dismissed" }, "admin");
  assert.equal(r.finalDecision.decision, "uphold_handle");
  assert.equal(resets.length, 1);
  assert.equal((await getFriendsModeration(social, "target")).strikes, 1);
}));

test("failure after successful reset recovers strike even when retry returns reset:false", () => fixture(async ({ put, social }) => {
  await put("after-reset");
  let calls = 0;
  let fail = true;
  const service = createFriendsModeration({ social: { ...social, async claim(key, value) {
    if (key.startsWith("moderation-strike#") && fail) { fail = false; throw new Error("claim unavailable after reset"); }
    return social.claim(key, value);
  } }, resetReportedHandle: async (target, value) => {
    assert.equal(target, "target"); assert.deepEqual(value, snapshot);
    return { reset: ++calls === 1 };
  } });
  await assert.rejects(() => service.closeReport("after-reset", { decision: "uphold_handle" }, "admin"), /claim unavailable/);
  await service.closeReport("after-reset", { status: "dismissed" }, "other-admin");
  assert.equal(calls, 2);
  assert.equal((await getFriendsModeration(social, "target")).strikes, 1);
  assert.equal((await social.get("report#after-reset", "report")).finalDecision.decision, "uphold_handle");
}));

test("callback failure retry completes immutable winner", () => fixture(async ({ put, social }) => {
  await put("callback");
  let calls = 0;
  const service = createFriendsModeration({ social, resetReportedHandle: async () => { if (++calls === 1) throw new Error("reset unavailable"); return { reset: true }; } });
  await assert.rejects(() => service.closeReport("callback", { decision: "uphold_handle" }, "admin"), /reset unavailable/);
  await service.closeReport("callback", { decision: "reporter_abuse" }, "admin");
  assert.equal((await getFriendsModeration(social, "target")).strikes, 1);
  assert.equal((await getFriendsModeration(social, "reporter")).strikes, 0);
}));

test("dismissal is final and cannot later punish either athlete", () => fixture(async ({ put, service, social, resets }) => {
  await put("dismissed");
  const first = await service.closeReport("dismissed", { status: "dismissed", reason: "not offensive" }, "admin");
  const next = await service.closeReport("dismissed", { decision: "uphold_handle" }, "other-admin");
  assert.deepEqual(next.finalDecision, first.finalDecision);
  assert.equal(next.status, "dismissed");
  assert.equal(resets.length, 0);
  assert.equal((await getFriendsModeration(social, "target")).strikes, 0);
}));

test("concurrent duplicate reports of one conduct materialize one strike", () => fixture(async ({ put, service, social }) => {
  await put("duplicate-a"); await put("duplicate-b");
  await Promise.all([
    service.closeReport("duplicate-a", { decision: "uphold_handle" }, "admin-a"),
    service.closeReport("duplicate-b", { decision: "uphold_handle" }, "admin-b"),
  ]);
  assert.equal((await getFriendsModeration(social, "target")).strikes, 1);
}));

test("failed final report write recovers completed strike on retry", () => fixture(async ({ put, social, resets, resetReportedHandle }) => {
  await put("report-write");
  let fail = true;
  const service = createFriendsModeration({ social: { ...social, async put(pk, sk, value) {
    if (pk === "report#report-write" && fail) { fail = false; throw new Error("report write failed"); }
    return social.put(pk, sk, value);
  } }, resetReportedHandle });
  await assert.rejects(() => service.closeReport("report-write", { decision: "uphold_handle" }, "admin"), /report write failed/);
  await service.closeReport("report-write", { decision: "reporter_abuse" }, "admin");
  assert.equal((await getFriendsModeration(social, "target")).strikes, 1);
  assert.equal(resets.length, 1);
}));

test("concurrent competing decisions choose one final record and effect", () => fixture(async ({ put, social, resetReportedHandle }) => {
  await put("race");
  const first = createFriendsModeration({ social, resetReportedHandle });
  const second = createFriendsModeration({ social, resetReportedHandle });
  const result = await Promise.all([
    first.closeReport("race", { decision: "uphold_handle" }, "admin-a"),
    second.closeReport("race", { decision: "reporter_abuse" }, "admin-b"),
  ]);
  assert.deepEqual(result[0].finalDecision, result[1].finalDecision);
  const winner = result[0].finalDecision.decision;
  assert.equal((await getFriendsModeration(social, "target")).strikes, winner === "uphold_handle" ? 1 : 0);
  assert.equal((await getFriendsModeration(social, "reporter")).strikes, winner === "reporter_abuse" ? 1 : 0);
}));

suite("friends moderation");
for (const { name, fn } of cases) registerTest(name, fn);
