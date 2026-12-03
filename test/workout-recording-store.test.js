import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createLocalWorkoutRecordingStore } from "../src/local/workout-recording-store.js";

const empty = () => ({ sessions: {}, slots: [], requests: {}, cleanup: [] });
async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "workout-recording-store-"));
  try { await run({ root, file: join(root, "workout-recordings.json"), store: createLocalWorkoutRecordingStore({ root }) }); }
  finally { await rm(root, { recursive: true, force: true }); }
}

suite("local workout recording store");
test("missing file/athlete returns independent empty state without writing", () => fixture(async ({ root, file, store }) => {
  const state = await store.read("athlete");
  assert.deepEqual(state, empty());
  state.slots.push("not persisted");
  assert.deepEqual(await store.read("athlete"), empty());
  assert.deepEqual(await createLocalWorkoutRecordingStore({ root: join(root, "missing", "nested") }).read("athlete"), empty());
  await assert.rejects(readFile(file), { code: "ENOENT" });
}));

test("transaction returns callback result and persists all fields across reload", () => fixture(async ({ root, file, store }) => {
  const expected = { sessions: { run1: { state: "recording" } }, slots: [{ id: "old" }], requests: { request1: "run1" }, cleanup: [{ key: "old-object" }] };
  const result = await store.transact("athlete", async state => {
    Object.assign(state, expected);
    return { sessionId: "run1" };
  });
  assert.deepEqual(result, { sessionId: "run1" });
  const reloaded = createLocalWorkoutRecordingStore({ root });
  assert.deepEqual(await reloaded.read("athlete"), expected);
  assert.deepEqual(await reloaded.read("other"), empty());
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { athlete: expected });
  const detached = await reloaded.read("athlete");
  detached.sessions.run1.state = "not persisted";
  assert.deepEqual(await store.read("athlete"), expected);
}));

test("concurrent instances serialize one file across both same and different athletes", () => fixture(async ({ root, store }) => {
  const other = createLocalWorkoutRecordingStore({ root: join(root, "child", "..") });
  let active = 0, maximum = 0;
  const results = await Promise.all(Array.from({ length: 40 }, (_, index) =>
    (index % 2 ? store : other).transact(index % 3 ? "first" : "second", async state => {
      active += 1; maximum = Math.max(maximum, active);
      const count = state.slots.length;
      await new Promise(resolve => setImmediate(resolve));
      state.slots.push(index);
      assert.equal(state.slots.length, count + 1);
      active -= 1;
      return index;
    })));
  assert.equal(maximum, 1);
  assert.deepEqual(results, Array.from({ length: 40 }, (_, index) => index));
  for (const athlete of ["first", "second"]) {
    assert.deepEqual((await store.read(athlete)).slots, results.filter(index => athlete === (index % 3 ? "first" : "second")));
  }
}));

test("callback failure leaves persisted bytes unchanged and does not poison queue", () => fixture(async ({ root, file, store }) => {
  await store.transact("athlete", async state => { state.slots.push("original"); });
  const before = await readFile(file, "utf8");
  const failure = new Error("callback failed");
  await assert.rejects(store.transact("athlete", async state => {
    state.slots.length = 0;
    state.sessions.uncommitted = {};
    await Promise.resolve();
    throw failure;
  }), error => error === failure);
  assert.equal(await readFile(file, "utf8"), before);
  const other = createLocalWorkoutRecordingStore({ root });
  await other.transact("athlete", async state => { state.slots.push("next"); });
  assert.deepEqual((await store.read("athlete")).slots, ["original", "next"]);
}));

test("failed first callback creates no snapshot", () => fixture(async ({ file, store }) => {
  await assert.rejects(store.transact("athlete", async state => { state.slots.push("lost"); throw new Error("stop"); }), /stop/);
  await assert.rejects(readFile(file), { code: "ENOENT" });
  assert.deepEqual(await store.read("athlete"), empty());
}));

test("malformed JSON and malformed state fail closed without executing callbacks or overwriting", () => fixture(async ({ file, store }) => {
  for (const text of ["{", "null", "[]", '{"athlete":null}', '{"other":{"sessions":{},"slots":[],"requests":{}}}', '{"athlete":{"sessions":[],"slots":[],"requests":{},"cleanup":[]}}']) {
    await writeFile(file, text);
    await assert.rejects(store.read("athlete"));
    let called = false;
    await assert.rejects(store.transact("athlete", async () => { called = true; }));
    assert.equal(called, false);
    assert.equal(await readFile(file, "utf8"), text);
  }
}));

test("non-ENOENT filesystem errors propagate rather than defaulting", () => fixture(async ({ file, store }) => {
  await mkdir(file);
  await assert.rejects(store.read("athlete"), { code: "EISDIR" });
  await assert.rejects(store.transact("athlete", async () => {}), { code: "EISDIR" });
}));
