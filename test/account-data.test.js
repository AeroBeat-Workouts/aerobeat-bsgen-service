import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test, expectCode } from "../scripts/run-tests.js";
import { createAccountData } from "../src/domain/account-data.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalUsageStore } from "../src/local/usage-store.js";
import { createLocalSocialStore, createLocalActivityStore, createLocalRatingStore, createLocalPickStore, createLocalKv } from "../src/local/settings-picks.js";
import { createFriends } from "../src/domain/friends.js";
import { createFriendGraph } from "../src/domain/friend-graph.js";
import { createFriendActivity } from "../src/domain/friend-activity.js";
import { createAchievements } from "../src/domain/achievements.js";
import { createGhosts } from "../src/domain/ghosts.js";

suite("Full account data over durable local stores");
const ghostId = "a".repeat(64), otherGhostId = "b".repeat(64), sha = "c".repeat(64);
const bytes = new Uint8Array([1, 2, 3]);
async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "account-data-"));
  try {
    const athletes = createLocalAthleteStore({ root });
    const aa = await athletes.findOrCreateByIdentity("cognito:synthetic-a", "a@example.test");
    const bb = await athletes.findOrCreateByIdentity("cognito:synthetic-b", "b@example.test");
    const a = aa.athleteId, b = bb.athleteId;
    await athletes.setPrefs(a, { captureOptOut: true, bodyMetrics: { schemaVersion: 1, profiles: { xr: { version: 1, units: "metres", armSpanM: 1.8, shoulderHeightM: 1.4, eyeToShoulderM: 0.2, spanMeasurement: "both" } } } });
    const social = createLocalSocialStore({ root });
    const blobs = createLocalBlobStore({ root: join(root, "blobs") });
    const activity = createLocalActivityStore({ root });
    const ratings = createLocalRatingStore({ root });
    const picks = createLocalPickStore({ root });
    const usage = createLocalUsageStore({ root });
    const kv = createLocalKv({ root });
    const files = { presignGet: async key => `https://private.example.test/${key}?X-Amz-Signature=synthetic-response-only` };
    const friends = createFriends({ social });
    const graph = createFriendGraph({ social });
    const friendActivity = createFriendActivity({ social, score: async () => 1, playlistTitle: async () => null });
    const achievements = createAchievements({ social });
    const ghosts = createGhosts({ social, blobs, files, graph });
    let identityCalls = 0;
    const deps = { athletes, social, activity, ratings, picks, usage, kv, blobs, files, friends, graph, friendActivity, achievements, ghosts,
      removeAccount: async id => { identityCalls++; await athletes.remove(id); } };
    for (const id of [a, b]) {
      await social.putProfile(id, { ageBand: "adult", enabled: true, code: id, handle: `handle-${id}`, number: "0001", notify: { sms: id === a ? { phone: "+15550000001" } : null } });
      await social.claim(`code#${id}`, id);
      await social.claim(`handle#handle-${id}#0001`, id);
      await activity.add({ athleteId: id, id: `2026-01-01#${id}`, at: "2026-01-01", kind: "song_play", score: 12 });
      await ratings.put(id, { score: 12, history: [{ at: "2026-01-01", rating: 10 }] });
      await picks.add(id, "upload:" + sha, "pick");
      await usage.charge(id, { cold: 2, youtube: 1 });
      await kv.put(`device#${id}`, { athleteId: id, userCode: `USER-${id}`, status: "approved" }, 600);
      await social.put(`ath#${id}`, "rights", { at: "2026-01-01" });
      await social.put(`ath#${id}`, "summary", { workouts: 1 });
      await social.put(`ath#${id}`, "music#" + sha, { sha, title: "Synthetic music", ext: "wav", bytes: 3, objectKey: `library-audio/${id}/${sha}.wav`, state: "ready" });
      await social.put(`music#${sha}`, `own#${id}`, { at: "2026-01-01" });
      await social.put(`ath#${id}`, "ytreq#abcdefghijk", { videoId: "abcdefghijk", state: "fetching" });
      await social.put(`ath#${id}`, "mpl#own", { id: "own", owner: id, title: "Synthetic playlist", shares: [id === a ? b : a], songs: [] });
      await social.put(`achievements#${id}`, "completion#one", { at: "2026-01-01" });
      await social.put(`moderation#${id}`, "strike#one", { at: "2026-01-01" });
      await blobs.put(`library-audio/${id}/${sha}.wav`, bytes);
      await blobs.put(`captures/${id}/complete.bin.gz`, bytes);
      await blobs.put(`captures/${id}/unindexed.bin.gz`, bytes);
      const gid = id === a ? ghostId : otherGhostId;
      await social.put(`ghost#${gid}`, "meta", { ghostId: gid, owner: id, score: 12, pendingKey: `ghosts/pending/${gid}.gz`, objectKey: `ghosts/published/${gid}.gz` });
      await social.put(`ath#${id}`, `ghost#${gid}`, { ghostId: gid });
      await blobs.put(`ghosts/pending/${gid}.gz`, bytes); await blobs.put(`ghosts/published/${gid}.gz`, bytes);
    }
    await social.claim("handle#historical-reset#0001", a);
    await social.put(`ath#${a}`, `friend#${b}`, { since: "2026-01-01" });
    await social.put(`ath#${b}`, `friend#${a}`, { since: "2026-01-01" });
    await social.put(`ath#${b}`, `mshare#${a}#own`, { at: "2026-01-01" });
    await social.put(`ath#${b}`, `react#event#${a}`, { emoji: "fire" });
    await social.put(`ath#${b}`, "react#event#third-account", { emoji: "heart" });
    await social.put(`ath#${a}`, "smspending", { phone: "+15550000001", code: "synthetic-code", ip: "synthetic" });
    await social.put("sms#+15550000001", "owner", { athleteId: a });
    await social.put("sms#+15550000001", "consent#one", { athleteId: a, at: "2026-01-01", text: "Synthetic consent", ip: "synthetic" });
    await social.put("notifyq", "social-a", { athleteId: a, event: "friend_request" });
    await social.put("notifyq", "social-b", { athleteId: b, event: "friend_request" });
    await social.put("notifyq", "legal-a", { athleteId: a, copyright: { noticeId: "synthetic-notice", kind: "notice" } });
    await social.put(`ath#${a}`, "audit#expired", { from: "teen", to: "adult" }, 1);
    await blobs.put(`upload-meta/${sha}.json`, new TextEncoder().encode(JSON.stringify({ objectKey: `library-audio/${a}/${sha}.wav`, title: "Synthetic music" })));
    await blobs.put("charts/shared.zip", bytes);
    await run({ ...deps, deps, root, a, b, identityCalls: () => identityCalls });
  } finally { await rm(root, { recursive: true, force: true }); }
}

test("exports owned persisted prefs/history/metadata and every real file, not another account or secrets", async () => fixture(async ({ deps, a, b, blobs, social, root }) => {
  await social.put(`ath#${a}`, "inbox#one", { body: "Own message", token: "must-not-export", uploadUrl: "must-not-export" });
  await social.put(`ath#${a}`, "invite#synthetic-bearer-invite", { at: "2026-01-01" });
  const data = await createAccountData(deps).export(a);
  assert.equal(Object.hasOwn(data, "family"), false, "014 export shape is unchanged without family hooks");
  assert.equal(data.account.prefs.bodyMetrics.profiles.xr.armSpanM, 1.8);
  assert.equal(data.activity.length, 1); assert.equal(data.rating.history.length, 1);
  assert.equal(data.picks.length, 1); assert.equal(data.usage.cold, 2);
  assert.equal(data.achievements.length, 1); assert.equal(data.ghosts.length, 1);
  assert.equal(data.files.length, 5);
  for (const f of data.files) { assert.ok(await blobs.has(f.key)); assert.match(f.downloadUrl, /synthetic-response-only/); assert.ok(!f.key.includes(b)); }
  assert.ok(data.social.some(r => r.sk === "audit#expired"), "export includes still-stored expired rows");
  const text = JSON.stringify({ ...data, files: [] });
  for (const secret of ["must-not-export", "synthetic-code", "synthetic-bearer-invite", "USER-", "cognito:", "b@example.test"]) assert.ok(!text.includes(secret), secret);
  assert.ok(!(await readFile(join(root, "social.json"), "utf8")).includes("synthetic-response-only"), "download URLs are response-only");
  await expectCode(() => createAccountData(deps).export("admin-token"), "unauthenticated");
  await expectCode(() => createAccountData(deps).export("missing"), "unauthenticated");
}));

test("erases populated A physical data and identities; B and shared charts survive", async () => fixture(async ({ deps, a, b, athletes, social, blobs, activity, ratings, picks, usage, kv, identityCalls }) => {
  const out = await createAccountData(deps).remove(a);
  assert.equal(out.deleted, true); assert.equal(identityCalls(), 1);
  assert.equal(await athletes.get(a), null); assert.ok(await athletes.get(b));
  assert.equal(await social.getProfile(a), null); assert.ok(await social.getProfile(b));
  assert.deepEqual(await social.keysFor(a), []);
  assert.deepEqual(await social.query(`ath#${a}`, "", { includeExpired: true }), []);
  assert.deepEqual(await activity.recent(a, ""), []); assert.equal((await activity.recent(b, "")).length, 1);
  assert.equal(await ratings.get(a), null); assert.ok(await ratings.get(b));
  assert.deepEqual(await picks.list(a), []); assert.equal((await picks.list(b)).length, 1);
  assert.equal(await usage.export(a), null); assert.ok(await usage.export(b));
  assert.equal(await kv.get(`device#${a}`), null); assert.ok(await kv.get(`device#${b}`));
  assert.deepEqual(await blobs.listKeys(`captures/${a}/`), []); assert.deepEqual(await blobs.listKeys(`library-audio/${a}/`), []);
  assert.equal(await blobs.has(`ghosts/published/${ghostId}.gz`), false); assert.equal(await social.get(`ghost#${ghostId}`, "meta"), null);
  assert.ok(await social.get(`ghost#${ghostId}`, "withdrawn"));
  for (const key of [`library-audio/${b}/${sha}.wav`, `captures/${b}/unindexed.bin.gz`, `ghosts/published/${otherGhostId}.gz`, "charts/shared.zip"]) assert.ok(await blobs.has(key), key);
  assert.equal((await social.get(`ath#${b}`, "mpl#own")).shares.length, 0);
  assert.equal(await social.get(`ath#${b}`, `mshare#${a}#own`), null);
  assert.equal(await social.get(`ath#${b}`, `react#event#${a}`), null);
  assert.ok(await social.get(`ath#${b}`, "react#event#third-account"));
  assert.equal(await social.get(`music#${sha}`, `own#${a}`), null); assert.ok(await social.get(`music#${sha}`, `own#${b}`));
  const pointer = JSON.parse(new TextDecoder().decode(await blobs.get(`upload-meta/${sha}.json`)));
  assert.equal(pointer.objectKey, `library-audio/${b}/${sha}.wav`);
  assert.equal(await social.get("notifyq", "social-a"), null); assert.ok(await social.get("notifyq", "social-b"));
  assert.equal(await social.get("sms#+15550000001", "owner"), null);
}));

test("ordinary deletion reports narrow legal retention rather than erasing copyright/SMS/financial evidence", async () => fixture(async ({ deps, a, b, social, blobs }) => {
  await social.put(`ath#${a}`, "strike#notice", { noticeId: "notice", status: "confirmed" });
  await social.put(`ath#${a}`, "dmca-account", { terminated: false, audit: [{ reason: "Synthetic decision" }] });
  await social.put(`ath#${a}`, "music#held", { sha: "held", title: "Erase ordinary title", retainedObjectKey: `dmca-retained/${a}/held.wav`, removed: { noticeId: "notice" }, objectKey: `library-audio/${a}/held.wav` });
  await blobs.put(`dmca-retained/${a}/held.wav`, bytes);
  await social.put("dmca", "notice#notice", { claimant: { name: "Synthetic claimant" }, result: { uploaders: [a] } });
  await social.put(`ref#${a}`, "ref", { invitee: a, inviter: b, state: "credited", creditedAt: "2026-01-01" });
  await social.put("ref#unpaid", "ref", { invitee: "unpaid", inviter: a, state: "joined" });
  const result = await createAccountData(deps).remove(a);
  assert.match(result.retention.billing, /Provider payment records and financially applied referral audit remain/);
  assert.match(result.retention.billing, /other products are not canceled/);
  assert.ok(await social.get("dmca", "notice#notice")); assert.ok(await social.get(`ath#${a}`, "strike#notice"));
  assert.ok(await blobs.has(`dmca-retained/${a}/held.wav`));
  assert.equal((await social.get(`ath#${a}`, "music#held")).title, undefined);
  assert.equal(await social.get("music#held", `own#${a}`), null, "a future legal put-back must not recreate a deleted library");
  assert.ok(await social.get("notifyq", "legal-a"));
  const consent = (await social.query("sms#+15550000001", "consent#"))[0];
  assert.ok(consent.exp > Date.now() / 1000 + 4 * 365 * 86400);
  assert.equal((await social.query("sms#+15550000001", "optout#")).length, 1);
  assert.ok(await social.get(`ref#${a}`, "ref")); assert.equal(await social.get("ref#unpaid", "ref"), null);
}));

for (const failure of ["blob", "rating", "identity"]) test(`${failure} failure propagates and a same-account retry completes without early identity removal`, async () => fixture(async ({ deps, a, athletes, identityCalls, blobs, ratings }) => {
  const original = failure === "blob" ? blobs.delete : failure === "rating" ? ratings.remove : deps.removeAccount;
  let fail = true;
  const wrapped = async (...args) => { if (fail) { fail = false; throw new Error(`synthetic ${failure} failure`); } return original(...args); };
  if (failure === "blob") blobs.delete = wrapped;
  else if (failure === "rating") ratings.remove = wrapped;
  else deps.removeAccount = wrapped;
  const domain = createAccountData(deps);
  await assert.rejects(() => domain.remove(a), new RegExp(`synthetic ${failure} failure`));
  assert.equal(identityCalls(), 0); assert.ok(await athletes.get(a), "credential backing identity survives recoverable cleanup failure");
  await domain.remove(a); assert.equal(await athletes.get(a), null); assert.equal(identityCalls(), 1);
}));

test("orphan ghost metadata and unshared generation pointers are physically cleaned", async () => fixture(async ({ deps, a, b, social, blobs }) => {
  await social.del(`ath#${a}`, `ghost#${ghostId}`);
  await social.del(`music#${sha}`, `own#${b}`);
  const exported = await createAccountData(deps).export(a);
  assert.equal(exported.ghosts.length, 1, "missing owner index is not a fake empty export");
  await createAccountData(deps).remove(a);
  assert.equal(await blobs.has(`ghosts/published/${ghostId}.gz`), false);
  assert.equal(await blobs.has(`upload-meta/${sha}.json`), false);
  assert.ok(await blobs.has(`library-audio/${b}/${sha}.wav`));
}));

test("owned reports, historical moderation claims and ephemeral counters are removed without deleting another reporter's record", async () => fixture(async ({ deps, a, b, social }) => {
  await social.put("report#mine", "report", { reporter: a, target: b, reason: "other" });
  await social.put("report#other", "report", { reporter: b, target: a, reason: "offensive_handle", handleSnapshot: { handle: "Synthetic#0001" }, finalDecision: { target: a, reporter: b } });
  await social.claim("moderation-report#other", JSON.stringify({ target: a, reporter: b }));
  await social.claim(`moderation-strike#${a}#old`, JSON.stringify({ reportId: "other" }));
  await social.bump(`report#${a}#2026-01-01`, 600);
  await social.bump(`report#${b}#2026-01-01`, 600);
  await createAccountData(deps).remove(a);
  assert.equal(await social.get("report#mine", "report"), null);
  const other = await social.get("report#other", "report");
  assert.equal(other.reporter, b); assert.equal(other.target, undefined); assert.equal(other.handleSnapshot, undefined); assert.equal(other.finalDecision, undefined);
  assert.equal(await social.owner("moderation-report#other"), null);
  assert.equal(await social.owner(`moderation-strike#${a}#old`), null);
  assert.equal(await social.bump(`report#${a}#2026-01-01`, 600), 1);
  assert.equal(await social.bump(`report#${b}#2026-01-01`, 600), 2);
}));

test("missing mandatory storage seam fails closed, not fake full deletion", async () => fixture(async ({ deps }) => {
  assert.throws(() => createAccountData({ ...deps, activity: { recent: async () => [] } }), /activityRemove/);
  assert.throws(() => createAccountData({ ...deps, removeAccount: undefined }), /removeAccount/);
}));

const familyHooks = overrides => ({ inventory: async () => [], beforeRemove: async () => {}, afterRemove: async () => {}, ...overrides });

test("family is optional but supplied dependency requires all three callbacks at construction", async () => fixture(async ({ deps, a }) => {
  const fixed = { ...deps, now: () => 0 };
  assert.deepEqual(await createAccountData({ ...fixed, family: undefined }).export(a), await createAccountData(fixed).export(a));
  for (const family of [null, false, {}, { inventory: async () => [] }]) assert.throws(() => createAccountData({ ...deps, family }), /account data family requires/);
  for (const name of ["inventory", "beforeRemove", "afterRemove"]) {
    assert.throws(() => createAccountData({ ...deps, family: familyHooks({ [name]: undefined }) }), new RegExp(`family requires ${name}`));
    assert.throws(() => createAccountData({ ...deps, family: familyHooks({ [name]: true }) }), new RegExp(`family requires ${name}`));
  }
  assert.doesNotThrow(() => createAccountData({ ...deps, family: familyHooks() }));
}));

test("family inventory is awaited and sanitized recursively in actual populated export", async () => fixture(async ({ deps, a }) => {
  const calls = [];
  const family = familyHooks({ inventory: async id => {
    await Promise.resolve(); calls.push(id);
    return { children: [{ athleteId: "linked-child", enrollmentId: "opaque", scopes: ["private-account"], hostedUrl: "never-export-hosted", token: "never-export-token", proof: { noticeVersion: "v1", objectKey: "never-export-key", sessionToken: "never-export-session", reference: "https://private.example.test/proof?X-Amz-Signature=never-export-signature" } }] };
  }, beforeRemove: async () => { throw new Error("export cannot remove"); }, afterRemove: async () => { throw new Error("export cannot finalize"); } });
  const data = await createAccountData({ ...deps, family }).export(a);
  assert.deepEqual(calls, [a]);
  assert.deepEqual(data.family, { children: [{ athleteId: "linked-child", enrollmentId: "opaque", scopes: ["private-account"], proof: { noticeVersion: "v1", reference: "[private URL omitted]" } }] });
  assert.ok(!JSON.stringify(data.family).includes("never-export"));
  assert.equal(data.files.length, 5, "existing actual private-file export is unchanged");
}));

test("family hooks run only after valid account lookup and inventory failure propagates", async () => fixture(async ({ deps, a, athletes, identityCalls }) => {
  const calls = [];
  const failure = new Error("synthetic family inventory failure");
  const domain = createAccountData({ ...deps, family: familyHooks({ inventory: async id => { calls.push(["inventory", id]); throw failure; }, beforeRemove: async id => { calls.push(["before", id]); }, afterRemove: async id => { calls.push(["after", id]); } }) });
  for (const id of ["admin-token", "missing"]) {
    await expectCode(() => domain.export(id), "unauthenticated");
    await expectCode(() => domain.remove(id), "unauthenticated");
  }
  assert.deepEqual(calls, []);
  await assert.rejects(() => domain.export(a), e => e === failure);
  assert.deepEqual(calls, [["inventory", a]]);
  assert.ok(await athletes.get(a)); assert.equal(identityCalls(), 0);
}));

test("family beforeRemove finishes before application mutation and afterRemove follows actual identity removal", async () => fixture(async ({ deps, a, athletes, social, blobs, ratings, identityCalls }) => {
  const events = [];
  let beforeFinished = false;
  for (const name of ["put", "del"]) {
    const original = social[name];
    social[name] = async (...args) => { assert.equal(beforeFinished, true, `${name} occurred before family access denial`); events.push("application"); return original(...args); };
  }
  const originalRemove = deps.removeAccount;
  const domain = createAccountData({ ...deps, family: familyHooks({
    inventory: async () => { throw new Error("remove must not need an export"); },
    beforeRemove: async id => {
      assert.equal(id, a); assert.ok(await athletes.get(a)); assert.ok(await social.getProfile(a));
      assert.ok(await blobs.has(`ghosts/published/${ghostId}.gz`));
      await Promise.resolve(); beforeFinished = true; events.push("before");
    },
    afterRemove: async id => { assert.equal(id, a); assert.equal(await athletes.get(a), null); events.push("after"); },
  }), removeAccount: async id => {
    assert.equal(await social.getProfile(a), null); assert.equal(await ratings.get(a), null);
    assert.deepEqual(await blobs.listKeys(`captures/${a}/`), []);
    events.push("identity-start"); await originalRemove(id); events.push("identity-complete");
  } });
  assert.equal((await domain.remove(a)).deleted, true);
  assert.equal(identityCalls(), 1);
  assert.equal(events[0], "before"); assert.ok(events.includes("application"));
  assert.deepEqual(events.slice(-3), ["identity-start", "identity-complete", "after"]);
}));

test("beforeRemove failure leaves populated application data and identity untouched", async () => fixture(async ({ deps, a, identityCalls }) => {
  const ordinary = createAccountData({ ...deps, now: () => 0 });
  const before = await ordinary.export(a);
  const failure = new Error("synthetic family scheduling failure");
  let after = 0;
  const domain = createAccountData({ ...deps, family: familyHooks({ beforeRemove: async () => { throw failure; }, afterRemove: async () => { after++; } }) });
  await assert.rejects(() => domain.remove(a), e => e === failure);
  assert.equal(after, 0); assert.equal(identityCalls(), 0);
  assert.deepEqual(await ordinary.export(a), before);
}));

for (const failure of ["application", "identity"]) test(`family afterRemove is not called after ${failure} failure; retry retains normal full cleanup`, async () => fixture(async ({ deps, a, athletes, blobs, identityCalls }) => {
  const events = [];
  const error = new Error(`synthetic family ${failure} failure`);
  const original = failure === "application" ? blobs.delete : deps.removeAccount;
  let fail = true;
  const wrapped = async (...args) => { if (fail) throw error; return original(...args); };
  if (failure === "application") blobs.delete = wrapped;
  else deps.removeAccount = wrapped;
  const domain = createAccountData({ ...deps, family: familyHooks({ beforeRemove: async id => { events.push(["before", id]); }, afterRemove: async id => { events.push(["after", id]); } }) });
  await assert.rejects(() => domain.remove(a), e => e === error);
  assert.deepEqual(events, [["before", a]]);
  assert.ok(await athletes.get(a)); assert.equal(identityCalls(), 0);
  fail = false;
  assert.equal((await domain.remove(a)).deleted, true);
  assert.equal(await athletes.get(a), null); assert.equal(identityCalls(), 1);
  assert.deepEqual(events, [["before", a], ["before", a], ["after", a]]);
}));

test("afterRemove failure propagates without reporting successful deletion after identity completion", async () => fixture(async ({ deps, a, athletes, identityCalls }) => {
  const events = [], failure = new Error("synthetic family finalization failure");
  const domain = createAccountData({ ...deps, family: familyHooks({ beforeRemove: async id => { events.push(["before", id]); }, afterRemove: async id => { events.push(["after", id]); assert.equal(await athletes.get(id), null); throw failure; } }) });
  await assert.rejects(() => domain.remove(a), e => e === failure);
  assert.equal(identityCalls(), 1); assert.equal(await athletes.get(a), null);
  assert.deepEqual(events, [["before", a], ["after", a]]);
}));
