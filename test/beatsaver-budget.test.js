// @ts-check
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { suite, test } from "../scripts/run-tests.js";
import { createBeatSaverProvider } from "../src/providers/beatsaver.js";
import { checkPlaylist } from "../src/domain/playlist-check.js";

suite("BeatSaver network budget");
const ref = { provider: "beatsaver", mapId: "abc" };

test("worker defaults retain three attempts and 30s signals", async () => {
  let calls = 0;
  const deadlines = [], timeout = AbortSignal.timeout;
  AbortSignal.timeout = (ms) => { deadlines.push(ms); return timeout(ms); };
  try {
    const provider = createBeatSaverProvider({ fetchImpl: async (_url, options) => {
      calls++;
      assert.ok(options.signal);
      return new Response("unavailable", { status: 503 });
    } });
    await assert.rejects(() => provider.resolve(ref), { code: "provider_unavailable" });
    assert.equal(calls, 3);
    assert.deepEqual(deadlines, [30_000, 30_000, 30_000]);
  } finally {
    AbortSignal.timeout = timeout;
  }
});

test("configured attempts retry response-body failures and preserve archive digest", async () => {
  let calls = 0;
  const bytes = Buffer.from("complete archive bytes");
  const provider = createBeatSaverProvider({ attempts: 2, fetchImpl: async () => {
    calls++;
    if (calls === 1) return new Response(new ReadableStream({ start(c) { c.error(new Error("body interrupted")); } }));
    if (calls === 2) return Response.json({ versions: [{ downloadURL: "https://example.test/archive" }] });
    return new Response(bytes);
  } });
  const result = await provider.resolve(ref);
  assert.equal(calls, 3);
  assert.equal(result.archiveDigest, createHash("sha256").update(bytes).digest("hex"));
});

test("one attempt does not retry or back off on provider errors", async () => {
  let calls = 0;
  const provider = createBeatSaverProvider({ attempts: 1, fetchImpl: async () => {
    calls++;
    return new Response("busy", { status: 503 });
  } });
  await assert.rejects(() => provider.resolve(ref), { code: "provider_unavailable" });
  assert.equal(calls, 1);
  assert.throws(() => createBeatSaverProvider({ attempts: 0 }), RangeError);
});

test("native timeout exceptions retain the provider error code", async () => {
  const provider = createBeatSaverProvider({ attempts: 1, fetchImpl: async () => {
    throw new DOMException("deadline exceeded", "TimeoutError");
  } });
  await assert.rejects(() => provider.resolve(ref), { code: "provider_unavailable", message: "deadline exceeded" });
});

// Real fetch against a local HTTP peer verifies that AbortSignal covers time
// after headers, not just the initial connection. No external network is used.
for (const stall of ["headers", "metadata body", "archive body"]) {
  test(`slow ${stall} returns failed mechanical rows within the budget`, async () => {
    let calls = 0;
    const server = createServer((req, res) => {
      calls++;
      const metadata = req.url.startsWith("/maps/");
      if (stall === "headers") return;
      if (metadata && stall === "archive body") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ versions: [{ downloadURL: "https://example.test/archive" }] }));
      } else {
        res.writeHead(200, { "content-type": metadata ? "application/json" : "application/zip" });
        res.write(metadata ? '{"versions":[' : "partial archive");
      }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const provider = createBeatSaverProvider({ timeoutMs: 150, attempts: 1,
      fetchImpl: (url, options) => fetch(`http://127.0.0.1:${address.port}${new URL(url).pathname}`, options) });
    const start = performance.now();
    try {
      const report = await checkPlaylist({
        playlist: { songs: ["a", "b", "c", "d"].map((mapId) => ({ ...ref, mapId })) },
        settings: {}, recentSongs: new Set(),
        lookupChart: async (song) => { await provider.resolve(song); return { hit: true, difficulties: ["1", "2", "3", "4", "5"] }; },
        songInfo: async () => ({ available: true }),
      });
      assert.equal(report.passed, false);
      const rows = report.results.filter((r) => r.rule.endsWith(": chart ready"));
      assert.equal(rows.length, 4);
      assert.ok(rows.every((r) => !r.ok && r.detail === "chart lookup failed; retry check"));
      assert.equal(calls, stall === "archive body" ? 8 : 4);
      assert.ok(performance.now() - start < 1500, "returns before the HTTP deadline, including body download");
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
}
