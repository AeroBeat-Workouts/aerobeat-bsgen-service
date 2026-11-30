// @ts-check
// Two contract guards:
// 1. Every local implementation satisfies its seam interface.
// 2. This service's error codes match the published contract in aerobeat-e2e-testing.
//    That repo owns the client-facing list; drift here means clients see codes the
//    taxonomy does not describe.
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalComputeRunner } from "../src/local/compute-runner.js";
import { SEAM_METHODS, assertSeamBundle } from "../src/seams/contracts.js";
import { CODES } from "../src/domain/errors.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = await mkdtemp(join(tmpdir(), "seam-check-"));
assertSeamBundle({
  BlobStore: createLocalBlobStore({ root }),
  CatalogStore: createLocalCatalogStore({ root }),
  QueueStore: createLocalQueueStore({ root }),
  ComputeRunner: createLocalComputeRunner({ bsgenRoot: root, python: "python3", device: "cpu" }),
});
console.log("seams ok:", Object.keys(SEAM_METHODS).join(", "));

// 3. No vendor code inside the service: vendors live in aerobeat-vendor-* repos and are
//    composed by the deployment (e.g. aerobeat-vendor-aws/src/lambda.js).
{
  const { readdir, readFile } = await import("node:fs/promises");
  const srcRoot = new URL("../src/", import.meta.url).pathname;
  const banned = /from\s+["'](@aws-sdk\/|stripe|@aerobeat\/vendor-|[^"']*aerobeat-vendor-)/;
  const bad = [];
  for (const f of await readdir(srcRoot, { recursive: true })) {
    if (!String(f).endsWith(".js")) continue;
    if (banned.test(await readFile(srcRoot + f, "utf8"))) bad.push(f);
  }
  if (bad.length) { console.error(`vendor imports inside the service: ${bad.join(", ")}`); process.exit(1); }
  console.log("no vendor imports in src/");
}

// Cross-repo taxonomy check. Locate the sibling e2e repo; skip loudly if absent
// rather than failing, since it is a separate checkout.
const e2eErrors = new URL("../../aerobeat-e2e-testing/src/error-codes.js", import.meta.url);
try {
  const { ERROR_CODES } = await import(e2eErrors.href);
  const theirs = Object.keys(ERROR_CODES).sort();
  const ours = Object.keys(CODES).sort();
  const missingHere = theirs.filter((c) => !ours.includes(c));
  const extraHere = ours.filter((c) => !theirs.includes(c));
  if (missingHere.length || extraHere.length) {
    console.error("error taxonomy drift:");
    if (missingHere.length) console.error(`  missing from this service: ${missingHere.join(", ")}`);
    if (extraHere.length) console.error(`  not in the published contract: ${extraHere.join(", ")}`);
    process.exit(1);
  }
  console.log(`taxonomy matches published contract (${ours.length} codes)`);
} catch (error) {
  console.log(`skipped cross-repo taxonomy check (e2e repo not adjacent): ${/** @type {Error} */ (error).message.slice(0, 80)}`);
}
