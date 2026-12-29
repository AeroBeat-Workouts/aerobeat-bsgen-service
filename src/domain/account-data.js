// Account export/removal over the actual application stores. Authentication belongs to
// the caller: pass only the current, checked athlete ID, never a request-body owner.
import { stopSms } from "./notify.js";
import { forgetBookmarks, listBookmarkRows, newestFirst } from "./bookmarks.js";

export const ACCOUNT_DATA_RETENTION = Object.freeze({
  copyright: "Protected copyright notices, account decisions/strikes, delivery evidence and already-quarantined copyright files remain for legal handling; they are not restored to a deleted library.",
  sms: "Existing phone consent/opt-out proof keeps its existing five-year expiry; active phone ownership and pending verification are removed.",
  billing: "Owned AeroBeat subscriptions matching the configured plan are canceled before identity removal, without refunds, proration or a new invoice. Provider payment records and financially applied referral audit remain; other products are not canceled.",
  shared: "Shared chart caches, project compute/accounting records and other users' content are not account-owned files and are not deleted.",
});

// Do not return credentials, verification codes, internal serving keys or persisted
// signed URLs. File download grants below are generated for this response only.
const excluded = /password|secret|token|authorization|cookie|(^|_)(code|userCode|deviceCode)$|^(objectKey|pendingKey|retainedObjectKey|billingRef|identities|ip)$|url$/i;
export function sanitizeAccountData(value) {
  if (Array.isArray(value)) return value.map(sanitizeAccountData);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([k]) => !excluded.test(k)).map(([k, v]) => [k, sanitizeAccountData(v)]));
  if (typeof value === "string" && /[?&](?:X-Amz-Signature|X-Amz-Credential|token)=/i.test(value)) return "[private URL omitted]";
  return value;
}
const financiallyApplied = r => Boolean(r.firstPaidAt || r.creditedAt || (r.log ?? []).some(e => ["paid", "credited"].includes(e.state)));

/** All stores/domains are required: omission must not silently claim full deletion.
 * removeAccount is the existing identity-removal composition, called LAST.
 * files.presignGet uses the existing one-hour private download convention.
 */
export function createAccountData({ athletes, social, activity, ratings, picks, usage, kv, blobs, files, friends, graph, friendActivity, achievements, ghosts, recordings, removeAccount, now = Date.now }) {
  for (const [name, fn] of Object.entries({ athleteGet: athletes?.get, query: social?.query, scan: social?.scan, keysFor: social?.keysFor, clearCounters: social?.clearCounters, activityRemove: activity?.remove, ratingRemove: ratings?.remove, pickRemove: picks?.remove, usageExport: usage?.export, usageRemove: usage?.remove, deviceRemove: kv?.removeAccount, listKeys: blobs?.listKeys, presignGet: files?.presignGet, friendsForget: friends?.forget, graphForget: graph?.forget, activityForget: friendActivity?.forget, achievementsForget: achievements?.forget, ghostsForget: ghosts?.forget, removeAccount })) {
    if (typeof fn !== "function") throw new Error(`account data requires ${name}`);
  }
  const P = a => `ath#${a}`;
  const query = (pk, prefix = "") => social.query(pk, prefix, { includeExpired: true });
  const requireAccount = async a => {
    if (typeof a !== "string" || !a || a === "admin-token" || /[\/#|]/.test(a) || a === "." || a === "..") throw Object.assign(new Error("not an athlete account"), { code: "unauthenticated" });
    const account = await athletes.get(a);
    if (!account) throw Object.assign(new Error("sign in again"), { code: "unauthenticated" });
    return account;
  };
  const ownedGhosts = async a => (await social.scan("ghost#")).filter(r => r.sk === "meta" && r.owner === a);
  const ownedFiles = async a => {
    const out = [];
    for (const prefix of [`captures/${a}/`, `library-audio/${a}/`]) for (const f of await blobs.listKeys(prefix)) if (f.key.startsWith(prefix)) out.push({ ...f, kind: prefix.startsWith("captures/") ? "capture" : "music" });
    for (const r of await ownedGhosts(a)) {
      // Derive keys, rather than accepting an arbitrary stored key as ownership.
      if (!/^[a-f0-9]{64}$/.test(r.ghostId)) throw new Error("invalid owned ghost identity");
      for (const key of [`ghosts/pending/${r.ghostId}.gz`, `ghosts/published/${r.ghostId}.gz`]) if (await blobs.has(key)) out.push({ key, kind: "ghost", ghostId: r.ghostId });
    }
    return out;
  };
  return {
    async export(a) {
      const account = await requireAccount(a);
      const own = await query(P(a));
      const ghostRows = await ownedGhosts(a);
      const smsProof = (await social.scan("sms#")).filter(r => r.athleteId === a && /^(consent|optout)#/.test(r.sk));
      const referrals = (await social.scan("ref#")).filter(r => r.sk === "ref" && (r.invitee === a || r.inviter === a));
      const reports = (await social.scan("report#")).filter(r => r.sk === "report" && r.reporter === a).map(r => ({ id: r.id, at: r.at, category: r.category, reason: r.reason, target: r.target, details: r.details, context: r.context, contact: r.contact, status: r.status }));
      // Other users' reaction bodies and profiles are not exported. Only this
      // account's own reactions on another user's workout are included.
      const reactions = (await social.scan("ath#")).filter(r => r.pk !== P(a) && r.sk.startsWith("react#") && r.sk.endsWith(`#${a}`));
      const data = sanitizeAccountData({
        schemaVersion: 1, exportedAt: new Date(now()).toISOString(),
        account: { athleteId: account.athleteId, email: account.email, tier: account.tier, roles: account.roles ?? [], prefs: account.prefs ?? {}, createdAt: account.createdAt, updatedAt: account.updatedAt },
        profile: await social.getProfile(a),
        social: own.filter(r => r.sk !== "profile" && r.sk !== "smspending" && !r.sk.startsWith("react#") && !r.sk.startsWith("invite#")),
        invitations: own.filter(r => r.sk.startsWith("invite#")).map(r => ({ at: r.at, ...(r.exp ? { exp: r.exp } : {}) })),
        reactions, activity: await activity.recent(a, ""), rating: await ratings.get(a), picks: await picks.list(a), usage: await usage.export(a),
        achievements: await query(`achievements#${a}`), ghosts: ghostRows,
        bookmarks: (await listBookmarkRows(social, a)).map(({ sk: _s, ...r }) => r).sort(newestFirst),
        moderation: await query(`moderation#${a}`), referrals, reports, smsProof,
        notifications: (await query("notifyq")).filter(r => r.athleteId === a).map(({ sk: _s, ...r }) => r),
        retention: ACCOUNT_DATA_RETENTION,
      });
      data.files = [];
      for (const f of await ownedFiles(a)) data.files.push({ kind: f.kind, key: f.key, ...(f.bytes === undefined ? {} : { bytes: f.bytes }), downloadUrl: await files.presignGet(f.key), expiresIn: 3600 });
      if (recordings) {
        const recordingData = await recordings.export(a);
        data.recordings = { sessions: sanitizeAccountData(recordingData.sessions) };
        // Grants are freshly issued by the private recording adapter, not chart files.
        data.files.push(...recordingData.files);
      }
      return data;
    },

    async remove(a) {
      await requireAccount(a);
      // No credential is invalidated until every recoverable application cleanup
      // below has succeeded. Failures propagate; rerun with the same signed-in user.
      await stopSms(social, a, "account_delete", now());
      const own = await query(P(a));
      // Remove audio/pointers before removing the metadata needed to retry them.
      // Repoint shared generation to another actual owner's copy, or remove only
      // this obsolete pointer; shared charts and the other owner's audio survive.
      for (const f of await blobs.listKeys("upload-meta/")) {
        const raw = await blobs.get(f.key);
        if (!raw) continue;
        const m = JSON.parse(new TextDecoder().decode(raw));
        if (!String(m.objectKey ?? "").startsWith(`library-audio/${a}/`)) continue;
        const sha = f.key.slice("upload-meta/".length).replace(/\.json$/, "");
        let replacement;
        for (const o of await query(`music#${sha}`, "own#")) {
          const b = String(o.sk).slice(4);
          if (b === a) continue;
          const e = await social.get(P(b), `music#${sha}`);
          if (e && !e.removed && !e.retainedObjectKey && String(e.objectKey).startsWith(`library-audio/${b}/`) && await blobs.has(e.objectKey)) { replacement = e; break; }
        }
        if (replacement) await blobs.put(f.key, new TextEncoder().encode(JSON.stringify({ title: replacement.title, artist: replacement.artist, ext: replacement.ext, objectKey: replacement.objectKey, bytes: replacement.bytes })));
        else await blobs.delete(f.key);
      }
      for (const prefix of [`captures/${a}/`, `library-audio/${a}/`]) for (const f of await blobs.listKeys(prefix)) if (f.key.startsWith(prefix)) await blobs.delete(f.key);
      // Reuse account-removal domains, not Friends-only reset semantics.
      for (const r of await ownedGhosts(a)) if (r.pendingKey !== `ghosts/pending/${r.ghostId}.gz` || r.objectKey !== `ghosts/published/${r.ghostId}.gz`) throw new Error("owned ghost keys do not match its identity");
      await ghosts.forget(a);
      // Catch orphan ghost metadata when its owner index is missing.
      for (const r of await ownedGhosts(a)) {
        if (!/^[a-f0-9]{64}$/.test(r.ghostId)) throw new Error("invalid owned ghost identity");
        await social.put(r.pk, "withdrawn", { at: new Date(now()).toISOString() });
        await blobs.delete(`ghosts/pending/${r.ghostId}.gz`);
        await blobs.delete(`ghosts/published/${r.ghostId}.gz`);
        await social.del(r.pk, r.sk);
      }
      await achievements.forget(a);
      for (const r of await query(`achievements#${a}`)) await social.del(`achievements#${a}`, r.sk);
      await forgetBookmarks(social, a);
      await friendActivity.forget(a);
      await graph.forget(a);
      // Cross-account references only: do not erase another user's workout,
      // playlist, music copy, profile, rating or achievements.
      for (const r of await social.scan("ath#")) {
        if (r.pk === P(a)) continue;
        if ([`friend#${a}`, `in#${a}`, `out#${a}`, `block#${a}`].includes(r.sk) || r.sk.startsWith(`mshare#${a}#`) || (r.sk.startsWith("react#") && r.sk.endsWith(`#${a}`))) await social.del(r.pk, r.sk);
        else if (r.sk.startsWith("mpl#") && r.shares?.includes(a)) { const { pk, sk, ...d } = r; await social.put(pk, sk, { ...d, shares: d.shares.filter(b => b !== a) }); }
      }
      for (const r of await social.scan("music#")) if (r.sk === `own#${a}`) await social.del(r.pk, r.sk);
      for (const r of await social.scan("invite#")) if (r.athleteId === a) await social.del(r.pk, r.sk);
      for (const r of await social.scan("ref#")) if ((r.invitee === a || r.inviter === a) && !financiallyApplied(r)) {
        await social.del(`ath#${r.inviter}`, `ref#${r.invitee}`);
        await social.del(r.pk, r.sk);
      }
      for (const r of await social.scan("report#")) {
        if (r.reporter === a) await social.del(r.pk, r.sk);
        else if (r.target === a || r.finalDecision?.target === a || r.finalDecision?.reporter === a) {
          const { pk, sk, target: _a, handleSnapshot: _h, finalDecision: _f, moderation: _m, ...d } = r;
          await social.put(pk, sk, d);
        }
      }
      for (const r of await query("notifyq")) if (r.athleteId === a && !r.copyright) await social.del("notifyq", r.sk);
      for (const r of await query(`moderation#${a}`)) await social.del(`moderation#${a}`, r.sk);
      for (const r of own) {
        if (r.sk === "profile" || r.sk === "dmca-account" || r.sk.startsWith("strike#")) continue;
        if (r.sk.startsWith("music#") && r.retainedObjectKey) {
          await social.put(P(a), r.sk, { sha: r.sha, retainedObjectKey: r.retainedObjectKey, removed: r.removed, ...(r.removalNotices ? { removalNotices: r.removalNotices } : {}) });
        } else await social.del(P(a), r.sk);
      }
      await friends.forget(a);
      for (const key of await social.keysFor(a)) await social.release(key);
      await social.clearCounters(a);
      await activity.remove(a);
      await ratings.remove(a);
      await picks.remove(a);
      await usage.remove(a);
      await kv.removeAccount(a);
      await removeAccount(a);
      return { deleted: true, retention: ACCOUNT_DATA_RETENTION };
    },
  };
}
