// @ts-check
// Local blob store: filesystem-backed. Used for laptops, tests, and as the
// contract reference the AWS implementation must match.

import { mkdir, readFile, writeFile, readdir, stat } from "node:fs/promises";
import { join, dirname, resolve, relative, sep } from "node:path";
import { createHash } from "node:crypto";

/**
 * @param {Uint8Array} body
 */
function sha256(body) {
  return createHash("sha256").update(body).digest("hex");
}

/**
 * @param {{root: string}} options
 */
export function createLocalBlobStore({ root }) {
  const base = resolve(root);

  // Keys are opaque and may contain slashes. Reject anything that escapes the root,
  // because a blob key derived from user input is otherwise a path-traversal write.
  /** @param {string} key */
  const pathFor = (key) => {
    if (typeof key !== "string" || key.length === 0) {
      throw new Error("blob key must be a non-empty string");
    }
    const target = resolve(join(base, key));
    if (target !== base && !target.startsWith(base + sep)) {
      throw new Error(`blob key escapes the store root: ${key}`);
    }
    return target;
  };

  /**
   * Recursively collect files under a directory as blob keys.
   * @param {string} dir
   * @returns {Promise<string[]>}
   */
  async function walk(dir) {
    /** @type {string[]} */
    const out = [];
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (/** @type {{code?: string}} */ (error).code === "ENOENT") return out;
      throw error;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        out.push(...(await walk(full)));
      } else if (entry.isFile()) {
        out.push(relative(base, full).split(sep).join("/"));
      }
    }
    return out;
  }

  return {
    /** @param {string} key */
    async get(key) {
      try {
        return new Uint8Array(await readFile(pathFor(key)));
      } catch (error) {
        if (/** @type {{code?: string}} */ (error).code === "ENOENT") return null;
        throw error;
      }
    },

    /** @param {string} key @param {Uint8Array} body @param {{ifAbsent?:boolean}} [options] */
    async put(key, body, options) {
      const target = pathFor(key);
      await mkdir(dirname(target), { recursive: true });
      try {
        await writeFile(target, body, { flag: options?.ifAbsent ? 'wx' : 'w' });
      } catch (error) {
        if (!options?.ifAbsent || /** @type {NodeJS.ErrnoException} */ (error).code !== 'EEXIST') throw error;
        if (sha256(await readFile(target)) !== sha256(body)) throw new Error(`Existing blob SHA256 checksum mismatch: ${key}`);
      }
      return { key, bytes: body.byteLength, sha256: sha256(body) };
    },

    /** @param {string} key */
    async has(key) {
      try {
        const s = await stat(pathFor(key));
        return s.isFile();
      } catch {
        return false;
      }
    },

    /** @param {string} key */
    async delete(key) {
      const { rm } = await import("node:fs/promises");
      await rm(pathFor(key), { force: true });
    },

    /** List without reading private file contents. @param {string} prefix */
    async listKeys(prefix) { const out = []; for (const key of await walk(base)) if (key.startsWith(prefix)) out.push({ key, bytes: (await stat(pathFor(key))).size }); return out; },
    /** @param {string} prefix */
    async list(prefix) {
      const all = await walk(base);
      /** @type {{key: string, bytes: number, sha256: string}[]} */
      const out = [];
      for (const key of all) {
        if (!key.startsWith(prefix)) continue;
        const body = new Uint8Array(await readFile(join(base, key)));
        out.push({ key, bytes: body.byteLength, sha256: sha256(body) });
      }
      return out;
    },
  };
}