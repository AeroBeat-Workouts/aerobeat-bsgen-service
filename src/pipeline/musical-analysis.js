// @ts-check
// Decode ORIGINAL audio once, before generation. bsgen is a separate AGPL program;
// its pure module is loaded directly, without importing its model/runtime package.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
const run = promisify(execFile);
export const MUSICAL_ANALYSIS_VERSION = "1.0.0";
export const MUSICAL_ANALYSIS_SOURCE = "261aef3ba8d1fe95ded771258b006e6e90090dcf";

/** @param {{audioPath: string, bsgenRoot: string, python: string, analyzerPath?: string}} options */
export async function analyzeOriginalAudio({ audioPath, bsgenRoot, python, analyzerPath }) {
  // Match the pure analyzer's approved input: native-rate float32 PCM, channel
  // mean, no resampling, padding, gain or generator imports.
  const script = `import json, runpy, sys
import soundfile as sf
module = runpy.run_path(sys.argv[1])
samples, rate = sf.read(sys.argv[2], dtype='float32', always_2d=True)
result = module['analyze_audio'](samples.mean(axis=1), rate)
print(json.dumps(result, allow_nan=False))`;
  const { stdout } = await run(python, ["-c", script, analyzerPath ?? join(bsgenRoot, "bsgen", "musical_analysis.py"), audioPath], { maxBuffer: 8 * 1024 * 1024 });
  const result = JSON.parse(stdout);
  assertOriginalAnalysis(result);
  return result;
}

/** @param {any} analysis */
function assertOriginalAnalysis(analysis) {
  if (analysis?.schema !== "bsgen.musical-analysis" || analysis.schemaVersion !== 1 ||
      analysis.algorithmVersion !== MUSICAL_ANALYSIS_VERSION || analysis.timing?.audioLeadInSeconds !== 0 || analysis.timing?.beatCount !== 0) {
    throw new Error("unsupported original musical analysis; expected v1, algorithm 1.0.0, unshifted seconds without guessed beats");
  }
}

// No BPM-derived beat anchor: the service has no explicit full chart beat map.
// Keep sourceSeconds unchanged and add exactly the same lead used by the manifest.
/** @param {any} original @param {{leadSeconds: number}} edits */
export function alignMusicalAnalysis(original, edits) {
  assertOriginalAnalysis(original);
  if (!Number.isFinite(edits.leadSeconds)) throw new Error("invalid musical analysis lead");
  const result = structuredClone(original);
  /** @param {any} value */
  function align(value) {
    if (!value || typeof value !== "object") return;
    if (typeof value.sourceSeconds === "number") {
      value.chartSeconds = value.sourceSeconds + edits.leadSeconds;
      value.beat = null;
    }
    for (const child of Object.values(value)) align(child);
  }
  align(result);
  result.timing.audioLeadInSeconds = edits.leadSeconds;
  return result;
}
