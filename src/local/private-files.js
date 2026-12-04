// @ts-check
// Local counterpart of size-locked private object URLs, for loopback development/tests.
// The host supplies its bound loopback origin; tokens are local, memory-only and expire.
import { randomBytes } from "node:crypto";
export function createLocalPrivateFiles({ blobs, origin, now = Date.now }) {
  const grants = new Map();
  function issue(method, key, bytes) {
    const token = randomBytes(24).toString("hex");
    grants.set(token, { method, key, bytes, expires: now() + 3600_000 });
    return `${origin()}/private-files/${token}`;
  }
  return {
    async presignPut(key, bytes) { return issue("PUT", key, bytes); },
    async presignGet(key) { return issue("GET", key); },
    async handle(req, res) {
      const path = new URL(req.url, origin()).pathname;
      if (!path.startsWith("/private-files/")) return false;
      const grant = grants.get(path.slice("/private-files/".length));
      if (!grant || grant.method !== req.method || now() >= grant.expires) { res.writeHead(403); res.end(); return true; }
      if (grant.method === "PUT") {
        const chunks = []; let size = 0;
        for await (const chunk of req) { size += chunk.length; if (size > grant.bytes) { res.writeHead(400); res.end(); return true; } chunks.push(chunk); }
        if (size !== grant.bytes) { res.writeHead(400); res.end(); return true; }
        await blobs.put(grant.key, Buffer.concat(chunks)); res.writeHead(200); res.end();
      } else {
        const bytes = await blobs.get(grant.key);
        if (!bytes) { res.writeHead(404); res.end(); return true; }
        res.writeHead(200, { "content-type": "application/gzip", "cache-control": "private, no-store", "content-length": bytes.byteLength }); res.end(bytes);
      }
      return true;
    },
  };
}
