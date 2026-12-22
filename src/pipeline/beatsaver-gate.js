// @ts-check
// Real acceptance gate: shells into AeroBeat's vendor package and runs
// inspectBeatSaverArchive. This is the same code the AeroBeat importer uses, so a
// package that passes here is a package that imports.
//
// Kept behind a process boundary on purpose: it keeps AeroBeat's web dependencies
// out of this service's dependency graph, and it means the gate tests the real
// artifact rather than an in-memory approximation.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";

const run = promisify(execFile);

/**
 * @param {{vendorRepoPath: string}} options
 * @returns {import("./gate.js").AcceptanceGate}
 */
export function createAeroBeatGate({ vendorRepoPath }) {
  const script = join(vendorRepoPath, "scripts", "e2e-inspect.mjs");

  return {
    /** @param {string} packagePath */
    async inspect(packagePath) {
      try {
        const { stdout } = await run("node", [script, packagePath], {
          cwd: vendorRepoPath,
          timeout: 120_000,
          maxBuffer: 8 * 1024 * 1024,
        });
        const parsed = JSON.parse(stdout);
        // The probe reports a manifest on success; a code means it failed.
        if (typeof parsed.code === "string") {
          return { ok: false, code: mapCode(parsed.code), message: parsed.message ?? "intake failed" };
        }
        return { ok: true, manifest: parsed };
      } catch (error) {
        const stdout = /** @type {{stdout?: string}} */ (error).stdout ?? "";
        try {
          const parsed = JSON.parse(stdout);
          if (typeof parsed.code === "string") {
            return { ok: false, code: mapCode(parsed.code), message: parsed.message ?? "intake failed" };
          }
        } catch {
          /* fall through */
        }
        // The probe itself broke (crash, timeout): that says nothing about the map.
        return {
          ok: false,
          code: "generation_failed",
          message: `intake probe failed: ${/** @type {Error} */ (error).message}`,
        };
      }
    },
  };
}

/**
 * The vendor layer emits short codes; the published taxonomy uses fuller ones.
 * @param {string} code
 */
function mapCode(code) {
  /** @type {Record<string, string>} */
  const map = {
    archive: "archive_invalid",
    unsupported: "unsupported_format",
  };
  return map[code] ?? code;
}