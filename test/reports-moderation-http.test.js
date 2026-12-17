// Actual Node HTTP → production handler/domain/file stores. Identity only is synthetic.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createFriends } from "../src/domain/friends.js";
import { createFriendGraph } from "../src/domain/friend-graph.js";
import { createFriendActivity } from "../src/domain/friend-activity.js";
import { createMusic } from "../src/domain/music.js";
import { createDmca } from "../src/domain/dmca.js";
import * as stores from "../src/local/settings-picks.js";

suite("reports/moderation actual HTTP");
test("anonymous intake, adjudication, warnings, restrictions and preserved private/safety flows", async () => {
  const root = await mkdtemp(join(tmpdir(), "friends-reports-http-"));
  const social = stores.createLocalSocialStore({ root });
  const settings = stores.createLocalSettingsStore({ root });
  const friends = createFriends({ social });
  const graph = createFriendGraph({ social, settings });
  const friendActivity = createFriendActivity({ social });
  const music = createMusic({ social, settings, pipeline: {}, picks: stores.createLocalPickStore({ root }) });
  const dmca = createDmca({ social, settings, pipeline: {}, playlists: {}, library: music });
  const identities = Object.fromEntries(["target", "reporter", "other", "spare", "root", "first", "second"].map(subject => [subject, { subject, verified: true, tier: subject === "root" ? "admin" : "paid" }]));
  const api = createApi({ pipeline: {}, friends, graph, friendActivity, music, dmca, settings,
    activity: stores.createLocalActivityStore({ root }), ratings: stores.createLocalRatingStore({ root }),
    resolveIdentity: async token => identities[token] ?? null });
  let requests = 0, checks = 0;
  const server = createServer(async (req, res) => {
    try {
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString("utf8");
      const url = new URL(req.url, "http://localhost");
      const result = await api.handle({ method: req.method, path: url.pathname, headers: req.headers,
        query: Object.fromEntries(url.searchParams), body: raw ? JSON.parse(raw) : undefined });
      requests++;
      res.writeHead(result.status, { "content-type": "application/json", ...result.headers });
      res.end(JSON.stringify(result.body));
    } catch (error) { res.writeHead(500, { "content-type": "application/json" }); res.end(JSON.stringify({ error: error.message })); }
  });
  const check = (name, condition) => { assert.ok(condition, name); checks++; };
  try {
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (method, path, token, body, expected = 200) => {
      const response = await fetch(base + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const result = await response.json();
      assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
      checks++; return result;
    };
    const contenders = ["first", "second"];
    for (const token of contenders) await call("PUT", "/v1/me/age", token, { month: 2, year: 1988 });
    for (const handle of ["a_d_m1n", "f_u_c_k123", "ab", "Athlete"]) {
      await call("PUT", "/v1/friends/me", "first", { handle }, 400);
    }
    const race = await Promise.all(contenders.map(async (token, i) => {
      const response = await fetch(base + "/v1/friends/me", { method: "PUT",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ handle: i ? "sky_7" : "Sky_7" }) });
      return { token, status: response.status, body: await response.json() };
    }));
    const [winner, loser] = race.sort((a, b) => a.status - b.status);
    assert.deepEqual([winner.status, loser.status], [200, 409]);
    assert.match(winner.body.handle, /^sky_7#\d{4}$/i);
    assert.equal(loser.body.code, "handle_taken");
    assert.equal(loser.body.retryable, false);
    assert.match(loser.body.message, /taken/);
    assert.equal((await call("GET", "/v1/friends/me", winner.token)).handle, winner.body.handle);
    await call("PUT", "/v1/friends/me", loser.token, { handle: "NewChoice" });
    for (const [subject, handle] of [["target", "Scunthorpe"], ["reporter", "SkyRunner"], ["other", "River"], ["spare", "Garden"]]) {
      await call("PUT", "/v1/me/age", subject, { month: 2, day: 29, year: 1988 });
      await call("PUT", "/v1/friends/me", subject, { handle });
      await call("PUT", "/v1/me/rights", subject, { accepted: true });
    }
    await call("PUT", "/v1/friends/me", "spare", { handle: "f_u_c_k123" }, 400);
    await call("POST", "/v1/reports", null, { athlete: "target", reason: "harassment" }, 401);
    await call("GET", "/v1/admin/reports", null, undefined, 401);
    await call("GET", "/v1/admin/reports", "reporter", undefined, 403);
    const receipt = await call("POST", "/v1/reports", null, { category: "broken", details: "Owned synthetic map issue", context: { playlistSource: "beatsaver", playlistId: "123", songKeys: ["beatsaver:abc", "beatsaver:def"] }, contact: { name: "Synthetic", email: "owned@example.test" } }, 201);
    check("minimal anonymous receipt", receipt.reported === true && typeof receipt.id === "string" && Object.keys(receipt).length === 2);
    const list = await call("GET", "/v1/admin/reports", "root");
    const content = list.reports.find(r => r.id === receipt.id);
    check("stored anonymous content/context/contact", content.reporter === null && content.context.songKeys.length === 2 && content.contact.email === "owned@example.test");
    const contentPath = `/v1/admin/reports/${encodeURIComponent(receipt.id)}`;
    await call("POST", contentPath, "reporter", { status: "actioned" }, 403);
    await call("POST", contentPath, "root", { status: "actioned" });
    check("final content decision cannot reopen", (await call("POST", contentPath, "root", { status: "open" })).status === "actioned");
    await call("POST", "/v1/reports", null, { category: "other", details: "x", athlete: "target", reason: "offensive_handle" }, 400);
    const targetBefore = await call("GET", "/v1/friends/me", "target");
    for (const peer of ["reporter", "other"]) {
      await call("POST", "/v1/friends/requests", peer, { code: targetBefore.code });
      await call("POST", `/v1/friends/requests/${peer}/accept`, "target", {});
    }
    const spare = await call("GET", "/v1/friends/me", "spare");
    await call("POST", "/v1/friends/requests", "target", { code: spare.code });
    const invite = await call("POST", "/v1/friends/invites", "target", {}, 201);
    const playlist = await call("POST", "/v1/music/playlists", "target", { title: "Owned private playlist", songs: [] }, 201);
    await call("PUT", `/v1/music/playlists/${playlist.id}/shares`, "target", { friends: ["reporter", "other"] });
    await call("POST", "/v1/activity", "target", { kind: "playlist_play", playlist: "owned_http", durationSec: 120, completed: true, score: { points: 100 } }, 201);
    const beforeFeed = await call("GET", "/v1/friends/feed", "reporter");
    const workout = beforeFeed.items.find(r => r.athleteId === "target");
    check("real fitness event was shared before restriction", Boolean(workout));
    await call("PUT", `/v1/friends/feed/target/${workout.id}/reaction`, "reporter", { emoji: "heart" });
    const legacy = async (actor = "reporter", reason = "offensive_handle") => {
      const prior = new Set((await call("GET", "/v1/admin/reports", "root")).reports.map(r => r.id));
      const body = await call("POST", "/v1/reports", actor, { athlete: "target", reason }, 201);
      check("legacy receipt preserved", body.reported === true && Object.keys(body).length === 1);
      return (await call("GET", "/v1/admin/reports", "root")).reports.find(r => !prior.has(r.id));
    };
    const adjudicate = (r, body) => call("POST", `/v1/admin/reports/${encodeURIComponent(r.id)}`, "root", body);
    // Historical offensive handles cannot be created by today's filter. Seed only this
    // owned legacy profile state through the real file store, never fabricate responses.
    const historicalHandle = async (handle, number, day) => {
      const profile = await social.getProfile("target");
      await social.putProfile("target", { ...profile, handle, number, handleChangedAt: `2026-10-${day}T12:00:00.000Z` });
      await social.claim(`handle#${handle.toLowerCase()}#${number}`, "target");
    };
    await historicalHandle("fuck", "4501", "01");
    const one = await legacy(), duplicate = await legacy();
    check("snapshot is actual full handle/generation", one.handleSnapshot.handle === "fuck#4501" && one.handleSnapshot.changedAt === "2026-10-01T12:00:00.000Z");
    check("unreviewed report does not punish", (await call("GET", "/v1/friends/me", "target")).moderation.strikes === 0);
    await adjudicate(one, { decision: "uphold_handle", reason: "Confirmed owned test" });
    const first = await call("GET", "/v1/friends/me", "target");
    check("first strike warns and safe name replaces original", first.moderation.strikes === 1 && !first.moderation.restricted && first.handle.startsWith("athlete#"));
    const inbox = await call("GET", "/v1/inbox", "target");
    const warning = inbox.items.find(m => m.kind === "friends_moderation");
    check("actual in-game first warning exists", warning?.title === "Friends conduct warning" && warning.body.includes("warning 1"));
    await call("POST", `/v1/inbox/${warning.id}/read`, "target", {});
    await Promise.all([adjudicate(one, { decision: "uphold_handle" }), adjudicate(duplicate, { decision: "uphold_handle" })]);
    check("duplicates/retries count original conduct once", (await call("GET", "/v1/friends/me", "target")).moderation.strikes === 1);
    const inboxAgain = await call("GET", "/v1/inbox", "target");
    check("retry preserves one read warning", inboxAgain.items.filter(m => m.kind === "friends_moderation").length === 1 && inboxAgain.items.find(m => m.id === warning.id).read);
    for (const [handle, number, day, count] of [["shit", "4502", "02", 2], ["bitch", "4503", "03", 3]]) {
      await historicalHandle(handle, number, day);
      await adjudicate(await legacy(), { decision: "uphold_handle" });
      const me = await call("GET", "/v1/friends/me", "target");
      check(`confirmed standing ${count}`, me.moderation.strikes === count && me.moderation.restricted === (count >= 3));
    }
    check("actual restriction notice exists", (await call("GET", "/v1/inbox", "target")).items.some(m => m.title === "Friends are restricted"));
    await call("POST", "/v1/friends/requests", "target", { code: spare.code }, 403);
    await call("POST", "/v1/friends/requests/reporter/accept", "target", {}, 403);
    await call("POST", "/v1/friends/requests/target/accept", "spare", {}, 404);
    await call("POST", "/v1/friends/invites", "target", {}, 403);
    for (const locator of [{ code: targetBefore.code }, { invite: invite.token }]) {
      const result = await call("POST", "/v1/friends/requests", "spare", locator);
      check("restricted target lookup stays opaque", result.sent === true && !result.friends);
    }
    check("restricted workouts hidden", !(await call("GET", "/v1/friends/feed", "reporter")).items.some(r => r.athleteId === "target"));
    check("restricted friend summary hidden", !(await call("GET", "/v1/friends/view", "reporter")).cards.some(r => r.athleteId === "target"));
    await call("PUT", `/v1/friends/feed/reporter/${workout.id}/reaction`, "target", { emoji: "heart" }, 403);
    await call("DELETE", `/v1/friends/feed/target/${workout.id}/reaction`, "reporter");
    const stillPrivate = await call("POST", "/v1/music/playlists", "target", { title: "Still private", songs: [] }, 201);
    await call("PUT", `/v1/music/playlists/${stillPrivate.id}/shares`, "target", { friends: ["reporter"] }, 403);
    await call("GET", `/v1/music/shared/target/${playlist.id}`, "reporter");
    await call("PUT", `/v1/music/playlists/${playlist.id}/shares`, "target", { friends: ["reporter"] });
    await call("GET", `/v1/music/shared/target/${playlist.id}`, "reporter");
    await call("GET", `/v1/music/shared/target/${playlist.id}`, "other", undefined, 404);
    await call("GET", "/v1/music", "target");
    await call("POST", "/v1/music/uploads", "target", { sha256: "invalid" }, 400); // actual upload validation, NOT an upload-success claim
    await call("POST", "/v1/activity", "target", { kind: "playlist_play", playlist: "owned_http", durationSec: 60, completed: true, score: { points: 101 } }, 201);
    await call("GET", "/v1/me/trends", "target");
    await call("POST", "/v1/reports", "target", { athlete: "reporter", reason: "harassment" }, 201);
    await call("POST", "/v1/friends/requests/reporter/decline", "target", {});
    await call("POST", "/v1/friends/spare/block", "target", {});
    await call("DELETE", "/v1/friends/spare/block", "target");
    await call("PUT", "/v1/friends/me", "target", { handle: "Richard", enabled: false });
    await call("PUT", "/v1/friends/me", "target", { enabled: true });
    check("toggle cannot clear strikes", (await call("GET", "/v1/friends/me", "target")).moderation.strikes === 3);
    const own = await call("GET", "/v1/me", "target");
    check("birthday shape preserved and no year", own.birthday.month === 2 && own.birthday.day === 29 && !JSON.stringify(own).includes("1988"));
    const mistaken = await legacy("other", "harassment");
    await adjudicate(mistaken, { status: "dismissed" });
    await adjudicate(mistaken, { decision: "reporter_abuse" });
    check("dismissal cannot become reporter punishment", (await call("GET", "/v1/friends/me", "other")).moderation.strikes === 0);
    await adjudicate(await legacy("other", "harassment"), { decision: "reporter_abuse" });
    check("explicit reporter abuse gets one warning", (await call("GET", "/v1/friends/me", "other")).moderation.strikes === 1);
    await call("DELETE", "/v1/friends/me", "target");
    check("social reset preserves standing", (await call("GET", "/v1/friends/me", "target")).moderation.restricted);
    await call("PUT", "/v1/friends/me", "target", { enabled: true });
    await call("POST", "/v1/friends/invites", "target", {}, 403);
    console.log(`ACTUAL reports/moderation HTTP: ${checks} checks, ${requests} real HTTP requests; all passed; synthetic local identity/legacy state only, no AWS or installed claim.`);
  } finally {
    if (server.listening) { const closed = once(server, "close"); server.close(); server.closeAllConnections(); await closed; }
    await rm(root, { recursive: true, force: true });
  }
});
