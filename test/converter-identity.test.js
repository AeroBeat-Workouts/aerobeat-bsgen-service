// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { converterSourceHash, converterIdentity } from "../src/pipeline/convert.js";

suite("converter identity");

test("any converter source change changes the identity; a version bump alone is not needed", async () => {
  const root = await mkdtemp(join(tmpdir(), "conv-"));
  await mkdir(join(root, "src"));
  await writeFile(join(root, "package.json"), JSON.stringify({ version: "0.1.0" }));
  await writeFile(join(root, "src", "converter.js"), "export const a = 1;");
  const one = await converterSourceHash(root);
  assert.match(one, /^web-content-authoring@0\.1\.0\+src\.[0-9a-f]{12}$/);
  await writeFile(join(root, "src", "converter.js"), "export const a = 2;");
  assert.notEqual(await converterSourceHash(root), one);
});

test("the installed converter has a stable identity", async () => {
  const a = await converterIdentity(); const b = await converterIdentity();
  assert.equal(a.converterVersion, b.converterVersion);
});
