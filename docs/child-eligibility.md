# Child enrollment eligibility (source-only)

Version **2026-12-05.2**, source review **2026-12-05**, owner **AeroBeat backend2**.
This small pure module routes the approved private-child-account consent purpose.
It does not grant consent, create an account, call Kai, persist data, or change any
existing API/authentication behavior. No deployment or provider-test lifecycle is
claimed. The parent integration must enforce current verified consent separately.

## Contract

Named exports from `src/domain/child-eligibility.js`:

- `CHILD_ELIGIBILITY_VERSION`: configuration version, not a notice acceptance.
- `CHILD_ELIGIBILITY_RULES`: frozen US/CA/GB/EU27 rows, including purpose, basis,
  threshold (nullable), parent model, official source URL/version, review date,
  owner and non-residence obligations.
- `CANADIAN_ELIGIBILITY_SOURCES`: frozen QC/AB/BC source references.
- `evaluateChildEligibility({ageYears, country, residenceConfirmed,
  applicableCanadianProvince?})`: no I/O, clock, mutation, persistence or exceptions
  for missing/invalid ordinary input.

`ageYears` is an integer of completed years, 0–130. The caller can derive it from
transient birthdate input; this function accepts no DOB contract and never returns
an age or DOB. Do not log/persist the input. Computing age accurately and retaining
only necessary private transition metadata are the caller's responsibilities.
Unknown extra keys (including locale, IP country or `parentApproved`) grant nothing
and are not echoed. There is no raw-DOB store or new transition-date calculation.

`country` is an uppercase ISO alpha2 residence code, explicitly confirmed with
`residenceConfirmed === true`. Locale can suggest a UI choice, but cannot satisfy
this contract. No IP/GPS/document inference. `EU`, `UK`, lowercase or malformed
codes are not aliases. A syntactically valid unlisted code has no guessed rule.
`applicableCanadianProvince` is an uppercase Canadian province/territory code;
it denotes confirmed applicability, not conclusive law selection by a dropdown.

The result always has exactly these fields:

| Field | Meaning |
| --- | --- |
| `accountRoute` | `managed_child_enrollment`, `teen_authorization`, `existing_account_flow`, `guest`, or `unresolved` |
| `canStartChildEnrollment` | True for confirmed selected-market under13 residence, including CA with unknown province/capacity; may seek required VPC through limited-purpose pending enrollment, **not bootstrap or unrestricted guardian rights** |
| `consentRequirement` | `parent`, `parent_and_child`, `independent`, `capacity_assessment`, or `unresolved`; local legal metadata, not obtained consent. All under13 routes separately require this US operator's VPC even when local metadata is unresolved |
| `independentConsentAge` | Purpose-specific national age; null when unknown or capacity-based. US13 denotes only the COPPA child boundary |
| `under18PrivacyDefaults` | True below18, false18+, null for invalid age; independent of consent route and never an instruction to turn existing OFF choices ON |
| `managedChildModel` | True only for the under13 product enrollment route; not a grant of guardian access/monitoring rights at any age. Never applies this model to teens |
| `reason` | Stable explanation code (listed below) |
| `ruleVersion` | `2026-12-05.2` |
| `sourceIds` | Country key in the rules export plus applicable `CA-QC`, `CA-AB` or `CA-BC` source keys |

Reason codes: `invalid_age`, `confirmed_residence_required`,
`unsupported_child_market`, `applicable_canadian_province_required`,
`provincial_capacity_not_age_threshold`, `meaningful_consent_capacity_required`,
`verified_parent_consent_required`,
`teen_authorization_without_managed_child_monitoring`,
`age_threshold_met_not_consent_granted`.

For unsupported countries, under13 routes to guest. Ages13+ retain the existing
account flow with unresolved purpose consent, not a new adult/teen-country ban or
an independent-consent claim. Missing confirmed residence is unresolved at every
age, consistent with the approved everyone-at-registration residence screen.
`existing_account_flow` is not general legal clearance for other processing.

## Selected rows and official sources

Every individual country has its own row and official national statute/regulator
URL in `CHILD_ELIGIBILITY_RULES`; do not replace these with an EU membership rule.
These are consent-based directly offered online-service ages, not general account
minimum ages, contract capacity, health-data clearance, or permission for social
features. [GDPR Article8](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng) applies
only to its stated processing context. US uses COPPA rather than Article8.

| Threshold | Explicit rows |
| --- | --- |
| 13 | US (COPPA boundary), GB, BE, EE, FI, LV, MT, PT, SE |
| 14 | AT, BG, CY, IT, LT, ES |
| 15 | CZ, DK, FR, GR, SI |
| 16 | HR, DE, HU, IE, LU, NL, PL, RO, SK |
| No Canada-wide fixed age | CA; see provincial handling below |

Denmark is **15**, not stale13: [LBK289/2024 s6](https://www.retsinformation.dk/eli/lta/2024/289),
following amendment1783/2023 effective January1,2024. This evaluates new enrollment,
not historical pre2024 consents. Slovenia is **15**, not stale16:
[ZVOP-2 Art8](https://www.ip-rs.si/zakonodaja/zakon-o-varstvu-osebnih-podatkov/).
France below15 requires **joint child and parental-authority-holder consent**:
[Law78-17 Art45](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000037823135).
A Kai parent result alone must not satisfy `parent_and_child`.

The [current COPPA rule](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-312/section-312.5)
includes the2025 amendments (principal compliance date April22,2026). A foreign
residence cannot waive applicable COPPA. Every resolved under13 enrollment uses
verified parental consent; none can self-consent by choosing another country.
The [UK DPA2018 s9](https://www.legislation.gov.uk/ukpga/2018/12/section/9)
sets13 for the relevant purpose, not the under18 privacy-default boundary.
National rows do not disable establishment/targeting obligations, other applicable
laws, reasonable verification, the child's rights, or purpose/capacity requirements.
These obligations are documented, not falsely modeled as satisfied by residence.

## Canada: province and meaningful capacity

[OPC meaningful consent guidance2018](https://www.priv.gc.ca/en/privacy-topics/privacy-for-businesses/appropriate-handling-of-personal-information/collecting-personal-information-and-consent/consent/gl_omc_201805/)
generally requires parent/guardian consent below13, except exceptional circumstances.
It does **not** establish statutory blanket independent consent at13.

- **QC:** [P-39.1 ss4.1,14](https://www.legisquebec.gouv.qc.ca/en/pdf/cs/P-39.1.pdf),
  consolidated October15,2026: parent/tutor consent below14; at14+ the minor may
  consent. Do not rely on the collection-clearly-for-benefit exception for this
  game. Age13 routes to teen authorization, not the managed-child dashboard.
- **AB/BC:** [Alberta joint guidance2018](https://oipc.ab.ca/wp-content/uploads/2022/02/Meaningful-Consent-2018.pdf)
  and [BC notification/consent guidance](https://www.oipc.bc.ca/media/17215/privacyright-webinar-notes-notification-and-consent.pdf)
  use understanding/capacity rather than a fixed age. BC guardian substitution is
  not automatic when the minor can exercise the right. Local legal metadata remains
  `capacity_assessment`, including under13. Under13 may still START limited-purpose
  pending VPC; ages13–17 retain the unresolved route. This module has no capacity
  evidence input and must not pretend a parent result settles guardian/child rights.
- **Other confirmed provinces/territories:** under13 uses the OPC parental path as
  product policy, not a declaration of provincial incapacity. Ages13–17 return
  unresolved capacity assessment, not invented13 self-consent. At18+ retain the
  existing flow (this is not a Canadian contractual-majority determination).
- **Missing/unknown applicable province:** under13 may start the limited-purpose
  pending VPC route with unresolved local legal metadata; ages13–17 remain unresolved.
  Adults retain the existing flow without a guessed threshold. Cross-border/multiple-law
  applicability is not inferred from province alone.

CA is an approved under13 market. Unknown province/capacity is NOT a blanket
prohibition on seeking the required Kai/guardian authorization. No reviewed source
establishes such a prohibition. This US operator's under13 VPC requirement still
applies regardless of independent local capacity. Starting pending enrollment is
separate from deciding guardian access, monitoring, export or other child rights;
those rights belong to follow-on4r10b. No new province UI or legal-signoff gate.
Teen outputs are informational for parent integration, which is not wiring teen
behavior changes from this helper in this slice.

## Integration limits and validation

Only under13 uses the managed-child model. Teens below a national purpose threshold
need appropriate authorization/child rights, **not** automatic full parent
monitoring/export. All under18 privacy defaults remain distinct. Provider coverage,
consent evidence, French child agreement, pending-contact lawful basis, notices,
expiry, identity/auth/store/API integration and actual consent transitions are not
implemented or authorized by this module. A rule version change alone is not a
material purpose/disclosure change and does not instruct consent resets.

Focused checks: `node --test test/child-eligibility.test.js` and
`node --check src/domain/child-eligibility.js`. The test also runs via the existing
import harness in `npm run check` (top-level assertions, consistent with adjacent
account-data tests; not individually counted as harness cases). It covers every
selected country's under13 and13–18 boundaries, FR joint consent, current DK/SI
ages, Canadian provinces/capacity, invalid age, explicit residence, unsupported
markets, unchanged teen/adult-country routing, privacy separation and no DOB echo.
This is source-only nonvisual evidence; screenshots N/A. It is not installed
acceptance, a provider test, or a replacement for the parent's actual API tests.
