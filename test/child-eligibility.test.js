// Top-level assertions run in both the existing import harness and focused node --test.
import assert from "node:assert/strict";
import { CHILD_ELIGIBILITY_RULES as rules, CANADIAN_ELIGIBILITY_SOURCES, CHILD_ELIGIBILITY_VERSION, evaluateChildEligibility as evaluate } from "../src/domain/child-eligibility.js";
const run = (ageYears, country = "US", extra = {}) => evaluate({ ageYears, country, residenceConfirmed: true, ...extra });
const eu = {
  AT:14, BE:13, BG:14, HR:16, CY:14, CZ:15, DK:15, EE:13, FI:13,
  FR:15, DE:16, GR:15, HU:16, IE:16, IT:14, LV:13, LT:14, LU:16,
  MT:13, NL:16, PL:16, PT:13, RO:16, SK:16, SI:15, ES:14, SE:13,
};
assert.equal(Object.keys(rules).length, 30);
assert.deepEqual(Object.keys(rules).sort(), ["US", "CA", "GB", ...Object.keys(eu)].sort());
for (const [country, threshold] of Object.entries({ US:13, GB:13, ...eu })) {
  assert.equal(rules[country].independentConsentAge, threshold, country);
  const child = run(12, country);
  assert.equal(child.accountRoute, "managed_child_enrollment", country);
  assert.equal(child.canStartChildEnrollment, true);
  assert.equal(child.managedChildModel, true);
  assert.equal(child.under18PrivacyDefaults, true);
  assert.equal(child.consentRequirement, country === "FR" ? "parent_and_child" : "parent");
  for (let age = 13; age <= 18; age++) {
    const result = run(age, country);
    assert.equal(result.accountRoute, age < threshold ? "teen_authorization" : "existing_account_flow", `${country}/${age}`);
    assert.equal(result.managedChildModel, false);
    assert.equal(result.canStartChildEnrollment, false);
    assert.equal(result.under18PrivacyDefaults, age < 18);
    assert.equal(result.consentRequirement, age < threshold ? (country === "FR" ? "parent_and_child" : "parent") : "independent");
  }
}
for (const age of [undefined, null, "12", -1, 12.5, NaN, Infinity, 131]) {
  const result = run(age);
  assert.equal(result.reason, "invalid_age");
  assert.equal(result.canStartChildEnrollment, false);
  assert.equal(result.under18PrivacyDefaults, null);
}
assert.equal(evaluate(null).reason, "invalid_age");
for (const country of [undefined, null, "us", "USA", "EU", "", 123]) {
  assert.equal(run(12, country, { country }).canStartChildEnrollment, false);
}
for (const residenceConfirmed of [false, undefined, "true", 1]) {
  assert.equal(run(12, "US", { residenceConfirmed, locale: "en-US", ipCountry: "US" }).reason, "confirmed_residence_required");
}
for (const country of ["AU", "BR", "NO", "ZZ"]) {
  assert.equal(run(12, country).accountRoute, "guest");
  for (const age of [13, 15, 18, 60]) {
    const result = run(age, country);
    assert.equal(result.accountRoute, "existing_account_flow");
    assert.equal(result.consentRequirement, "unresolved");
    assert.equal(result.independentConsentAge, null);
    assert.equal(result.managedChildModel, false);
  }
}
for (const province of [undefined, "", "XX", "qc", "CA-QC"]) {
  for (const age of [0, 12]) {
    const result = run(age, "CA", { applicableCanadianProvince: province });
    assert.equal(result.reason, "applicable_canadian_province_required");
    assert.equal(result.accountRoute, "managed_child_enrollment");
    assert.equal(result.canStartChildEnrollment, true);
    assert.equal(result.managedChildModel, true);
    assert.equal(result.consentRequirement, "unresolved");
    assert.equal(result.independentConsentAge, null);
  }
  assert.equal(run(13, "CA", { applicableCanadianProvince: province }).accountRoute, "unresolved");
  assert.equal(run(18, "CA", { applicableCanadianProvince: province }).accountRoute, "existing_account_flow");
}
for (const province of ["AB", "BC"]) {
  for (const age of [0, 12, 13, 17]) {
    const result = run(age, "CA", { applicableCanadianProvince: province });
    assert.equal(result.accountRoute, age < 13 ? "managed_child_enrollment" : "unresolved");
    assert.equal(result.consentRequirement, "capacity_assessment");
    assert.equal(result.canStartChildEnrollment, age < 13);
    assert.equal(result.managedChildModel, age < 13);
    assert.equal(result.independentConsentAge, null);
    assert.ok(CANADIAN_ELIGIBILITY_SOURCES[result.sourceIds[1]]);
  }
  assert.equal(run(18, "CA", { applicableCanadianProvince: province }).consentRequirement, "independent");
}
for (const province of ["MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "SK", "YT"]) {
  assert.equal(run(12, "CA", { applicableCanadianProvince: province }).accountRoute, "managed_child_enrollment");
  assert.equal(run(13, "CA", { applicableCanadianProvince: province }).consentRequirement, "capacity_assessment");
  assert.equal(run(17, "CA", { applicableCanadianProvince: province }).accountRoute, "unresolved");
  assert.equal(run(18, "CA", { applicableCanadianProvince: province }).accountRoute, "existing_account_flow");
}
for (const [age, route, requirement] of [[12,"managed_child_enrollment","parent"], [13,"teen_authorization","parent"], [14,"existing_account_flow","independent"], [18,"existing_account_flow","independent"]]) {
  const result = run(age, "CA", { applicableCanadianProvince: "QC" });
  assert.equal(result.accountRoute, route);
  assert.equal(result.consentRequirement, requirement);
  assert.equal(result.independentConsentAge, 14);
  assert.deepEqual(result.sourceIds, ["CA", "CA-QC"]);
  assert.equal(result.managedChildModel, age < 13);
}
const input = Object.freeze({ ageYears:12, country:"FR", residenceConfirmed:true, dob:"2014-01-02", parentApproved:true });
const first = evaluate(input);
assert.deepEqual(evaluate(input), first);
assert.deepEqual(Object.keys(first).sort(), ["accountRoute", "canStartChildEnrollment", "consentRequirement", "independentConsentAge", "under18PrivacyDefaults", "managedChildModel", "reason", "ruleVersion", "sourceIds"].sort());
assert.ok(!JSON.stringify(first).includes("2014"));
assert.equal(first.ruleVersion, CHILD_ELIGIBILITY_VERSION);
first.sourceIds.push("tamper");
assert.deepEqual(evaluate(input).sourceIds, ["FR"]);
assert.ok(Object.isFrozen(rules));
for (const rule of Object.values(rules)) {
  assert.ok(Object.isFrozen(rule));
  assert.match(rule.sourceUrl, /^https:\/\//);
  assert.ok(rule.sourceVersion && rule.reviewedOn && rule.owner && rule.nonResidenceObligations);
  assert.equal(rule.purpose, "private_child_account_consent");
}
console.log("child-eligibility: 30 markets, age boundaries, Canadian capacity, residence, privacy and no-DOB contract passed");
