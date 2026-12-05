// @ts-check
// Top-level assertions run both under the repository's import-based runner and
// focused `node --test`, without importing the runner and starting other suites.
import assert from "node:assert/strict";
import { normalizeBodyMetrics } from "../src/domain/body-metrics.js";
import { ServiceError } from "../src/domain/errors.js";

const valid = { schemaVersion: 1, heightM: 1.75, reachM: 0.83, shoulderWidthM: 0.42 };
/** @param {unknown} value */
function invalid(value) {
  assert.throws(() => normalizeBodyMetrics(value), error => {
    assert.ok(error instanceof ServiceError);
    assert.equal(error.code, "invalid_request");
    assert.equal(error.httpStatus, 400);
    assert.equal(error.retryable, false);
    return true;
  });
}

// A full profile roundtrips without mutation, conversion or rounding.
const input = Object.freeze({ ...valid });
const normalized = normalizeBodyMetrics(input);
assert.deepEqual(normalized, valid);
assert.notEqual(normalized, input);
assert.deepEqual(JSON.parse(JSON.stringify(normalized)), valid);
assert.equal(normalizeBodyMetrics(null), null);

// No partial-update semantics, guessed fields, strings or implicit version.
for (const value of [undefined, false, true, 1, "metrics", [], [valid], {}]) invalid(value);
for (const key of Object.keys(valid)) {
  const missing = { ...valid };
  delete missing[key];
  invalid(missing);
}
for (const schemaVersion of [undefined, null, "1", 0, 2, -1, 1.1, NaN, Infinity, true]) {
  invalid({ ...valid, schemaVersion });
}

// Check every measurement independently, with inclusive broad sanity bounds.
for (const key of ["heightM", "reachM", "shoulderWidthM"]) {
  for (const value of [undefined, null, 0, -0, -1, 5.000001, NaN, Infinity, -Infinity, "1.75", true, {}, []]) {
    invalid({ ...valid, [key]: value });
  }
  for (const value of [Number.MIN_VALUE, 0.001, 1.23456789, 5]) {
    assert.equal(normalizeBodyMetrics({ ...valid, [key]: value })?.[key], value);
  }
}

// Only the four agreed fields are accepted; device and raw data stay local.
for (const key of ["inputMode", "mode", "device", "deviceId", "rawPoses", "trackingFrames", "calibration", "units", "height", "extra"]) {
  invalid({ ...valid, [key]: null });
}
invalid(Object.create(valid));
assert.deepEqual(input, valid);
