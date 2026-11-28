// @ts-check
// Compute runner seam: runs bsgen.
//
// Two implementations exist for real: a local subprocess runner used here, and an
// AWS batch/GPU runner added later. The pipeline must not care which.
//
// One contract point that matters: capacity() reports whether the configured
// device can produce full-quality output. When GPU is unavailable in production the
// service returns compute_unavailable rather than falling back to CPU, because CPU
// runs make one attempt instead of three and land measurably further from the
// requested stars. The athlete cannot tell degraded output from a bad model, so the
// honest answer is "busy", not a worse chart.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const run = promisify(execFile);

/**
 * @typedef {import("../seams/contracts.js").GenerationRequest} GenerationRequest
 * @typedef {import("../seams/contracts.js").GenerationResult} GenerationResult
 */

/**
 * @typedef {object} ComputeOptions
 * @property {string} bsgenRoot      Path to the bsgen checkout.
 * @property {string} python         Interpreter with bsgen installed.
 * @property {"cuda" | "cpu"} device
 * @property {string | null} [weightsDir]  Local weights folder; omit to let bsgen fetch.
 */

/**
 * @param {ComputeOptions} options
 */
export function createLocalComputeRunner(options) {
  const { bsgenRoot, python, device, weightsDir = null } = options;

  /** @type {Promise<string> | null} */
  let weightsCache = null;

  return {
    /** @param {GenerationRequest} request */
    async run(request) {
      // The runner enforces the device policy rather than trusting callers, because
      // a caller asking for CPU in production is never the intent.
      if (device !== "cuda") {
        throw Object.assign(new Error("compute unavailable: no GPU device configured"), {
          code: "compute_unavailable",
        });
      }
      await mkdir(request.outDir, { recursive: true });

      const args = [
        "scripts/generate.py",
        "--audio",
        request.audioPath,
        "--stars",
        ...request.stars.map(String),
        "--seed",
        String(request.seed),
        "--format",
        request.format,
        "--device",
        device,
        "--out",
        request.outDir,
      ];
      if (request.bpmOverride !== null) args.push("--bpm", String(request.bpmOverride));
      if (request.offsetMs !== 0) args.push("--offset-ms", String(request.offsetMs));

      const started = Date.now();
      /** @type {{stdout: string, stderr: string}} */
      let result;
      try {
        result = await run(python, args, {
          cwd: bsgenRoot,
          maxBuffer: 64 * 1024 * 1024,
          env: {
            ...process.env,
            ...(weightsDir ? { BSGEN_MODELS: weightsDir } : {}),
          },
        });
      } catch (error) {
        const stderr = /** @type {{stderr?: string}} */ (error).stderr ?? "";
        // An OOM on the card is capacity pressure, not a bad request. Classifying it
        // as generation_failed would retry it against the same full GPU forever.
        if (/OutOfMemoryError|CUDA out of memory/i.test(stderr)) {
          throw Object.assign(new Error("compute unavailable: GPU memory exhausted"), {
            code: "compute_unavailable",
          });
        }
        throw Object.assign(new Error(`bsgen run failed: ${stderr.slice(-2000)}`), {
          code: "generation_failed",
        });
      }

      const packagePath = lastLine(result.stdout).trim();
      if (!packagePath) {
        throw Object.assign(new Error("bsgen produced no package path"), { code: "generation_failed" });
      }
      return {
        packagePath,
        elapsedMs: Date.now() - started,
        bsgenVersion: await this.version(),
      };
    },

    async capacity() {
      return { available: device === "cuda", devices: device === "cuda" ? 1 : 0 };
    },

    async weightsHash() {
      // Weights have already changed once under a stable Hugging Face repo id, so the
      // recipe records a content hash rather than the id.
      if (weightsCache) return weightsCache;
      weightsCache = (async () => {
        const metaPath = join(bsgenRoot, "weights.json");
        try {
          const raw = await readFile(metaPath, "utf8");
          return createHash("sha256").update(raw).digest("hex");
        } catch {
          // No manifest checked in: derive from the version + device policy so the
          // fingerprint is at least stable and does not silently mean "unknown".
          return createHash("sha256").update(`unpinned:${await this.version()}`).digest("hex");
        }
      })();
      return weightsCache;
    },

    async version() {
      try {
        const pkg = JSON.parse(await readFile(join(bsgenRoot, "pyproject.toml"), "utf8"));
        void pkg;
      } catch {
        // pyproject is TOML, not JSON; fall through to the release tag marker.
      }
      try {
        const { stdout } = await run("git", ["describe", "--tags", "--abbrev=0"], { cwd: bsgenRoot });
        return stdout.trim().replace(/^v/, "");
      } catch {
        return "unknown";
      }
    },
  };
}

/** @param {string} text */
function lastLine(text) {
  const lines = text.trim().split("\n");
  return lines.at(-1) ?? "";
}