// @ts-check
// A real, small bsgen package for tests: two difficulties (Easy, Normal) from a real
// bsgen 1.5.3 run, with a placeholder song (conversion never reads the audio).
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

// Deliberately empty analysis for older tests that exercise other behavior.
// Musical-analysis content/alignment assertions live in musical-pipeline.test.js.
export function fakeOriginalAnalysis() {
  return {
    schema: "bsgen.musical-analysis", schemaVersion: 1, algorithmVersion: "1.0.0",
    timing: { audioLeadInSeconds: 0, beatCount: 0 },
    sections: [], drops: [], energy: { bins: [] },
  };
}

const FIXTURE = new URL("../fixtures/bsgen-two-diff.zip", import.meta.url).pathname;

/** @param {string} dir @param {string} name */
export async function writeFakePackage(dir, name) {
  await mkdir(dir, { recursive: true });
  const zip = join(dir, `${name}.zip`);
  await copyFile(FIXTURE, zip);
  return zip;
}
