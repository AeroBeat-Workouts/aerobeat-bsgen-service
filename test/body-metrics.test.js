// @ts-check
// Top-level assertions work with the import-based repo runner and focused node --test.
import assert from "node:assert/strict";
import { normalizeBodyMetrics } from "../src/domain/body-metrics.js";
import { ServiceError } from "../src/domain/errors.js";

const webcam = {
  version: 1, units: "projected_world", shoulderWidthWorldUnits: 0.4,
  shoulderToWristWorldUnits: { left: 0.6, right: 0.61 },
  padding: { left: 0, right: 0.1, top: 0, bottom: 0.2 },
};
const xr = {
  version: 1, units: "metres", armSpanM: 1.8, shoulderHeightM: 1.4,
  eyeToShoulderM: 0.2, spanMeasurement: "both",
};
const valid = { schemaVersion: 1, profiles: { webcam, xr } };
function invalid(value, message) {
  assert.throws(() => normalizeBodyMetrics(value), error => {
    assert.ok(error instanceof ServiceError);
    assert.equal(error.code, "invalid_request");
    assert.equal(error.httpStatus, 400);
    assert.equal(error.retryable, false);
    if (message) assert.match(error.message, message);
    return true;
  });
}
function changed(path, value, remove = false) {
  const result = structuredClone(valid);
  const keys = path.split(".");
  const key = keys.pop();
  const target = keys.reduce((object, part) => object[part], result);
  if (remove) delete target[key]; else target[key] = value;
  return result;
}

// Both source profiles, either alone, null clearing, and exact retained numbers.
assert.equal(normalizeBodyMetrics(null), null);
for (const profiles of [{ webcam }, { xr }, { webcam, xr }]) {
  const input = { schemaVersion: 1, profiles };
  assert.deepEqual(normalizeBodyMetrics(input), input);
}
for (const side of ["left", "right"]) {
  assert.deepEqual(normalizeBodyMetrics(changed(`profiles.webcam.shoulderToWristWorldUnits.${side}`, null)), changed(`profiles.webcam.shoulderToWristWorldUnits.${side}`, null));
}
for (const spanMeasurement of ["both", "left-derived", "right-derived"]) {
  assert.deepEqual(normalizeBodyMetrics(changed("profiles.xr.spanMeasurement", spanMeasurement)), changed("profiles.xr.spanMeasurement", spanMeasurement));
}
const copy = normalizeBodyMetrics(valid);
assert.deepEqual(copy, valid);
for (const path of ["", "profiles", "profiles.webcam", "profiles.webcam.padding", "profiles.webcam.shoulderToWristWorldUnits", "profiles.xr"]) {
  const get = value => path ? path.split(".").reduce((object, key) => object[key], value) : value;
  assert.notEqual(get(copy), get(valid));
}
copy.profiles.webcam.padding.left = 123;
assert.equal(valid.profiles.webcam.padding.left, 0);

// Every object is closed and each required key must be its own key.
const objectPaths = ["", "profiles", "profiles.webcam", "profiles.webcam.shoulderToWristWorldUnits", "profiles.webcam.padding", "profiles.xr"];
for (const path of objectPaths) {
  const original = path ? path.split(".").reduce((object, key) => object[key], valid) : valid;
  const wrap = replacement => path ? changed(path, replacement) : replacement;
  for (const value of [undefined, null, [], 1, "object", true]) {
    if (path === "" && value === null) continue;
    invalid(wrap(value));
  }
  for (const key of ["extra", "inputMode", "deviceId", "rawLandmarkFrames", "worldPlacement", "cameraPlacement"]) invalid(wrap({ ...original, [key]: 1 }));
  invalid(wrap({ ...original, [Symbol("extra")]: true }));
  invalid(wrap(Object.defineProperty({ ...original }, "extra", { value: true })));
  invalid(wrap(Object.create(original)));
  for (const key of Object.keys(original)) {
    if (path === "profiles") continue; // Either source may be absent, but not both.
    invalid(changed(path ? `${path}.${key}` : key, undefined, true));
  }
}
invalid({ schemaVersion: 1, profiles: {} });
invalid({ schemaVersion: 1, heightM: 1.75, reachM: 0.8, shoulderWidthM: 0.4 });
for (const path of ["schemaVersion", "profiles.webcam.version", "profiles.xr.version"]) {
  for (const version of [null, "1", 0, 2, -1, 1.1, NaN, true]) invalid(changed(path, version));
}
for (const path of ["profiles.webcam.units", "profiles.xr.units"]) {
  for (const units of [null, "unknown", "meters", "metres", "projected_world"]) {
    if (path.endsWith("webcam.units") && units === "projected_world") continue;
    if (path.endsWith("xr.units") && units === "metres") continue;
    invalid(changed(path, units));
  }
}
for (const span of [null, "left", "right", "automatic", 1]) invalid(changed("profiles.xr.spanMeasurement", span));
invalid(changed("profiles.webcam.shoulderToWristWorldUnits", { left: null, right: null }));

// Native bounds only: no arbitrary 5m cap, defaults or unit conversion.
const positivePaths = ["profiles.webcam.shoulderWidthWorldUnits", "profiles.webcam.shoulderToWristWorldUnits.left", "profiles.webcam.shoulderToWristWorldUnits.right", "profiles.xr.armSpanM", "profiles.xr.shoulderHeightM", "profiles.xr.eyeToShoulderM"];
const paddingPaths = ["left", "right", "top", "bottom"].map(side => `profiles.webcam.padding.${side}`);
for (const path of [...positivePaths, ...paddingPaths]) {
  for (const bad of [undefined, -1, NaN, Infinity, -Infinity, "1", true, {}, []]) invalid(changed(path, bad));
  if (!path.includes("shoulderToWristWorldUnits")) invalid(changed(path, null));
  for (const good of [Number.MIN_VALUE, 1.23456789, 6, Number.MAX_VALUE]) {
    assert.deepEqual(normalizeBodyMetrics(changed(path, good)), changed(path, good));
  }
  if (paddingPaths.includes(path)) assert.deepEqual(normalizeBodyMetrics(changed(path, 0)), changed(path, 0));
  else for (const zero of [0, -0]) invalid(changed(path, zero));
}

// Match the final native XR validator: the combined head dimension must stay finite.
invalid({ schemaVersion: 1, profiles: { xr: { ...xr, shoulderHeightM: Number.MAX_VALUE, eyeToShoulderM: Number.MAX_VALUE } } }, /finite sum/);

// The compact numeric whitelist cannot itself approach 8KiB. Oversized attempts
// still hit the UTF-8 serialized-byte budget before unknown-field rejection.
const oversized = { ...valid, extra: "a".repeat(8192) };
invalid(oversized, /8192/);
const multibyte = { ...valid, extra: "é".repeat(4096) };
assert.ok(JSON.stringify(multibyte).length < 8192);
assert.ok(Buffer.byteLength(JSON.stringify(multibyte), "utf8") > 8192);
invalid(multibyte, /8192/);
const cyclic = { ...valid }; cyclic.extra = cyclic;
invalid(cyclic);
