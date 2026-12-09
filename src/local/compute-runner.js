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
import { readFile, mkdir, readdir } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const run = promisify(execFile);
import { analyzeOriginalAudio } from "../pipeline/musical-analysis.js";

/**
 * @typedef {import("../seams/contracts.js").GenerationRequest} GenerationRequest
 * @typedef {import("../seams/contracts.js").GenerationResult} GenerationResult
 */

/**
 * @typedef {object} ComputeOptions
 * @property {string} bsgenRoot      Path to the bsgen checkout.
 * @property {string} python         Interpreter with bsgen installed.
 * @property {string} [analyzerPath]  Explicit pure analyzer file; defaults to bsgenRoot/bsgen/musical_analysis.py.
 * @property {"cuda" | "cpu"} device
 * @property {string | null} [weightsDir]  Local weights folder; omit to let bsgen fetch.
 * @property {string} [modelRevision]  HF revision bsgen loads (default "v1.5").
 */

/**
 * @param {ComputeOptions} options
 */
export function createLocalComputeRunner(options) {
  const { bsgenRoot, python, device, analyzerPath, weightsDir = null, modelRevision = "v1.5" } = options;

  /** @type {Promise<string> | null} */
  let weightsCache = null;

  return {
    /** @param {{audioPath: string, outDir: string}} request */
    async analyzeAudio(request) {
      return analyzeOriginalAudio({ ...request, bsgenRoot, python, analyzerPath });
    },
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

      // bsgen logs a progress stream and finishes with `wrote <folder>`. Parsing the
      // last line alone is wrong: other lines follow it. Match the marker, and if it
      // is absent fall back to the single .zip under the output directory.
      const packagePath = parseWrotePath(result.stdout) ?? (await findOnlyZip(request.outDir));
      if (!packagePath) {
        throw Object.assign(
          new Error(`bsgen produced no package path in ${request.outDir}`),
          { code: "generation_failed" },
        );
      }
      return {
        packagePath,
        // The log carries the audio edits bsgen made (lead-in silence, gain). The
        // pipeline turns them into the audio manifest the client replays.
        log: result.stdout,
        elapsedMs: Date.now() - started,
        bsgenVersion: await this.version(),
      };
    },

    async capacity() {
      return { available: device === "cuda", devices: device === "cuda" ? 1 : 0 };
    },

    async weightsHash() {
      // Weights have changed once under a stable Hugging Face repo id, so the recipe
      // records a hash of the actual model files, not the repo id or version string.
      if (weightsCache) return weightsCache;
      weightsCache = hashModelFiles({ weightsDir, hfHome: hfHome(), revision: modelRevision });
      return weightsCache;
    },

    /** bsgen package version from pyproject.toml (e.g. "1.5.3"). */
    async version() {
      for (const p of [join(bsgenRoot, "pyproject.toml"), join(bsgenRoot, "..", "pyproject.toml")]) {
        try {
          const m = /^version\s*=\s*"([^"]+)"/m.exec(await readFile(p, "utf8"));
          if (m) return m[1];
        } catch {
          /* try the next location */
        }
      }
      return "unknown";
    },
  };
}

/** Hugging Face cache root, honouring HF_HOME / HF_HUB_CACHE like huggingface_hub does. */
function hfHome() {
  if (process.env.HF_HUB_CACHE) return process.env.HF_HUB_CACHE;
  return join(process.env.HF_HOME ?? join(homedir(), ".cache", "huggingface"), "hub");
}

/**
 * SHA-256 over the model files bsgen will load: each file's name and content hash, in
 * name order. Reads `BSGEN_MODELS` if set, else the HF cache snapshot for `revision`.
 * Throws rather than returning a placeholder: an unknown fingerprint would let a
 * weights swap reuse stale cache entries.
 * @param {{weightsDir: string | null, hfHome: string, revision: string}} o
 */
export async function hashModelFiles({ weightsDir, hfHome: hub, revision }) {
  let dir = weightsDir;
  if (!dir) {
    const repo = join(hub, "models--cata121--bsgen-1.0");
    const commit = (await readFile(join(repo, "refs", revision), "utf8")).trim();
    dir = join(repo, "snapshots", commit);
  }
  const names = (await readdir(dir)).filter((n) => /\.(safetensors|npz|json|pt)$/.test(n)).sort();
  if (!names.length) throw new Error(`no model files in ${dir}`);
  const outer = createHash("sha256");
  for (const name of names) {
    const inner = createHash("sha256");
    for await (const chunk of createReadStream(join(dir, name))) inner.update(chunk);
    outer.update(`${name}\0${inner.digest("hex")}\n`);
  }
  return outer.digest("hex");
}

/**
 * bsgen prints `wrote <folder>`, and writes a directory of loose files next to a
 * `<folder>.zip`. We want the zip: AeroBeat intake takes an archive, and the loose
 * directory is an implementation detail of bsgen.
 * @param {string} stdout
 * @returns {string | null}
 */
function parseWrotePath(stdout) {
  const matches = [...stdout.matchAll(/^wrote\s+(.+)$/gm)];
  if (matches.length === 0) return null;
  const folder = matches[matches.length - 1][1].trim();
  return folder.endsWith(".zip") ? folder : `${folder}.zip`;
}

/**
 * Fallback: find the zip under the output directory.
 * @param {string} dir
 * @returns {Promise<string | null>}
 */
async function findOnlyZip(dir) {
  const { readdir } = await import("node:fs/promises");
  /** @param {string} current @returns {Promise<string[]>} */
  async function walk(current) {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return [];
    }
    /** @type {string[]} */
    const found = [];
    for (const e of entries) {
      const full = join(current, e.name);
      if (e.isDirectory()) found.push(...(await walk(full)));
      else if (e.name.endsWith(".zip")) found.push(full);
    }
    return found;
  }
  const zips = await walk(dir);
  return zips.length === 1 ? zips[0] : (zips[0] ?? null);
}