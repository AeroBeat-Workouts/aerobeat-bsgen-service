// @ts-check
// The weights fingerprint must come from the model files, and must change when they do.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashModelFiles } from "../src/local/compute-runner.js";

suite("weights fingerprint");

test("hashes files in an HF snapshot, and changes when a weight file changes", async () => {
  const hub = await mkdtemp(join(tmpdir(), "hf-"));
  const repo = join(hub, "models--cata121--bsgen-1.0");
  await mkdir(join(repo, "refs"), { recursive: true });
  await mkdir(join(repo, "snapshots", "abc"), { recursive: true });
  await writeFile(join(repo, "refs", "v1.5"), "abc\n");
  await writeFile(join(repo, "snapshots", "abc", "map.safetensors"), "weights-1");
  await writeFile(join(repo, "snapshots", "abc", "map.json"), "{}");
  await writeFile(join(repo, "snapshots", "abc", "README.md"), "ignored");
  const a = await hashModelFiles({ weightsDir: null, hfHome: hub, revision: "v1.5" });
  await writeFile(join(repo, "snapshots", "abc", "README.md"), "changed docs");
  assert.equal(await hashModelFiles({ weightsDir: null, hfHome: hub, revision: "v1.5" }), a, "non-model files do not count");
  await writeFile(join(repo, "snapshots", "abc", "map.safetensors"), "weights-2");
  assert.notEqual(await hashModelFiles({ weightsDir: null, hfHome: hub, revision: "v1.5" }), a, "a weights swap changes the fingerprint");
});

test("a missing snapshot is an error, never a placeholder", async () => {
  const empty = await mkdtemp(join(tmpdir(), "hf-"));
  await assert.rejects(() => hashModelFiles({ weightsDir: null, hfHome: empty, revision: "v1.5" }));
});
