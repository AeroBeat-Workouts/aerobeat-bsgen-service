// @ts-check
// Actual reports domain/local-store cases, registered with the repository runner.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSocialStore } from "../src/local/settings-picks.js";
import { createReports } from "../src/domain/reports.js";

/** @param {(h: any) => Promise<void>} fn */
async function fixture(fn) {
  const root = await mkdtemp(join(tmpdir(), "reports-"));
  const social = createLocalSocialStore({ root });
  let ms = Date.parse("2026-12-03T13:00:00Z");
  const reports = createReports({ social, now: () => ms });
  try { await fn({ root, social, reports, nextDay: () => { ms += 86_400_000; } }); }
  finally { await rm(root, { recursive: true, force: true }); }
}
/** @param {() => Promise<any>} fn @param {string} code */
const rejects = (fn, code) => assert.rejects(fn, (/** @type {any} */ e) => e.code === code);

export const cases = [
  {
    name: "anonymous content stores trimmed context/contact and returns only receipt/id",
    fn: () => fixture(async ({ social, reports }) => {
      const receipt = await reports.submit(null, { category: "offensive", details: "  Please review this  ", context: { playlistSource: "aerobeat", playlistId: " p1 ", songKeys: [" beatsaver:abc ", "youtube:xyz"] }, contact: { name: " Reporter ", email: " edited@example.com " } });
      assert.deepEqual(Object.keys(receipt).sort(), ["id", "reported"]);
      assert.equal(receipt.reported, true);
      const stored = await social.get(`report#${receipt.id}`, "report");
      assert.deepEqual(stored, { id: receipt.id, reporter: null, category: "offensive", details: "Please review this", context: { playlistSource: "aerobeat", playlistId: "p1", songKeys: ["beatsaver:abc", "youtube:xyz"] }, contact: { name: "Reporter", email: "edited@example.com" }, at: "2026-12-03T13:00:00.000Z", status: "open" });
    }),
  },
  {
    name: "authenticated content accepts all categories and optional fields without identity inference",
    fn: () => fixture(async ({ reports }) => {
      for (const category of ["offensive", "broken", "other"]) {
        const receipt = await reports.submit("subject", { category, details: "details" });
        const row = await reports.get(receipt.id);
        assert.equal(row.reporter, "subject");
        assert.equal(row.category, category);
        assert.equal(Object.hasOwn(row, "contact"), false);
        assert.equal(Object.hasOwn(row, "target"), false);
      }
    }),
  },
  {
    name: "legacy receipt/storage and actual offensive-handle snapshot survive later profile changes",
    fn: () => fixture(async ({ reports, social }) => {
      await social.putProfile("target", { handle: "actual_handle", number: "1234", handleChangedAt: "2026-12-01T00:00:00Z" });
      assert.deepEqual(await reports.submit("reporter", { athlete: "target", reason: "offensive_handle" }), { reported: true });
      await social.putProfile("target", { handle: "new_handle", handleChangedAt: "2026-12-03T14:00:00Z" });
      const [row] = await reports.list();
      assert.equal(row.target, "target");
      assert.equal(row.reporter, "reporter");
      assert.equal(row.reason, "offensive_handle");
      assert.deepEqual(row.handleSnapshot, { handle: "actual_handle#1234", changedAt: "2026-12-01T00:00:00Z" });
      assert.equal(Object.hasOwn(row, "reportedHandle"), false);
      for (const reason of ["harassment", "cheating"]) assert.deepEqual(await reports.submit("reporter", { athlete: "target", reason }), { reported: true });
      await reports.submit("reporter", { athlete: "missing", reason: "offensive_handle" });
      const missing = (await reports.list()).find(row => row.target === "missing");
      assert.equal(Object.hasOwn(missing, "handleSnapshot"), false);
      await social.putProfile("incomplete", { handle: "no_number" });
      await reports.submit("reporter", { athlete: "incomplete", reason: "offensive_handle" });
      assert.equal(Object.hasOwn((await reports.list()).find(row => row.target === "incomplete"), "handleSnapshot"), false);
      await social.putProfile("undated", { handle: "athlete", number: "0012" });
      await reports.submit("reporter", { athlete: "undated", reason: "offensive_handle" });
      assert.deepEqual((await reports.list()).find(row => row.target === "undated").handleSnapshot, { handle: "athlete#0012", changedAt: null });
    }),
  },
  {
    name: "invalid types, bounds, mixed bodies, anonymous legacy and self reports never mutate storage",
    fn: () => fixture(async ({ reports, social, root }) => {
      await social.putProfile("seed", { handle: "unchanged" });
      const before = await readFile(join(root, "social.json"), "utf8");
      const valid = { category: "other", details: "ok" };
      const bodies = [null, [], "text", {}, { ...valid, category: "unknown" }, { ...valid, details: "   " }, { ...valid, details: 12 }, { ...valid, details: "x".repeat(4001) }, { ...valid, reason: "cheating" }, { athlete: "target", reason: "cheating", details: "mixed" }, { athlete: "seed", reason: "cheating" }, { athlete: "", reason: "cheating" }, { athlete: 123, reason: "cheating" }, { athlete: "target", reason: "unknown" }, { ...valid, extra: true }, { ...valid, context: null }, { ...valid, context: [] }, { ...valid, context: { extra: "x" } }, { ...valid, context: { playlistSource: "youtube" } }, { ...valid, context: { playlistSource: 1 } }, { ...valid, context: { playlistId: 12 } }, { ...valid, context: { playlistId: "x".repeat(257) } }, { ...valid, context: { songKeys: "abc" } }, { ...valid, context: { songKeys: Array(21).fill("abc") } }, { ...valid, context: { songKeys: [12] } }, { ...valid, context: { songKeys: [null] } }, { ...valid, context: { songKeys: [" "] } }, { ...valid, context: { songKeys: ["x".repeat(257)] } }, { ...valid, contact: null }, { ...valid, contact: [] }, { ...valid, contact: { subject: "fake" } }, { ...valid, contact: { name: 1 } }, { ...valid, contact: { name: "x".repeat(101) } }, { ...valid, contact: { email: 1 } }, { ...valid, contact: { email: "x".repeat(255) } }, { ...valid, contact: { email: "not-an-email" } }];
      for (const body of bodies) await rejects(() => reports.submit("seed", body), "invalid_request");
      await rejects(() => reports.submit(null, { athlete: "target", reason: "cheating" }), "invalid_request");
      for (const actor of [undefined, 12, "", " "]) await rejects(() => reports.submit(actor, valid), "invalid_request");
      assert.equal(await readFile(join(root, "social.json"), "utf8"), before);
      assert.deepEqual(await reports.list(), []);
    }),
  },
  {
    name: "all maximum lengths and 20 song keys are accepted",
    fn: () => fixture(async ({ reports }) => {
      const receipt = await reports.submit(null, { category: "broken", details: "d".repeat(4000), context: { playlistSource: "beatsaver", playlistId: "p".repeat(256), songKeys: Array(20).fill("s".repeat(256)) }, contact: { name: "n".repeat(100), email: `${"e".repeat(250)}@a.b` } });
      assert.equal((await reports.get(receipt.id)).context.songKeys.length, 20);
    }),
  },
  {
    name: "list/read/close roundtrip retains legacy records and sorting and reports missing ids",
    fn: () => fixture(async ({ reports, social, nextDay }) => {
      await social.put("report#old", "report", { id: "old", reporter: "legacy", target: "target", reason: "cheating", at: "2026-12-01T00:00:00Z", status: "open" });
      await social.put("report#unrelated", "other", { at: "2099-01-01" });
      const first = await reports.submit(null, { category: "broken", details: "first" });
      nextDay();
      const second = await reports.submit(null, { category: "other", details: "second" });
      assert.deepEqual((await reports.list()).map(row => row.id), [second.id, first.id, "old"]);
      const old = await reports.get("old");
      assert.deepEqual(await reports.close("old", "dismissed"), { ...old, status: "dismissed" });
      assert.deepEqual(await reports.get("old"), { ...old, status: "dismissed" });
      assert.equal(Object.hasOwn((await reports.list())[0], "pk"), false);
      await rejects(() => reports.get("missing"), "provider_not_found");
      await rejects(() => reports.close("missing", "dismissed"), "provider_not_found");
      for (const status of ["open", "actioned", "dismissed"]) assert.equal((await reports.close("old", status)).status, status);
      const closed = await reports.get("old");
      for (const status of ["resolved", "closed", null, 1]) await rejects(() => reports.close("old", status), "invalid_request");
      assert.deepEqual(await reports.get("old"), closed);
    }),
  },
  {
    name: "authenticated legacy/content share existing daily 20 cap; anonymous has no invented counter",
    fn: () => fixture(async ({ reports, social, root, nextDay }) => {
      for (let i = 0; i < 20; i++) await reports.submit("subject", i % 2 ? { athlete: "target", reason: "cheating" } : { category: "other", details: "ok" });
      await rejects(() => reports.submit("subject", { category: "other", details: "over" }), "rate_limited");
      assert.equal((await reports.list()).length, 20);
      for (let i = 0; i < 21; i++) await reports.submit(null, { category: "other", details: "anonymous" });
      const data = JSON.parse(await readFile(join(root, "social.json"), "utf8"));
      assert.deepEqual(Object.keys(data.counters), ["report#subject#2026-12-03"]);
      assert.equal(data.counters["report#subject#2026-12-03"].n, 21);
      await reports.submit("other-subject", { category: "other", details: "separate" });
      nextDay();
      await reports.submit("subject", { athlete: "target", reason: "harassment" });
      assert.equal((await reports.list()).length, 43);
      assert.equal(await social.get("report#null", "report"), null);
    }),
  },
];

suite("reports");
for (const { name, fn } of cases) test(name, fn);
