import { describe, expect, it } from "vitest";
import type { ArrestSummary, CaseJudgment, ChargeSummary, Finding } from "@expunction/judge";
import type { Fact } from "@expunction/reader/core";
import { agencyKey, type Directory } from "../server/directory.ts";
import type { FilingInput } from "../server/forms/data.ts";
import { FORM } from "../server/forms/maps.ts";
import type { Identity } from "../server/identity.ts";
import { maskId } from "../server/identity.ts";
import { cityOfArrest, titleCase, ATTEST_BLANK, ATTESTATION, blanksBlockingReady, CLERK_BLANKS, petitionPacket, withAttestation, withCauseNumber, type PetitionState } from "../server/petition.ts";

const NO_IDENTITY: Identity = { sex: null, race: null, dlNumber: null, ssn: null, address: null, sid: null, aliases: null };
const NO_DIRECTORY: Directory = { barNumber: "", agencies: {} };
const FRESH: PetitionState = { fields: {}, attested: false };

function finding(over: Partial<Finding>): Finding {
  return {
    remedy: "expunction",
    status: "eligible",
    outcome: null,
    eligibleOn: "2023-08-12",
    rule: { id: "r", cite: "Tex. Code Crim. Proc. art. 55A.054", title: "t" },
    why: ['Dismissed ("The evidence is insufficient to prove the case beyond a reasonable do…").'],
    confirm: [],
    review: [],
    missing: [],
    unconfirmed: [],
    facts: [],
    ...over,
  };
}

/** A verified fact, as the reader would give it, so the forms may use its value. */
const fact = (field: string, value: string, docType: Fact["docType"] = "charging_instrument", quote = `${field}: ${value}`): { fact: Fact; key: string } => ({
  fact: { field, value, group: 1, file: "f.pdf", page: 1, docType, quote, verification: "verified", model: "m" },
  key: `f.pdf#p1/${docType}/1/${field}`,
});

function setup(
  charge: Partial<ChargeSummary>,
  f: Finding,
  person: CaseJudgment["person"] = { name: null, dateOfBirth: null },
  arrestOver: Partial<ArrestSummary> = {},
  identity: Identity = NO_IDENTITY,
  directory: Directory = NO_DIRECTORY,
  facts: { fact: Fact; key: string }[] = [],
): FilingInput {
  const c: ChargeSummary = { id: "C1", offenseDate: null, causeNumber: null, court: null, county: null, offense: null, statute: null, level: null, ended: "dismissed", endedOn: null, files: [], findings: [f], ...charge };
  const arrest: ArrestSummary = { id: "A1", arrestDate: null, agency: null, charges: [c], ...arrestOver };
  const judgment: CaseJudgment = { caseId: "t", asOf: "2026-12-15", person, arrests: [arrest], best: null, nextCheckAt: null, ignored: 0 };
  return { judgment, arrest, charge: c, finding: f, identity, facts, confirmations: {}, segments: [], directory };
}

const textOf = (input: FilingInput, state: PetitionState = FRESH) => petitionPacket(input, state).text;
const field = (input: FilingInput, key: string, state: PetitionState = FRESH) => petitionPacket(input, state).fields.find((x) => x.key === key);

describe("the plain-text rendering of the filled forms", () => {
  it("every bracket in an expunction packet with nothing known is a blank the server catches", () => {
    const text = textOf(setup({}, finding({})));
    expect(text.split("[").length - 1).toBe((text.match(/\[[^\]\n]{2,120}\]/g) ?? []).length + (text.match(/\[x\]/g) ?? []).length);
    expect(blanksBlockingReady(text).length).toBeGreaterThan(10);
  });

  it("every bracket in a nondisclosure packet with nothing known is a blank the server catches", () => {
    const f = finding({ remedy: "nondisclosure", rule: { id: "r", cite: "Tex. Gov't Code § 411.0735", title: "t" } });
    const text = textOf(setup({ ended: "convicted" }, f));
    expect(text.split("[").length - 1).toBe((text.match(/\[[^\]\n]{2,120}\]/g) ?? []).length + (text.match(/\[x\]/g) ?? []).length);
  });

  it("uses the dismissed-or-quashed petition and order for a dismissal, and the firm's own acquittal forms for an acquittal", () => {
    expect(petitionPacket(setup({ county: "HARRIS" }, finding({})), FRESH).forms).toEqual([FORM.petitionDismissed, FORM.notice, FORM.orderDismissed]);
    const acquitted = finding({ rule: { id: "r", cite: "Tex. Code Crim. Proc. art. 55A.002", title: "t" } });
    expect(petitionPacket(setup({ ended: "acquitted", endedOn: "2022-05-19" }, acquitted), FRESH).forms).toEqual([FORM.petitionAcquitted, FORM.notice, FORM.orderAcquitted]);
  });

  it("ticks the limitations ground for a 55A.054 dismissal, and says so in the text", () => {
    const text = textOf(setup({ endedOn: "2021-08-12", county: "HARRIS" }, finding({}), { name: "MALIK OKAFOR", dateOfBirth: "1994-06-09" }));
    expect(text).toContain("[x] 1st offense: e(1) the statute of limitation for this offense has passed before the filing of this petition");
    expect(text).not.toContain("County County");
  });

  it("writes an acquittal's ground and date on the firm's acquittal petition", () => {
    const f = finding({ eligibleOn: "2022-05-19", rule: { id: "r", cite: "Tex. Code Crim. Proc. art. 55A.002", title: "t" } });
    const input = setup({ ended: "acquitted", endedOn: "2022-05-19" }, f, undefined, undefined, undefined, undefined, [fact("disposition_date", "2022-05-19", "acquittal_judgment")]);
    const text = textOf(input);
    expect(text).toContain("[x] I was tried for the offense charged and acquitted (Tex. Code Crim. Proc. art. 55A.002)");
    expect(text).toContain("I was tried and acquitted on: month: 5");
  });

  it("names the 411.072 paper a letter and asks for the attestation", () => {
    const f = finding({ remedy: "nondisclosure", rule: { id: "r", cite: "Tex. Gov't Code § 411.072", title: "t" }, eligibleOn: "2021-04-14" });
    const packet = petitionPacket(setup({ ended: "deferred", endedOn: "2021-04-14" }, f), FRESH);
    expect(packet.forms).toEqual([FORM.letter411072, FORM.order411072]);
    expect(packet.text).toContain("Letter asking for an order of nondisclosure under 411.072");
    expect(packet.text).toContain(ATTEST_BLANK);
  });

  it("gives a deferred adjudication's discharge date on the letter", () => {
    const f = finding({ remedy: "nondisclosure", rule: { id: "r", cite: "Tex. Gov't Code § 411.072", title: "t" }, eligibleOn: "2021-06-17" });
    const input = setup({ ended: "deferred", endedOn: "2021-06-17" }, f, undefined, undefined, undefined, undefined, [fact("disposition_date", "2021-06-17", "discharge_order")]);
    expect(textOf(input)).toContain("(14) I received a discharge and dismissal on: 6/17/2021");
  });
});

const FULL_IDENTITY: Identity = {
  sex: "Female",
  race: "Black",
  dlNumber: "TX 99418823",
  ssn: "000-41-2290",
  address: "123 Main St, Houston, TX 77002",
  sid: null,
  aliases: null,
};

const AGENCIES = [
  "Texas Department of Public Safety, Crime Records Service",
  "Houston Police Department",
  "Harris County Sheriff's Office",
  "Harris County District Attorney's Office",
  "Harris County Clerk",
  "Federal Bureau of Investigation, Criminal Justice Information Services Division",
];

const DIRECTORY: Directory = {
  barNumber: "24012345",
  agencies: Object.fromEntries(
    AGENCIES.map((name, i) => [agencyKey(name), { mail: `${name}, ${i + 1} Agency Way`, email: `agency${i + 1}@example.gov`, source: "https://example.gov/directory" }]),
  ),
};

/** The identity facts identityFrom would read, with every other fact the forms take. */
const FACTS = [
  fact("race", "Black", "intake_sheet"),
  fact("dl_number", "99418823", "intake_sheet", "Driver's license (Texas): 99418823"),
  fact("ssn", "000-41-2290", "intake_sheet"),
  fact("address_at_arrest", "123 Main St, Houston, TX 77002", "intake_sheet"),
  fact("date_of_birth", "1994-06-09", "booking_sheet"),
  fact("arrest_date", "2021-03-04", "booking_sheet"),
  fact("arresting_agency", "HOUSTON POLICE DEPT", "booking_sheet"),
  fact("offense_date", "2021-03-04"),
  fact("disposition_date", "2021-08-12", "dismissal_order"),
];

function fullInput(over: { identity?: Identity; facts?: typeof FACTS; agency?: string } = {}): FilingInput {
  return setup(
    {
      county: "Harris",
      offense: "Theft of Property >= $100 < $750",
      level: "class_b",
      ended: "dismissed",
      endedOn: "2021-08-12",
      offenseDate: "2021-03-04",
      causeNumber: "2389117",
      court: "County Criminal Court at Law No. 9",
    },
    finding({}),
    { name: "Malik Okafor", dateOfBirth: "1994-06-09" },
    { arrestDate: "2021-03-04", agency: over.agency ?? "HOUSTON POLICE DEPT" },
    over.identity ?? FULL_IDENTITY,
    DIRECTORY,
    over.facts ?? FACTS,
  );
}

describe("filled petition fields", () => {
  it("puts the identity facts on the petition, the full SSN included (the filing needs it; screens mask it)", () => {
    const text = textOf(fullInput());
    expect(text).toContain("Social security number: 000-41-2290");
    expect(text).toContain("Driver's license number: 99418823");
    expect(text).toContain("Driver's license state: TX");
    expect(text).toContain("My race is: Black");
    expect(text).toContain("[x] Gender: Female");
  });

  it("takes the offense date from the charge's own trusted fact", () => {
    expect(textOf(fullInput())).toContain("1st offense: date alleged, month: 3");
  });

  it("lists an agency that publishes no e-mail with N/A, as the form instructs", () => {
    const key = agencyKey("Houston Police Department");
    const directory = { ...DIRECTORY, agencies: { ...DIRECTORY.agencies, [key]: { mail: "Houston Police Department, 1200 Travis Street, Houston, TX 77002", email: "", source: "https://example.gov" } } };
    const text = textOf({ ...fullInput(), directory });
    expect(text).toContain("Arresting agency: physical address: 1200 Travis Street, Houston, TX 77002");
    expect(text).toContain("Arresting agency: e-mail: N/A");
  });

  it("writes a directory address once, without repeating the office's name", () => {
    const key = agencyKey("Harris County District Attorney's Office");
    const mail = "Harris County District Attorney's Office, Attn: Expunctions, 1201 Franklin, Houston, TX 77002";
    const directory = { ...DIRECTORY, agencies: { ...DIRECTORY.agencies, [key]: { mail, email: "", source: "https://example.gov" } } };
    const text = textOf({ ...fullInput(), directory });
    expect(text).toContain("Prosecutor's office: mailing address: Attn: Expunctions, 1201 Franklin, Houston, TX 77002");
  });

  it("keeps the clerk's numbers as clerk blanks, which never block ready", () => {
    const text = textOf(fullInput());
    expect(text).toContain(`Cause Number (the clerk's): ${CLERK_BLANKS[0]}`);
    expect(text).toContain(`Court Number (the clerk's): ${CLERK_BLANKS[1]}`);
    expect(blanksBlockingReady(text)).not.toContain(CLERK_BLANKS[0]);
  });

  it("names the city of arrest when a city police department made the arrest", () => {
    expect(textOf(fullInput())).toContain("City of arrest: Houston");
  });

  it("leaves the city of arrest for the lawyer when a sheriff's office made the arrest", () => {
    const facts = FACTS.map((f) => (f.fact.field === "arresting_agency" ? fact("arresting_agency", "HARRIS COUNTY SHERIFF'S OFFICE", "booking_sheet") : f));
    const text = textOf(fullInput({ agency: "HARRIS COUNTY SHERIFF'S OFFICE", facts }));
    expect(blanksBlockingReady(text)).toContain("[City of arrest]");
  });

  it("leaves the SSN for the lawyer when no trusted fact gives it, and never ticks the no-SSN box", () => {
    const text = textOf(fullInput({ facts: FACTS.filter((f) => f.fact.field !== "ssn") }));
    expect(blanksBlockingReady(text)).toContain("[Social security number]");
    expect(text).not.toContain("[x] I do not have a social security number");
  });

  it("puts the lawyer's change over the case's value", () => {
    const key = `${FORM.petitionDismissed}/Text12`;
    expect(field(fullInput(), key, { fields: { [key]: "Black (DPS: B)" }, attested: false })).toMatchObject({ value: "Black (DPS: B)", source: "lawyer" });
  });

  it("masks all but the last four digits on screens", () => {
    expect(maskId("000-41-2290")).toBe("•••-••-2290");
    expect(maskId("99418823")).toBe("••••8823");
  });

  it("puts the cause number on every form's cause-number field at filing", () => {
    const packet = petitionPacket(fullInput(), { fields: {}, attested: false, causeNumber: "2026-12345" });
    const causeFields = packet.fields.filter((f) => f.clerk === "cause");
    expect(causeFields.length).toBe(3);
    for (const f of causeFields) expect(f.value).toBe("2026-12345");
    expect(packet.text).not.toContain(CLERK_BLANKS[0]);
    expect(packet.text).toContain("Cause Number (the clerk's): 2026-12345");
  });

  it("replaces the attestation blank with the attestation once the lawyer attests", () => {
    const f = finding({ remedy: "nondisclosure", rule: { id: "r", cite: "Tex. Gov't Code § 411.0735", title: "t" } });
    const input = setup(
      { ended: "convicted", endedOn: "2021-04-14", county: "Harris", offense: "Assault", level: "class_a", causeNumber: "C-1", court: "County Court at Law No. 2" },
      f,
      { name: "Malik Okafor", dateOfBirth: "1994-06-09" },
      { arrestDate: "2021-01-01", agency: "HOUSTON POLICE DEPT" },
      FULL_IDENTITY,
      DIRECTORY,
    );
    const text = textOf(input);
    expect(text).toContain(ATTEST_BLANK);
    expect(blanksBlockingReady(text)).toContain(ATTEST_BLANK);
    const attested = textOf(input, { fields: {}, attested: true });
    expect(attested).not.toContain(ATTEST_BLANK);
    expect(attested).toContain(ATTESTATION);
  });

  it("still updates a petition drafted before the forms, whose text was written once", () => {
    expect(withCauseNumber("CAUSE NO. [assigned by the district clerk]", "2026-12345")).toBe("CAUSE NO. 2026-12345");
    expect(withAttestation(`x ${ATTEST_BLANK}`)).toBe(`x ${ATTESTATION}`);
  });
});

describe("titleCase", () => {
  it("capitalizes Mc and O' surnames, hyphenated names, and leaves a possessive alone", () => {
    expect(titleCase("DEVON MCALLISTER")).toBe("Devon McAllister");
    expect(titleCase("SEAN O'BRIEN")).toBe("Sean O'Brien");
    expect(titleCase("ANNA SMITH-JONES")).toBe("Anna Smith-Jones");
    expect(titleCase("HARRIS COUNTY SHERIFF'S OFFICE")).toBe("Harris County Sheriff's Office");
    expect(titleCase("400TH DISTRICT COURT")).toBe("400th District Court");
    expect(titleCase("9th district court")).toBe("9th District Court");
  });
});

describe("agencyKey", () => {
  it("normalizes departments, police departments and sheriff's offices", () => {
    expect(agencyKey("HOUSTON POLICE DEPT")).toBe("houston police department");
    expect(agencyKey("Houston Police Dept.")).toBe("houston police department");
    expect(agencyKey("Sugar Land PD")).toBe("sugar land police department");
    expect(agencyKey("Harris County Sheriff's Office")).toBe("harris county sheriff's office");
    expect(agencyKey("HARRIS COUNTY SHERIFFS")).toBe("harris county sheriff's office");
    expect(agencyKey("Harris County SO")).toBe("harris county sheriff's office");
    expect(agencyKey("The Texas Department of Public Safety, Crime Records Service")).toBe("texas department of public safety crime records service");
  });
  it("drops an agency's ORI code, as DPS printouts write it", () => {
    expect(agencyKey("SUGAR LAND POLICE DEPT (TX0790200)")).toBe("sugar land police department");
    expect(cityOfArrest("Sugar Land Police Dept (Tx0790200)")).toBe("Sugar Land");
  });
});
