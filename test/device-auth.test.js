// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalKv } from "../src/local/settings-picks.js";
import { createDeviceAuth, createSessionTokens } from "../src/domain/device-auth.js";
import { createApi } from "../src/api/handler.js";

async function harness() {
  let t = 1_800_000_000_000;
  const now = () => t;
  const tokens = createSessionTokens("k".repeat(32));
  const deviceAuth = createDeviceAuth({ store: createLocalKv({ root: await mkdtemp(join(tmpdir(), "da-")), now }), tokens, verificationUri: "https://x/link/", now });
  const resolveIdentity = async (tok) => {
    if (tok === "web") return { subject: "ath1", tier: "paid", verified: true };
    const id = tok?.startsWith("abs1.") ? tokens.verify(tok, "id", t) : null;
    return id ? { subject: id, tier: "paid", verified: true } : null;
  };
  const api = createApi({ pipeline: /** @type {any} */ ({}), deviceAuth, resolveIdentity });
  const call = (path, body, tok) => api.handle({ method: path === "/v1/me" ? "GET" : "POST", path, body, headers: tok ? { authorization: `Bearer ${tok}` } : {} });
  return { call, tick: (ms) => { t += ms; } };
}
suite("device sign-in");
test("start → pending → approve on another device → token → /v1/me → refresh; one use", async () => {
  const h = await harness();
  const s = /** @type {any} */ ((await h.call("/v1/auth/device")).body);
  assert.match(s.userCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(/** @type {any} */ ((await h.call("/v1/auth/device/token", { deviceCode: s.deviceCode })).body).code, "authorization_pending");
  assert.equal((await h.call("/v1/auth/device/token", { deviceCode: s.deviceCode })).status, 429, "slow_down");
  assert.equal((await h.call("/v1/auth/device/approve", { userCode: s.userCode })).status, 401, "approver must be signed in");
  assert.equal((await h.call("/v1/auth/device/approve", { userCode: s.userCode.toLowerCase().replace("-", "") }, "web")).status, 200, "code is case/dash tolerant");
  h.tick(6000);
  const tok = /** @type {any} */ ((await h.call("/v1/auth/device/token", { deviceCode: s.deviceCode })).body);
  assert.ok(tok.idToken.startsWith("abs1."));
  assert.equal((await h.call("/v1/me", undefined, tok.idToken)).status, 200);
  assert.equal(/** @type {any} */ ((await h.call("/v1/auth/device/token", { deviceCode: s.deviceCode })).body).code, "expired_token", "one use");
  const r = /** @type {any} */ ((await h.call("/v1/auth/refresh", { refreshToken: tok.refreshToken })).body);
  assert.ok(r.idToken);
  assert.equal((await h.call("/v1/auth/refresh", { refreshToken: tok.idToken })).status, 401, "an id token is not a refresh token");
});
test("codes expire after 10 minutes", async () => {
  const h = await harness();
  const s = /** @type {any} */ ((await h.call("/v1/auth/device")).body);
  h.tick(601_000);
  assert.equal((await h.call("/v1/auth/device/approve", { userCode: s.userCode }, "web")).status, 400);
  assert.equal(/** @type {any} */ ((await h.call("/v1/auth/device/token", { deviceCode: s.deviceCode })).body).code, "expired_token");
});
