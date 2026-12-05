import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { suite, test } from "../scripts/run-tests.js";
import { createAccountRemoval } from "../src/domain/account-removal.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";

suite("Durable minimized account identity removal");
async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "account-removal-"));
  try {
    const athletes = createLocalAthleteStore({ root });
    const a = await athletes.findOrCreateByIdentity("cognito:synthetic-a", "a@example.test");
    const b = await athletes.findOrCreateByIdentity("cognito:synthetic-b", "b@example.test");
    await athletes.setPrefs(a.athleteId, { bodyMetrics: { height: 175 }, captureOptOut: true });
    await athletes.setRoles(a.athleteId, ["dev"]);
    const bBefore = await athletes.get(b.athleteId);
    await run({ root, athletes, a: a.athleteId, b: b.athleteId, bBefore });
  } finally { await rm(root, { recursive: true, force: true }); }
}
const markerKeys = ["athleteId", "deleting", "deletionRequestedAt", "identities", "tier", "updatedAt"];

for (const failure of ["prepare", "provider", "row"]) test(`${failure} failure is retryable without retaining a complete profile after the marker`, async () => fixture(async ({ root, athletes, a, b, bBefore }) => {
  const live = new Set(["cognito:synthetic-a", "cognito:synthetic-b"]);
  let providerCalls = 0, fail = true;
  const prepare = athletes.prepareRemoval, remove = athletes.remove;
  if (failure === "prepare") athletes.prepareRemoval = async id => { if (fail) { fail = false; throw new Error("synthetic prepare failure"); } return prepare(id); };
  if (failure === "row") athletes.remove = async id => { if (fail) { fail = false; throw new Error("synthetic row failure"); } return remove(id); };
  const domain = createAccountRemoval({ athletes, removeIdentity: async identity => {
    providerCalls++;
    if (failure === "provider" && fail) { fail = false; throw new Error("synthetic provider failure"); }
    live.delete(identity); // already-gone providers succeed on resume
  } });
  await assert.rejects(() => domain.finish(a), error => {
    if (failure === "prepare") return error.message === "synthetic prepare failure" && !error.details?.deletionPending;
    assert.equal(error.code, "internal"); assert.equal(error.details.deletionPending, true);
    assert.equal(error.cause.message, `synthetic ${failure} failure`); return true;
  });
  let stored = await athletes.get(a);
  if (failure === "prepare") {
    assert.equal(stored.deleting, undefined); assert.equal(stored.email, "a@example.test");
    assert.ok(stored.prefs.bodyMetrics); assert.equal(providerCalls, 0);
    assert.equal((await athletes.pendingRemovals()).length, 0);
    await domain.finish(a);
  } else {
    assert.equal(stored.deleting, true); assert.equal(stored.tier, "free");
    assert.deepEqual(Object.keys(stored).sort(), markerKeys);
    assert.equal(await athletes.findByEmail("a@example.test"), null);
    const raw = await readFile(join(root, "athletes.json"), "utf8");
    assert.ok(!raw.includes("bodyMetrics")); assert.ok(!raw.includes("a@example.test"));
    const fresh = createAccountRemoval({ athletes: createLocalAthleteStore({ root }), removeIdentity: async identity => live.delete(identity) });
    assert.deepEqual(await fresh.resume(), { completed: 1, failed: 0 });
  }
  assert.equal(await athletes.get(a), null);
  assert.equal(live.has("cognito:synthetic-a"), false); assert.equal(live.has("cognito:synthetic-b"), true);
  assert.deepEqual(await athletes.get(b), bBefore);
  assert.deepEqual(await domain.finish(a), { deleted: true });
}));

test("billing cancellation failure prevents marker/provider calls; successful cancellation is not repeated on marked retry", async () => fixture(async ({ athletes, a }) => {
  await athletes.setBillingRef(a, "synthetic-customer");
  let cancelCalls = 0, identityCalls = 0, cancelFails = true, identityFails = true;
  const domain = createAccountRemoval({ athletes, cancelBilling: async wholeAccount => {
    cancelCalls++; assert.equal(wholeAccount.billingRef, "synthetic-customer"); assert.equal(wholeAccount.prefs.bodyMetrics.height, 175);
    if (cancelFails) throw new Error("synthetic billing failure");
  }, removeIdentity: async () => { identityCalls++; if (identityFails) throw new Error("synthetic identity failure"); } });
  await assert.rejects(() => domain.finish(a), /synthetic billing failure/);
  assert.equal((await athletes.get(a)).deleting, undefined); assert.equal(identityCalls, 0);
  cancelFails = false;
  await assert.rejects(() => domain.finish(a), error => error.details?.deletionPending === true && error.cause?.message === "synthetic identity failure");
  assert.equal(cancelCalls, 2); assert.equal((await athletes.get(a)).billingRef, undefined);
  identityFails = false;
  assert.deepEqual(await domain.resume(), { completed: 1, failed: 0 });
  assert.equal(cancelCalls, 2); assert.equal(identityCalls, 2);
}));

test("billing accounts fail closed without a cancellation seam, absent accounts are idempotent", async () => fixture(async ({ athletes, a }) => {
  await athletes.setBillingRef(a, "synthetic-customer");
  const domain = createAccountRemoval({ athletes, removeIdentity: async () => { throw new Error("must not call"); } });
  await assert.rejects(() => domain.finish(a), e => e.code === "provider_unavailable");
  assert.ok((await athletes.get(a)).prefs); assert.equal((await athletes.get(a)).deleting, undefined);
  assert.deepEqual(await domain.finish("absent"), { deleted: true });
}));

test("pending retries are sequential and return only aggregate counts; failures do not prevent other removals", async () => fixture(async ({ athletes, a, b }) => {
  await athletes.prepareRemoval(a); await athletes.prepareRemoval(b);
  let active = 0, max = 0;
  const domain = createAccountRemoval({ athletes, removeIdentity: async identity => {
    active++; max = Math.max(max, active); await Promise.resolve(); active--;
    if (identity.endsWith("synthetic-a")) throw new Error("private provider detail not returned");
  } });
  assert.deepEqual(await domain.resume(), { completed: 1, failed: 1 });
  assert.equal(max, 1); assert.equal(await athletes.get(b), null); assert.ok((await athletes.get(a)).deleting);
}));

test("previously authorized writes cannot repopulate a marker, including across local store instances", async () => fixture(async ({ root, athletes, a }) => {
  const second = createLocalAthleteStore({ root });
  const marked = athletes.prepareRemoval(a);
  const lateWrite = second.setPrefs(a, { bodyMetrics: { height: 999 } });
  await marked; await assert.rejects(lateWrite, e => e.code === "provider_not_found");
  for (const change of [() => athletes.setPrefs(a, { bad: true }), () => second.setRoles(a, ["admin"]), () => athletes.setTier(a, "paid"), () => second.setBillingRef(a, "new")]) await assert.rejects(change, e => e.code === "provider_not_found");
  const original = await athletes.get(a);
  assert.deepEqual(Object.keys(original).sort(), markerKeys);
  assert.deepEqual(await athletes.prepareRemoval(a), original, "prepare is idempotent and preserves original request time");
  const resolved = await second.findOrCreateByIdentity("cognito:synthetic-a", "a@example.test");
  assert.equal(resolved.athleteId, a); assert.equal(resolved.deleting, true); assert.equal(resolved.email, undefined);
  assert.deepEqual(await athletes.pendingRemovals(), [a]);
}));
