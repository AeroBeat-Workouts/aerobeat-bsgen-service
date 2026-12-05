// Pure enrollment routing, not a consent grant. See docs/child-eligibility.md.
export const CHILD_ELIGIBILITY_VERSION = "2026-12-05.2";
const REVIEWED = "2026-12-05";
const PURPOSE = "private_child_account_consent";
const GDPR = "https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng";

// National law / national supervisory authority; no generic EU fallback.
const rows = [
  ["US", 13, "16 CFR 312.2, 312.5; amended rule 2025, compliance 2026-04-22", "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-312/section-312.5"],
  ["CA", null, "OPC meaningful consent guidelines 2018; province/capacity dependent", "https://www.priv.gc.ca/en/privacy-topics/privacy-for-businesses/appropriate-handling-of-personal-information/collecting-personal-information-and-consent/consent/gl_omc_201805/"],
  ["GB", 13, "Data Protection Act 2018 s9 / UK GDPR Art8", "https://www.legislation.gov.uk/ukpga/2018/12/section/9"],
  ["AT", 14, "DSG s4(4); DSB Teens & Kids guidance", "https://dsb.gv.at/ueber-die-datenschutzbehoerde/teens-kids"],
  ["BE", 13, "Law 30 July 2018 Art7", "https://www.autoriteprotectiondonnees.be/publications/loi-cadre.pdf"],
  ["BG", 14, "Personal Data Protection Act Art25c (2019)", "https://cpdp.bg/en/legislation/personal-data-protection-act/"],
  ["HR", 16, "GDPR implementation law; AZOP consent guidance", "https://azop.hr/privola/"],
  ["CY", 14, "Law 125(I)/2018 Art8", "https://www.gov.cy/media/sites/175/2026/01/Law-125I-of-2018-ENG-final.pdf"],
  ["CZ", 15, "Act 110/2019 s7", "https://uoou.gov.cz/en/legislation/act-no-1102019-coll"],
  ["DK", 15, "Data Protection Act s6(2)-(3); LBK289/2024; amendment1783/2023 effective2024-01-01", "https://www.retsinformation.dk/eli/lta/2024/289"],
  ["EE", 13, "Personal Data Protection Act s8; AKI consent checklist", "https://www.aki.ee/lisa-2-nousoleku-kontrollkusimustik"],
  ["FI", 13, "Data Protection Act1050/2018 s5; Ombudsman consent guidance", "https://tietosuoja.fi/en/consent-of-the-data-subject"],
  ["FR", 15, "Law78-17 Art45; joint child and parent consent", "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000037823135"],
  ["DE", 16, "GDPR Art8 retained; German supervisory authorities guidance", "https://www.bfdi.bund.de/SharedDocs/Downloads/DE/DSK/Orientierungshilfen/OH_OnlineLernplattformen.pdf"],
  ["GR", 15, "Law4624/2019 Art21; Hellenic DPA child protection guidance", "https://www.dpa.gr/el/polites/prostasia"],
  ["HU", 16, "GDPR Art8 retained; NAIH-2018-3134-2-V", "https://www.naih.hu/files/NAIH-2018-3134-2-V.pdf"],
  ["IE", 16, "Data Protection Act2018 s31", "https://www.irishstatutebook.ie/eli/2018/act/7/section/31"],
  ["IT", 14, "Privacy Code Art2-quinquies (2018); Garante minors guidance", "https://www.garanteprivacy.it/temi/minori"],
  ["LV", 13, "Personal Data Processing Law s33; DVI guidance2024-07-10", "https://www.dvi.gov.lv/lv/jaunums/dviskaidro-vecaku-piekrisana-berna-personas-datu-apstradei"],
  ["LT", 14, "Personal Data Protection Law Art6; VDAI SME guidance2019", "https://vdai.lrv.lt/uploads/vdai/documents/files/01_%20SolPriPa%20Asmens%20duomenu%20apsaugos%20gaires%20SMULKIAJAM%20IR%20VIDUTINIAM%20VERSLUI%202019-11-08.pdf"],
  ["LU", 16, "GDPR Art8 retained; CNPD consent guidance", "https://cnpd.public.lu/fr/professionnels/obligations/obligations-rgpd/liceite/consentement.html"],
  ["MT", 13, "SL586.11 reg4 (LN179/2018)", "https://idpc.org.mt/wp-content/uploads/2020/07/SL-586.11.pdf"],
  ["NL", 16, "GDPR Art8 / UAVG; AP legal basis of consent guidance", "https://www.autoriteitpersoonsgegevens.nl/en/themes/basic-gdpr/gdpr-basics/legal-basis-of-consent"],
  ["PL", 16, "GDPR Art8 retained; UODO guidance", "https://uodo.gov.pl/pl/138/2261"],
  ["PT", 13, "Law58/2019 Art16", "https://diariodarepublica.pt/dr/detalhe/lei/58-2019-123815982"],
  ["RO", 16, "GDPR Art8 retained; ANSPDCP FAQ17", "https://dataprotection.ro/?page=IntrebariFrecvente1"],
  ["SK", 16, "Act18/2018 s15; DPA translation2024-11-15", "https://dataprotection.gov.sk/files/en/legislation-guidelines/legislation-case-law/national-legislation/2024_11_15_act_18_2018_on_personal_data_protection_and_amending_and_suplementing_certain_acts_as_amended-docx.pdf"],
  ["SI", 15, "ZVOP-2 Art8 (2022); IP-RS national law", "https://www.ip-rs.si/zakonodaja/zakon-o-varstvu-osebnih-podatkov/"],
  ["ES", 14, "Organic Law3/2018 Art7; consolidated text", "https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673#a7"],
  ["SE", 13, "Act2018:218 ch2 s4; IMY children guidance", "https://www.imy.se/verksamhet/dataskydd/det-har-galler-enligt-gdpr/introduktion-till-gdpr/personuppgifter/personuppgifter-om-barn/"],
];
export const CHILD_ELIGIBILITY_RULES = Object.freeze(Object.fromEntries(rows.map(
  ([country, independentConsentAge, sourceVersion, sourceUrl]) => [country, Object.freeze({
    country, independentConsentAge, sourceVersion, sourceUrl, reviewedOn: REVIEWED,
    owner: "AeroBeat backend2", purpose: PURPOSE, ruleVersion: CHILD_ELIGIBILITY_VERSION,
    lawfulBasis: country === "US" ? "COPPA_notice_and_VPC" : "consent",
    parentConsentModel: country === "FR" ? "parent_and_child" : "parent",
    nonResidenceObligations: "Applicable COPPA, establishment/targeting duties, capacity and purpose-specific protections remain; residence does not waive them.",
    ...(country !== "US" && country !== "CA" && country !== "GB" ? { frameworkSource: GDPR } : {}),
  })],
)));

// Source IDs used by Canadian results resolve here; these are not residence inference rules.
export const CANADIAN_ELIGIBILITY_SOURCES = Object.freeze({
  "CA-QC": Object.freeze({ reviewedOn: REVIEWED, sourceVersion: "P-39.1 ss4.1,14; consolidated2026-10-15", sourceUrl: "https://www.legisquebec.gouv.qc.ca/en/pdf/cs/P-39.1.pdf" }),
  "CA-AB": Object.freeze({ reviewedOn: REVIEWED, sourceVersion: "OIPC Alberta joint meaningful consent guidance2018; capacity, no fixed age", sourceUrl: "https://oipc.ab.ca/wp-content/uploads/2022/02/Meaningful-Consent-2018.pdf" }),
  "CA-BC": Object.freeze({ reviewedOn: REVIEWED, sourceVersion: "OIPC BC notification/consent guidance; PIPA capacity, no fixed age", sourceUrl: "https://www.oipc.bc.ca/media/17215/privacyright-webinar-notes-notification-and-consent.pdf" }),
});

const provinces = new Set(["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"]);

/**
 * ageYears is transient, completed years from a neutral age screen, not a birthdate.
 * applicableCanadianProvince is a confirmed applicable jurisdiction, not inferred IP/locale.
 * Returns routing only: never authorizes collection, login, parental access or sharing.
 */
export function evaluateChildEligibility(input = {}) {
  const { ageYears, country, residenceConfirmed, applicableCanadianProvince } = input ?? {};
  const validAge = Number.isInteger(ageYears) && ageYears >= 0 && ageYears <= 130;
  const result = {
    accountRoute: "unresolved", canStartChildEnrollment: false,
    consentRequirement: "unresolved", independentConsentAge: null,
    under18PrivacyDefaults: validAge ? ageYears < 18 : null,
    managedChildModel: false, reason: "invalid_age", ruleVersion: CHILD_ELIGIBILITY_VERSION,
    sourceIds: [],
  };
  if (!validAge) return result;
  if (residenceConfirmed !== true || typeof country !== "string" || !/^[A-Z]{2}$/.test(country)) {
    return { ...result, reason: "confirmed_residence_required" };
  }
  const rule = CHILD_ELIGIBILITY_RULES[country];
  if (!rule) return { ...result, accountRoute: ageYears < 13 ? "guest" : "existing_account_flow", reason: "unsupported_child_market" };
  result.sourceIds = [country];
  result.independentConsentAge = rule.independentConsentAge;
  let threshold = rule.independentConsentAge;
  if (country === "CA") {
    // Canadian legal metadata does not prohibit starting the selected under13 VPC
    // request. This US operator still requires VPC; guardian/child rights are separate.
    const unresolvedRoute = ageYears < 13 ? "managed_child_enrollment" : ageYears >= 18 ? "existing_account_flow" : "unresolved";
    if (ageYears < 13) {
      result.canStartChildEnrollment = true;
      result.managedChildModel = true;
    }
    if (!provinces.has(applicableCanadianProvince)) {
      return { ...result, accountRoute: unresolvedRoute, reason: "applicable_canadian_province_required" };
    }
    if (applicableCanadianProvince === "QC") {
      threshold = 14;
      result.sourceIds.push("CA-QC");
    } else if (["AB", "BC"].includes(applicableCanadianProvince)) {
      return { ...result, accountRoute: unresolvedRoute, consentRequirement: ageYears >= 18 ? "independent" : "capacity_assessment", sourceIds: ["CA", `CA-${applicableCanadianProvince}`], reason: "provincial_capacity_not_age_threshold" };
    } else if (ageYears >= 13 && ageYears < 18) {
      return { ...result, accountRoute: "unresolved", consentRequirement: "capacity_assessment", reason: "meaningful_consent_capacity_required" };
    } else {
      threshold = 13; // OPC under13 position, not a statutory Canada-wide self-consent age.
    }
    result.independentConsentAge = applicableCanadianProvince === "QC" ? 14 : null;
  }
  const needsParent = ageYears < threshold;
  result.consentRequirement = needsParent ? rule.parentConsentModel : "independent";
  if (ageYears < 13) {
    return { ...result, accountRoute: "managed_child_enrollment", canStartChildEnrollment: true, managedChildModel: true, reason: "verified_parent_consent_required" };
  }
  return { ...result, accountRoute: needsParent ? "teen_authorization" : "existing_account_flow", reason: needsParent ? "teen_authorization_without_managed_child_monitoring" : "age_threshold_met_not_consent_granted" };
}
