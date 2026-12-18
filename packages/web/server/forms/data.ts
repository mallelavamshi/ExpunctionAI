/**
 * One petition's worth of data for the official forms: everything the documents, the identity
 * facts, the firm directory and the firm itself can give, typed once so every form map fills from
 * the same shape (server/forms/maps/). Values come only from trusted facts (verified, or read from
 * a scan and confirmed), the directory and the firm; anything else stays null and the map leaves
 * the field empty for the lawyer. Nothing is ever guessed.
 */
import { isDay, type ArrestSummary, type CaseJudgment, type ChargeSummary, type Confirmation, type Day, type Finding } from "@expunction/judge";
import type { Fact, Segment } from "@expunction/reader/core";
import { agencyAddress, agencyKey, titleCase, withoutOri, type Directory } from "../directory.ts";
import { FIRM } from "../ai.ts";
import type { Identity } from "../identity.ts";

export { FIRM };

/** Offense levels as the forms and the text write them. */
export const LEVEL: Record<string, string> = {
  capital: "capital felony",
  felony_1: "first-degree felony",
  felony_2: "second-degree felony",
  felony_3: "third-degree felony",
  state_jail: "state jail felony",
  class_a: "Class A misdemeanor",
  class_b: "Class B misdemeanor",
  class_c: "Class C misdemeanor",
};

/** Where a value on a form came from: a document fact, the firm directory, the firm itself, or the client on their page. */
export type Origin = "fact" | "directory" | "firm" | "client";

/** A value with its origin; `quote` is the document's own words when a fact gave it. */
export type Sourced = { value: string; origin: Origin; quote?: string };

export type DateParts = { month: string; day: string; year: string };

/** A date as the forms print it (separate month/day/year boxes), with the fact it came from. */
export type Dated = { parts: DateParts; fact: Sourced | null };

/** An address split the way the forms ask for it; null parts stay blank. */
export type Address = { street: string | null; city: string | null; state: string | null; zip: string | null };

export type CourtKind = "district" | "county" | "municipal" | "justice";

export type CourtInfo = {
  kind: CourtKind | null;
  /** The court's own number ("9" for "9th District Court"), or a justice precinct number. */
  number: string | null;
  name: Sourced | null;
  county: Sourced | null;
  /** A municipal court's city. */
  city: string | null;
};

/**
 * Which ground the printed boxes stand for:
 * expunction: limitations passed / mistake or false information / void / pretrial intervention /
 * acquitted / not filed / no-billed. The judge's rule picked the route; the dismissal reason picks
 * the box (mirroring the judge's own GROUNDS list in judge/src/expunction.ts).
 */
export type ChargeGround =
  | "limitations_passed"
  | "mistake_or_false_information"
  | "void"
  | "pretrial_intervention"
  | "acquitted"
  | "not_filed"
  | "no_billed";

export type AgencyCategory =
  | "dps"
  | "fbi"
  | "arresting_agency"
  | "jail"
  | "prosecutor"
  | "court"
  | "clerk"
  | "magistrate"
  | "county_it"
  | "county_treasurer"
  | "pretrial"
  | "program"
  | "licensing"
  | "public_employer"
  | "additional";

/** One office to serve, as the forms list them by category. */
export type AgencyLine = {
  category: AgencyCategory;
  /** The office's name to write on the form. */
  name: string;
  /** The envelope address from the directory; null when the directory doesn't know this office. */
  mail: Sourced | null;
  /** The e-mail; "N/A" (the form's own instruction) when the directory knows the office but it publishes none; null when the office is unknown. */
  email: Sourced | null;
};

export type FirmInfo = { name: string; lawyer: string; barNumber: string; phone: string; address: string; email: string };

/** One charge as the forms print it. */
export type Exhibit = { file: string; pages: number[]; docType: Segment["docType"] };

export type FilingCharge = {
  offense: Sourced | null;
  levelLabel: string | null;
  /** The statute as the documents wrote it, e.g. "Penal Code § 30.05". */
  statute: Sourced | null;
  causeNumber: Sourced | null;
  court: CourtInfo | null;
  offenseDate: Dated | null;
  /** Years, from the judge's own limitations rules: 3 for a felony, 2 for a misdemeanor. */
  limitationsYears: string | null;
  dispositionDate: Dated | null;
  ground: ChargeGround | null;
  /** The punishment assessed, as the judgment printed it. */
  sentence: Sourced | null;
  /** The disposition papers' pages copied in as exhibits, in order. */
  exhibits: Exhibit[];
  /** The first of them, which the forms' "attached" lines and exhibit letters point at. */
  exhibit: Exhibit | null;
};

export type FilingData = {
  caseId: string;
  remedy: "expunction" | "nondisclosure";
  /** The rule's citation, e.g. "Tex. Code Crim. Proc. art. 55A.054". */
  cite: string;
  /** The first day the judge says the petition could be filed, when it settled a date. */
  eligibleOn: Day | null;
  county: Sourced | null;
  /** "Brazoria" → "Brazoria County", or null when no document gave the county. */
  countyName: string | null;
  court: CourtInfo | null;
  petitioner: {
    name: Sourced | null;
    initials: string | null;
    /** Other names, as the document wrote them; null when none. */
    aliases: Sourced | null;
    sex: "Male" | "Female" | null;
    race: Sourced | null;
    dob: Dated | null;
    dl: { number: Sourced | null; state: string | null };
    sid: Sourced | null;
    ssn: Sourced | null;
    address: { fact: Sourced | null; parsed: Address | null };
    /** Where the client lives now, as they gave it on their page; the court mails its order there. */
    currentAddress: Sourced | null;
  };
  /** Every arrest, the petition's own arrest first; further arrests go on the exhibit form. */
  arrests: {
    date: Dated | null;
    agency: Sourced | null;
    city: string | null;
    county: Sourced | null;
    address: { fact: Sourced | null; parsed: Address | null };
    trn: Sourced | null;
    chargeCount: number;
    /** This arrest's charges, in the judgment's order. */
    charges: FilingCharge[];
    /** No charge from this arrest was ever filed (or the grand jury no-billed it): its exhibit is the not-filed one. */
    noneFiled: boolean;
  }[];
  /** The charges of the petition's own arrest (arrests[0].charges), in the judgment's order. */
  charges: FilingCharge[];
  agencies: AgencyLine[];
  firm: FirmInfo;
  /** The deferral details the OCA nondisclosure forms ask for. */
  /** `judge`: who signed the deferred-adjudication order (the letter to the court names them). */
  nondisclosure: { plea: Sourced | null; pleaDate: Dated | null; supervisionStart: Dated | null; discharge: Dated | null; judge: Sourced | null } | null;
};

export type FilingInput = {
  judgment: CaseJudgment;
  arrest: ArrestSummary;
  charge: ChargeSummary;
  finding: Finding;
  identity: Identity;
  /** The case's facts with their confirmation keys (keyFacts(result.facts)). */
  facts: { fact: Fact; key: string }[];
  confirmations: Record<string, Confirmation>;
  segments: Segment[];
  directory: Directory;
  /** The mailing address the client gave on their page when they said yes. */
  currentAddress?: string;
};

/** Documents with a text layer; their verified facts outrank verified facts read from scans. */
const TEXTY = new Set(["charging_instrument", "dismissal_order", "acquittal_judgment", "judgment_of_conviction", "deferred_adjudication_order", "discharge_order", "docket_sheet", "intake_sheet", "charge_declined"]);

const DATE_FIELDS = new Set(["date_of_birth", "arrest_date", "offense_date", "filing_date", "plea_date", "disposition_date"]);

/**
 * The trusted value of one field, with its quote, or null. Same trust rules as identityFrom: a fact
 * the page's text layer backs, or one the lawyer confirmed (or typed in for an illegible page); a
 * rejected fact never counts. `match` picks the fact that gave one known value (a charge's own
 * date among several).
 */
function factValue(input: FilingInput, field: string, match?: string, same?: (value: string) => boolean): Sourced | null {
  let best: { rank: number; sourced: Sourced } | null = null;
  for (const { fact, key } of input.facts) {
    if (fact.field !== field) continue;
    const answer = input.confirmations[key];
    if (answer?.reject) continue;
    const trusted = fact.verification === "verified" || !!answer;
    if (!trusted) continue;
    const value = (answer?.value ?? fact.value).trim();
    if (!value || (DATE_FIELDS.has(field) && !isDay(value))) continue;
    if (match !== undefined && value !== match) continue;
    if (same && !same(value)) continue;
    // The lawyer's correction wins; then verified facts from typed papers (their quotes are on the
    // page); then any other trusted reading, a confirmed scan among them.
    const rank = answer?.value !== undefined ? 0 : fact.verification === "verified" && TEXTY.has(fact.docType) ? 1 : 2;
    const sourced: Sourced = { value, origin: "fact", quote: fact.quote };
    if (!best || rank < best.rank) best = { rank, sourced };
  }
  return best?.sourced ?? null;
}

/** A date the forms print in boxes — only when a trusted fact gives that same day (never from an unconfirmed scan). */
function dated(input: FilingInput, field: string, joined: Day | null): Dated | null {
  if (!joined || !isDay(joined)) return null;
  const fact = factValue(input, field, joined);
  return fact ? { parts: dateParts(joined), fact } : null;
}

/** "COUNTY COURT AT LAW NO. 9" → "County Court at Law No. 9", with the small words kept small. */
function courtName(raw: string): string {
  return titleCase(raw).replace(/\b(At|Of|The|And|For|In)\b/g, (w) => w.toLowerCase());
}

/** The day a trusted fact gives, for values the judge didn't join. */
function factDay(input: FilingInput, field: string): Day | null {
  const f = factValue(input, field);
  return f && isDay(f.value) ? f.value : null;
}

/** "1990-01-24" → { month: "1", day: "24", year: "1990" }, as the forms' boxes are filled by hand. */
export function dateParts(day: Day): DateParts {
  const [y, m, d] = day.split("-");
  return { month: String(Number(m)), day: String(Number(d)), year: y! };
}

/** "Devon McAllister" → "D.M.", the initials the Ex Parte caption asks for. */
export function initialsOf(name: string | null): string | null {
  if (!name) return null;
  const parts = name.trim().split(/\s+/).filter((w) => /[a-z]/i.test(w));
  if (parts.length < 2) return null;
  return `${parts.map((p) => p[0]!.toUpperCase()).join(".")}.`;
}

/** "507 Pecan Crossing, Lake Jackson, TX 77566" → its parts; null when it doesn't parse (the parts stay blank). */
/** The street types an address without commas is split after, as USPS abbreviates them and in full. */
const STREET_TYPE =
  "ST|STREET|AVE?|AVENUE|DR|DRIVE|RD|ROAD|LN|LANE|BLVD|BOULEVARD|CT|COURT|WAY|TRL|TRAIL|PKWY|PARKWAY|HWY|HIGHWAY|FWY|FREEWAY|LOOP|CIR|CIRCLE|PL|PLACE|XING|CROSSING|TER|TERRACE|PATH|RUN|ROW|SQ|SQUARE|PT|POINT|COVE|CV|BND|BEND|PASS|WALK|ALY|ALLEY|EXPY|EXPRESSWAY|PIKE|PLZ|PLAZA";
const NO_COMMAS = new RegExp(`^(\\d.*\\b(?:${STREET_TYPE})\\.?(?:\\s+(?:APT|UNIT|STE|SUITE|LOT|BLDG|#)\\s*#?[A-Z0-9-]+)?)\\s+([A-Z][A-Z .'-]*?)\\s+(TX|TEXAS|[A-Z]{2})\\s+(\\d{5}(?:-\\d{4})?)$`, "i");

/** Capitals as the forms print a name: "1209 W 34TH ST APT 4B" → "1209 W 34th St Apt 4B". */
const capitalized = (s: string) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()).replace(/\b(\d+[a-z]?)\b/gi, (w) => (/^\d+[a-z]$/i.test(w) && !/^\d+(st|nd|rd|th)$/i.test(w) ? w.toUpperCase() : w)) : s);

export function parseAddress(s: string): Address | null {
  const state = (v: string) => (v.toUpperCase() === "TEXAS" ? "TX" : v.toUpperCase());
  const m = /^(.+),\s*([^,]+),\s*(TX|Texas|[A-Z]{2})\.?\s+(\d{5}(?:-\d{4})?)\s*$/i.exec(s.trim());
  if (m) return { street: capitalized(m[1]!.trim()), city: capitalized(m[2]!.trim()), state: state(m[3]!), zip: m[4]! };
  // An arrest report's address, often in capitals and without commas: the street ends at its type.
  const n = NO_COMMAS.exec(s.trim().replace(/\s+/g, " "));
  if (!n) return null;
  return { street: capitalized(n[1]!), city: capitalized(n[2]!), state: state(n[3]!), zip: n[4]! };
}

/** The court's kind and number, read from its name as the documents wrote it. */
export function courtInfo(charge: ChargeSummary): CourtInfo | null {
  const name = charge.court ?? "";
  const fact = charge.court ? { value: courtName(charge.court), origin: "fact" as const } : null;
  const county = charge.county ? { value: `${titleCase(charge.county.replace(/\s+county$/i, ""))} County`, origin: "fact" as const } : null;
  const district = /(\d+)\w*\s+district court/i.exec(name);
  const countyCourt = /county\s+(?:criminal\s+)?court(?:\s+at\s+law)?(?:\s+no\.?\s*(\d+))?/i.exec(name);
  const municipal = /municipal court(?:\s*(?:,|\bof\b)\s*(?:the\s*)?city\s+of\s+([^,]+))?/i.exec(name);
  const justice = /justice court.*?precinct\s+(?:no\.?\s*)?(\d+)/i.exec(name);
  if (district) return { kind: "district", number: district[1] ?? null, name: fact, county, city: null };
  if (countyCourt) return { kind: "county", number: countyCourt[1] ?? null, name: fact, county, city: null };
  if (municipal) return { kind: "municipal", number: null, name: fact, county, city: municipal[1] ? titleCase(municipal[1]) : null };
  if (justice) return { kind: "justice", number: justice[1] ?? null, name: fact, county, city: null };
  return { kind: null, number: null, name: fact, county, city: null };
}

/** Limitations years as the judge counts them (judge/src/expunction.ts): 3 for a felony, 2 for a misdemeanor. */
const FELONY = new Set(["capital", "felony_1", "felony_2", "felony_3", "state_jail"]);
const limitationsYears = (level: string | null) => (level && FELONY.has(level) ? "3" : level && /^class_[abc]$/.test(level) ? "2" : null);

/** The disposition document types whose pages become the exhibit, by how the charge ended. */
const EXHIBIT_TYPES: Record<string, Segment["docType"][]> = {
  dismissed: ["dismissal_order"],
  acquitted: ["acquittal_judgment"],
  not_filed: ["charge_declined"],
  no_billed: ["charge_declined", "dismissal_order"],
  deferred: ["deferred_adjudication_order", "discharge_order"],
  convicted: ["judgment_of_conviction"],
};

/** A deferred adjudication rests on two orders, the deferral and the discharge, and the petition attaches both; any other ending attaches the first paper found. */
const ATTACH_ALL = new Set(["deferred"]);

function exhibitsFor(charge: ChargeSummary, segments: Segment[]): Exhibit[] {
  const out: Exhibit[] = [];
  for (const type of EXHIBIT_TYPES[charge.ended] ?? []) {
    const seg = segments.find((s) => s.docType === type && charge.files.includes(s.file));
    if (seg) out.push({ file: seg.file, pages: seg.pages, docType: seg.docType });
    if (out.length && !ATTACH_ALL.has(charge.ended)) break;
  }
  return out;
}

/** The box the dismissal reason points at, mirroring the judge's GROUNDS list. */
function dismissedGround(reason: string | null): ChargeGround | null {
  if (reason === null) return null;
  if (/\bvoid\b/i.test(reason)) return "void";
  if (/mistake|false information|(no|lack of|absence of|without) probable cause/i.test(reason)) return "mistake_or_false_information";
  if (/pre-?trial (intervention|diversion)|veteran|mental health court/i.test(reason)) return "pretrial_intervention";
  return null;
}

function groundOf(charge: ChargeSummary, finding: Finding, reason: Sourced | null): ChargeGround | null {
  switch (charge.ended) {
    case "acquitted":
      return "acquitted";
    case "not_filed":
      return "not_filed";
    case "no_billed":
      return "no_billed";
    case "dismissed":
      return /55A\.054\b/.test(finding.rule.cite) ? "limitations_passed" : dismissedGround(reason?.value ?? null);
    default:
      return null;
  }
}

/** One office looked up in the directory by its usual names; an unknown office keeps its name but gets no address. */
function agency(dir: Directory, category: AgencyCategory, name: string | null, names: string[] = []): AgencyLine | null {
  if (!name) return null;
  for (const candidate of [name, ...names]) {
    const found = agencyAddress(dir, candidate);
    if (found) {
      return {
        category,
        name,
        mail: { value: found.mail, origin: "directory" },
        // Many agencies publish no e-mail; the form itself says to write "N/A" then.
        email: found.email ? { value: found.email, origin: "directory" } : { value: "N/A", origin: "directory" },
      };
    }
  }
  return { category, name, mail: null, email: null };
}

/** The city of arrest when a city's own police department made it ("Lake Jackson Police Department" → "Lake Jackson"). */
const cityOfArrest = (a: Sourced | null): string | null => {
  const m = a ? /^(.+?)\s+police\s+(department|dept\.?)$/i.exec(withoutOri(a.value)) : null;
  if (!m || /universit|college|\bisd\b|school|airport|transit|metro|county|state/i.test(m[1]!)) return null;
  return titleCase(m[1]!);
};

const firmInfo = (dir: Directory): FirmInfo => ({
  name: FIRM.name,
  lawyer: FIRM.lawyer,
  barNumber: dir.barNumber.trim(),
  phone: FIRM.phone,
  address: FIRM.address,
  email: FIRM.email,
});

/** The office a mailing line is addressed to, when it starts with one ("Brazoria County Information Systems, 237 E. Locust St., …"). */
function officeOf(mail: string): string | null {
  const first = mail.split(",")[0]!.trim();
  return /\bcounty\b/i.test(first) && !/^\d|^(p\.?\s*o\.?|c\/o|attn)\b/i.test(first) ? first : null;
}

/** An address on one line as a letter would carry it ("507 Pecan Crossing, Lake Jackson, TX 77566"), when its parts can be told apart; its quote stays the page's. */
function tidyAddress(address: Sourced | null): Sourced | null {
  const a = address ? parseAddress(address.value) : null;
  return address && a ? { ...address, value: `${a.street}, ${a.city}, ${a.state} ${a.zip}` } : address;
}

/** The race codes arrest and jail papers print (DPS's W, B, A, I, and H on many jail records), written out as the forms want them. */
const RACE: Record<string, string> = { W: "White", B: "Black", A: "Asian", I: "American Indian", H: "Hispanic" };
function raceOf(race: Sourced | null): Sourced | null {
  const word = race && RACE[race.value.trim().toUpperCase()];
  return race && word ? { ...race, value: word } : race;
}

/** A license is a Texas one when a trusted paper giving that same number says so ("Driver's license (Texas)", "TX DL"). */
function texasLicense(input: FilingInput, number: string): boolean {
  const digits = (v: string) => v.replace(/\D/g, "");
  return input.facts.some(
    ({ fact, key }) =>
      fact.field === "dl_number" &&
      (fact.verification === "verified" || !!input.confirmations[key]) &&
      !input.confirmations[key]?.reject &&
      digits(input.confirmations[key]?.value ?? fact.value) === digits(number) &&
      /\btexas\b|\btx\s*(dl|d\.l\.|driver)/i.test(fact.quote),
  );
}

/** Builds one FilingData for a petition: every value the sources above can give, nothing else. */
export function filingData(input: FilingInput): FilingData {
  const { judgment, arrest, charge, finding, identity, segments, directory } = input;
  const county = charge.county ? { value: titleCase(charge.county.replace(/\s+county$/i, "")), origin: "fact" as const } : null;
  const countyName = county ? `${county.value} County` : null;
  const dismissalReason = factValue(input, "dismissal_reason");
  const dl = factValue(input, "dl_number");
  const addressFact = tidyAddress(factValue(input, "address_at_arrest"));

  // Other arrests join the petition (on the extra-arrest exhibit) only when every charge on them
  // is eligible for expunction today too; anything else is not this petition's to ask for.
  const others = judgment.arrests.filter((a) => a !== arrest && a.charges.length > 0 && a.charges.every((c) => c.findings.some((f) => f.remedy === "expunction" && f.status === "eligible")));
  const arrests = (finding.remedy === "expunction" ? [arrest, ...others] : [arrest]).map((a) => {
    // Only a trusted fact gives the agency (its quote shows where); the name is written in title case.
    const fact = a.agency ? factValue(input, "arresting_agency", undefined, (v) => agencyKey(v) === agencyKey(a.agency!)) : null;
    const agency = a.agency && fact ? { value: titleCase(withoutOri(a.agency)), origin: "fact" as const, ...(fact.quote ? { quote: fact.quote } : {}) } : null;
    return {
      date: dated(input, "arrest_date", a.arrestDate),
      agency,
      city: cityOfArrest(agency),
      county,
      address: { fact: addressFact, parsed: addressFact ? parseAddress(addressFact.value) : null },
      trn: factValue(input, "trn"),
      chargeCount: a.charges.length,
      charges: a.charges.map(chargeOf),
      noneFiled: a.charges.every((c) => c.ended === "not_filed" || c.ended === "no_billed"),
    };
  });

  function chargeOf(c: ChargeSummary): FilingCharge {
    return {
      offense: c.offense ? { value: c.offense, origin: "fact" as const } : null,
      levelLabel: c.level ? (LEVEL[c.level] ?? c.level) : null,
      statute: c.statute ? { value: c.statute, origin: "fact" as const, quote: quoteFor(input, "statute", c.statute) } : null,
      causeNumber: c.causeNumber ? { value: c.causeNumber, origin: "fact" as const, quote: quoteFor(input, "cause_number", c.causeNumber) } : null,
      court: courtInfo(c),
      offenseDate: dated(input, "offense_date", c.offenseDate),
      limitationsYears: limitationsYears(c.level),
      dispositionDate: dated(input, "disposition_date", c.endedOn),
      sentence: factValue(input, "sentence"),
      ground: c.id === charge.id ? groundOf(charge, finding, dismissalReason) : groundOf(c, c.findings[0] ?? finding, dismissalReason),
      exhibits: exhibitsFor(c, segments),
      exhibit: exhibitsFor(c, segments)[0] ?? null,
    };
  }

  const court = courtInfo(charge);
  const arrestAgencyName = arrests[0]!.agency?.value ?? null;
  // The county's own offices are named from the county; with no county in the file, the lawyer names them.
  const inCounty = (office: string, also: string[] = []) => (countyName ? { name: `${countyName} ${office}`, also: also.map((a) => `${countyName} ${a}`) } : { name: null, also: [] });
  const clerk = court?.kind === "district" ? inCounty("District Clerk", ["District Clerk's Office"]) : inCounty("Clerk", ["Clerk's Office"]);
  const jail = inCounty("Sheriff's Office", ["Jail"]);
  const prosecutor = inCounty("District Attorney's Office", ["Criminal District Attorney's Office", "Attorney's Office"]);
  // A court is looked up by its own name, then as one of the county's criminal courts of its kind.
  const courtsOfKind = court?.kind === "district" ? inCounty("District Courts").name : court?.kind === "county" ? inCounty("County Courts at Law").name : null;
  const it = inCounty("Information Technology Services Department", ["Information Technology Services", "IT Services", "Information Technology Department"]);
  const agencies: AgencyLine[] = [
    agency(directory, "dps", "Texas Department of Public Safety, Crime Records Service"),
    agency(directory, "fbi", "Federal Bureau of Investigation, Criminal Justice Information Services Division"),
    agency(directory, "arresting_agency", arrestAgencyName),
    agency(directory, "jail", jail.name, jail.also),
    agency(directory, "prosecutor", prosecutor.name, prosecutor.also),
    agency(directory, "court", court?.name?.value ?? null, courtsOfKind ? [courtsOfKind] : []),
    agency(directory, "clerk", clerk.name, clerk.also),
    agency(directory, "county_it", it.name, it.also),
    agency(directory, "county_treasurer", inCounty("Treasurer").name),
    agency(directory, "pretrial", inCounty("Pretrial Services").name),
  ]
    .filter((a): a is AgencyLine => a !== null)
    // Counties name their IT office differently ("Harris County Universal Services"); the directory's
    // mailing line carries the real name, so the form names the office the same way.
    .map((a) => (a.category === "county_it" && a.mail ? { ...a, name: officeOf(a.mail.value) ?? a.name } : a));

  const dispositionDate = dated(input, "disposition_date", charge.endedOn);

  return {
    caseId: judgment.caseId,
    remedy: finding.remedy,
    cite: finding.rule.cite,
    eligibleOn: finding.eligibleOn,
    county,
    countyName,
    court,
    petitioner: {
      name: judgment.person.name ? { value: titleCase(judgment.person.name), origin: "fact", quote: quoteFor(input, "person_name", titleCase(judgment.person.name)) } : null,
      initials: initialsOf(judgment.person.name ? titleCase(judgment.person.name) : null),
      aliases: factValue(input, "aliases"),
      sex: identity.sex === "Male" || identity.sex === "Female" ? identity.sex : null,
      race: raceOf(factValue(input, "race")),
      dob: dated(input, "date_of_birth", judgment.person.dateOfBirth),
      dl: { number: dl, state: dl && texasLicense(input, dl.value) ? "TX" : null },
      sid: factValue(input, "sid"),
      ssn: factValue(input, "ssn"),
      address: { fact: addressFact, parsed: addressFact ? parseAddress(addressFact.value) : null },
      currentAddress: input.currentAddress?.trim() ? { value: input.currentAddress.trim(), origin: "client" } : null,
    },
    arrests,
    charges: arrests[0]!.charges,
    agencies,
    firm: firmInfo(directory),
    nondisclosure:
      finding.remedy === "nondisclosure"
        ? { plea: factValue(input, "plea"), pleaDate: dated(input, "plea_date", factDay(input, "plea_date")), supervisionStart: dated(input, "plea_date", factDay(input, "plea_date")), discharge: dispositionDate, judge: judgeOf(input) }
        : null,
  };
}

/** The judge who placed the person on deferred adjudication: from that order, else from the discharge that ended it. */
function judgeOf(input: FilingInput): Sourced | null {
  for (const docType of ["deferred_adjudication_order", "discharge_order"]) {
    const found = factValue({ ...input, facts: input.facts.filter((f) => f.fact.docType === docType) }, "judge");
    if (found) return found;
  }
  return null;
}

/** The quote for a joined value, so hover text can show the document's own words. */
function quoteFor(input: FilingInput, field: string, value: string): string | undefined {
  const f = factValue(input, field);
  return f && f.value === value ? f.quote : undefined;
}
