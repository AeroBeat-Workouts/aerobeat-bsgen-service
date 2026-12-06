import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";

suite("Private-child local athlete bootstrap");
const binding = { enrollmentId: "synthetic-enrollment", parentAthleteId: "synthetic-parent" };
async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "private-child-athlete-"));
  try { await run({ root, athletes: createLocalAthleteStore({ root }) }); }
  finally { await rm(root, { recursive: true, force: true }); }
}
function privateChild(a) {
  assert.equal(a.tier, "free"); assert.equal(a.email, undefined); assert.equal(a.billingRef, undefined);
  assert.deepEqual(a.prefs, { childEnrollmentId: binding.enrollmentId, managingParentId: binding.parentAthleteId, captureOptOut: true });
}

test("one durable serialized creation makes concurrent ordinary auth see only a marked private child", async () => fixture(async ({ root, athletes }) => {
  const otherInstance = createLocalAthleteStore({ root });
  const creating = athletes.createChildByIdentity("cognito:synthetic-child", binding);
  const observing = otherInstance.findOrCreateByIdentity("cognito:synthetic-child", "never-stored@example.test");
  const [child, observed] = await Promise.all([creating, observing]);
  privateChild(child); privateChild(observed); assert.equal(observed.athleteId, child.athleteId);
  const rows = JSON.parse(await readFile(join(root, "athletes.json"), "utf8"));
  assert.equal(Object.keys(rows).length, 1); privateChild(rows[child.athleteId]);
  assert.ok(!JSON.stringify(rows).includes("never-stored@example.test"));
}));

test("same binding retries across instances/reloads reuse exactly one child and never backfill provider email", async () => fixture(async ({ root, athletes }) => {
  const values = await Promise.all(Array.from({ length: 4 }, () => athletes.createChildByIdentity("cognito:synthetic-child", binding)));
  const child = values[0]; assert.ok(values.every(a => a.athleteId === child.athleteId));
  const fresh = createLocalAthleteStore({ root });
  assert.deepEqual(await fresh.createChildByIdentity("cognito:synthetic-child", binding), child);
  assert.deepEqual(await fresh.findOrCreateByIdentity("cognito:synthetic-child", "ignored@example.test"), child);
  assert.equal(await fresh.findByEmail("ignored@example.test"), null);
  assert.equal(Object.keys(JSON.parse(await readFile(join(root, "athletes.json"), "utf8"))).length, 1);
}));

test("ordinary identity wins cannot be converted; parent and unrelated account/email are unchanged", async () => fixture(async ({ athletes }) => {
  const parent = await athletes.findOrCreateByIdentity("cognito:synthetic-parent", "parent@example.test");
  const ordinary = await athletes.findOrCreateByIdentity("cognito:ordinary-child-collision", "ordinary@example.test");
  await assert.rejects(() => athletes.createChildByIdentity("cognito:ordinary-child-collision", binding), e => e.code === "input_stale");
  assert.deepEqual(await athletes.get(ordinary.athleteId), ordinary); assert.deepEqual(await athletes.get(parent.athleteId), parent);
  assert.equal((await athletes.findByEmail("ordinary@example.test")).athleteId, ordinary.athleteId);
  assert.equal((await athletes.findByEmail("parent@example.test")).athleteId, parent.athleteId);
}));

test("a different enrollment or managing parent cannot reuse or modify an existing child", async () => fixture(async ({ athletes }) => {
  const child = await athletes.createChildByIdentity("cognito:synthetic-child", binding);
  for (const changed of [{ ...binding, parentAthleteId: "other-parent" }, { ...binding, enrollmentId: "other-enrollment" }]) await assert.rejects(() => athletes.createChildByIdentity("cognito:synthetic-child", changed), e => e.code === "input_stale");
  assert.deepEqual(await athletes.get(child.athleteId), child);
}));

test("a deleting child or ordinary row is rejected, not restored to a normal child", async () => fixture(async ({ athletes }) => {
  for (const identity of ["cognito:synthetic-child", "cognito:ordinary"]) {
    const account = identity.endsWith("ordinary") ? await athletes.findOrCreateByIdentity(identity, "ordinary@example.test") : await athletes.createChildByIdentity(identity, binding);
    await athletes.prepareRemoval(account.athleteId);
    const marked = await athletes.get(account.athleteId);
    await assert.rejects(() => athletes.createChildByIdentity(identity, binding), e => e.code === "unauthenticated");
    assert.deepEqual(await athletes.get(account.athleteId), marked); assert.equal(marked.deleting, true);
  }
}));

test("invalid binding fails without a file/account write", async () => fixture(async ({ root, athletes }) => {
  for (const [identity, input] of [["", binding], ["cognito:child", {}], ["cognito:child", { ...binding, parentAthleteId: "" }], [null, binding]]) await assert.rejects(() => athletes.createChildByIdentity(identity, input), e => e.code === "invalid_request");
  await assert.rejects(() => readFile(join(root, "athletes.json")), e => e.code === "ENOENT");
}));

test("managedChildren finds durable orphan marked athletes without consent links and returns only bindings without writes", async () => fixture(async ({ root, athletes }) => {
  const orphan = await athletes.createChildByIdentity("cognito:orphan", binding);
  const otherBinding = { enrollmentId: "other-enrollment", parentAthleteId: "other-parent" };
  const other = await athletes.createChildByIdentity("cognito:other-child", otherBinding);
  await athletes.findOrCreateByIdentity("cognito:ordinary", "ordinary@example.test");
  const deleting = await athletes.createChildByIdentity("cognito:deleting-child", binding);
  await athletes.prepareRemoval(deleting.athleteId);
  const file = join(root, "athletes.json"), before = await readFile(file, "utf8");
  // No consent/social file or :child link exists. A fresh store still finds both.
  assert.deepEqual(await createLocalAthleteStore({ root }).managedChildren(), [
    { athleteId: orphan.athleteId, enrollmentId: binding.enrollmentId, parentAthleteId: binding.parentAthleteId },
    { athleteId: other.athleteId, enrollmentId: otherBinding.enrollmentId, parentAthleteId: otherBinding.parentAthleteId },
  ]);
  assert.equal(await readFile(file, "utf8"), before, "enumeration is read-only");
}));

test("managedChildren excludes aliases, malformed bindings/athletes and deleting rows", async () => fixture(async ({ root, athletes }) => {
  const good = await athletes.createChildByIdentity("cognito:orphan", binding);
  const file = join(root, "athletes.json"), rows = JSON.parse(await readFile(file, "utf8"));
  const variants = [
    { kind: "identity" }, { kind: "email" }, { kind: false }, { prefs: {} },
    { prefs: { childEnrollmentId: 3, managingParentId: binding.parentAthleteId } },
    { prefs: { childEnrollmentId: binding.enrollmentId, managingParentId: " " } },
    { identities: [] }, { identities: [null] }, { deleting: true },
  ];
  variants.forEach((change, i) => { const id = `malformed-${i}`; rows[id] = { ...good, athleteId: id, ...change }; });
  rows.mismatched = { ...good, athleteId: "different-key" }; rows.nullrow = null;
  await writeFile(file, JSON.stringify(rows));
  const before = await readFile(file, "utf8");
  assert.deepEqual(await athletes.managedChildren(), [{ athleteId: good.athleteId, enrollmentId: binding.enrollmentId, parentAthleteId: binding.parentAthleteId }]);
  assert.equal(await readFile(file, "utf8"), before);
}));

test("managedChildren on an empty local store does not create a file", async () => fixture(async ({ root, athletes }) => {
  assert.deepEqual(await athletes.managedChildren(), []);
  await assert.rejects(() => readFile(join(root, "athletes.json")), e => e.code === "ENOENT");
}));
