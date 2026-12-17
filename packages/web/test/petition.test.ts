import { describe, expect, it } from "vitest";
import type { ArrestSummary, CaseJudgment, ChargeSummary, Finding } from "@expunction/judge";
import { agencyKey, type Directory } from "../server/directory.ts";
import type { Identity } from "../server/identity.ts";
import { maskId } from "../server/identity.ts";
import { cityOfArrest, titleCase, ATTEST_BLANK, ATTESTATION, blanksBlockingReady, draftPetition, withAttestation, withCauseNumber } from "../server/petition.ts";

const NO_IDENTITY: Identity = { sex: null, race: null, dlNumber: null, ssn: null, address: null };
const NO_DIRECTORY: Directory = { barNumber: "", agencies: {} };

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

function setup(
  charge: Partial<ChargeSummary>,
  f: Finding,
  person: CaseJudgment["person"] = { name: null, dateOfBirth: null },
  arrestOver: Partial<ArrestSummary> = {},
  identity: Identity = NO_IDENTITY,
  directory: Directory = NO_DIRECTORY,
) {
  const c: ChargeSummary = { id: "C1", offenseDate: null, causeNumber: null, court: null, county: null, offense: null, statute: null, level: null, ended: "dismissed", endedOn: null, files: [], findings: [f], ...charge };
  const arrest: ArrestSummary = { id: "A1", arrestDate: null, agency: null, charges: [c], ...arrestOver };
  const judgment: CaseJudgment = { caseId: "t", asOf: "2026-12-15", person, arrests: [arrest], best: null, nextCheckAt: null, ignored: 0 };
  return { judgment, arrest, charge: c, finding: f, identity, directory };
}

describe("draftPetition", () => {
  it("every bracket in an expunction draft with nothing known is a blank the server catches", () => {
    const text = draftPetition(setup({}, finding({})));
    expect(text.split("[").length - 1).toBe((text.match(/\[[^\]\n]{2,120}\]/g) ?? []).length);
    expect(blanksBlockingReady(text).length).toBeGreaterThan(10);
  });

  it("every bracket in a nondisclosure draft with nothing known is a blank the server catches", () => {
    const f = finding({ remedy: "nondisclosure", rule: { id: "r", cite: "Tex. Gov't Code § 411.0735", title: "t" } });
    const text = draftPetition(setup({ ended: "convicted" }, f));
    expect(text.split("[").length - 1).toBe((text.match(/\[[^\]\n]{2,120}\]/g) ?? []).length);
  });

  it("writes formal grounds, never the screen's shortened reasons", () => {
    const f = finding({ facts: [{ key: "k", field: "dismissal_reason", value: "The evidence is insufficient to prove the case beyond a reasonable doubt.", file: "f.pdf", page: 1, docType: "dismissal_order", quote: "q", verification: "verified", trusted: true } as Finding["facts"][number]] });
    const text = draftPetition(setup({ endedOn: "2021-08-12", county: "HARRIS" }, f, { name: "MALIK OKAFOR", dateOfBirth: "1994-06-09" }));
    expect(text).toContain('The order of dismissal states the reason: "The evidence is insufficient to prove the case beyond a reasonable doubt."');
    expect(text).toContain("A new prosecution has been barred since August 12, 2023.");
    expect(text).not.toContain("…");
    expect(text).not.toContain("County County");
    expect(text).toContain("Harris County Clerk");
  });

  it("writes the expunction grounds in whole sentences", () => {
    const reason = { key: "k", field: "dismissal_reason", value: "in the interest of justice", file: "f.pdf", page: 1, docType: "dismissal_order", quote: "q", verification: "verified", trusted: true } as Finding["facts"][number];
    const text = draftPetition(setup({ endedOn: "2021-08-12", county: "HARRIS", ended: "dismissed" }, finding({ facts: [reason] })));
    expect(text).toContain('The order of dismissal states the reason: "in the interest of justice".');
    expect(text).toContain("The limitations period for the offense has expired. The period ran from the date of the offense, not counting the time the charge was pending (Tex. Code Crim. Proc. art. 12.05(b)). A new prosecution has been barred since August 12, 2023.");
    expect(text).toContain("Petitioner has been released from custody on this arrest. The charge did not result in a final conviction, is no longer pending, and did not result in court-ordered community supervision.");
    expect(text).toContain("Sworn to and subscribed before me on ____________________.");
    expect(text).toContain("My commission expires: ____________");
  });

  it("gives the dates a limitations count rests on, so the court can check the bar date", () => {
    const fact = (field: string, value: string) => ({ key: field, field, value, file: "f.pdf", page: 1, docType: "charging_instrument", quote: "q", verification: "verified", trusted: true }) as Finding["facts"][number];
    const f = finding({ eligibleOn: "2023-05-28", facts: [fact("offense_date", "2020-11-14"), fact("filing_date", "2020-11-20")] });
    const text = draftPetition(setup({ ended: "dismissed", endedOn: "2021-06-02" }, f));
    expect(text).toContain("The period ran from the date of the offense, November 14, 2020, not counting the 194 days the charge was pending, from its filing on November 20, 2020 to its dismissal on June 2, 2021 (Tex. Code Crim. Proc. art. 12.05(b)). A new prosecution has been barred since May 28, 2023.");
  });

  it("says an acquittal's entitlement began the day of the acquittal", () => {
    const f = finding({ eligibleOn: "2022-05-19", rule: { id: "r", cite: "Tex. Code Crim. Proc. art. 55A.002", title: "t" } });
    const text = draftPetition(setup({ ended: "acquitted", endedOn: "2022-05-19" }, f));
    expect(text).toContain("Petitioner became entitled to expunction under Tex. Code Crim. Proc. art. 55A.002 on May 19, 2022, the day of the acquittal.");
  });

  it("gives a deferred adjudication's discharge and dismissal as its disposition", () => {
    const f = finding({ remedy: "nondisclosure", rule: { id: "r", cite: "Tex. Gov't Code § 411.072", title: "t" }, eligibleOn: "2021-06-17" });
    const text = draftPetition(setup({ ended: "deferred", endedOn: "2021-06-17" }, f));
    expect(text).toContain("Disposition: deferred adjudication community supervision; discharged and the proceedings dismissed on June 17, 2021");
    expect(text).toContain("became entitled to this order under Tex. Gov't Code § 411.072 on June 17, 2021, the day of the discharge and dismissal.");
    expect(text).toMatch(/\n   3\. Defendant has not been convicted of or placed on deferred adjudication for any other offense/);
  });

  it("names the 411.072 paper a request, from the defendant", () => {
    const f = finding({ remedy: "nondisclosure", rule: { id: "r", cite: "Tex. Gov't Code § 411.072", title: "t" }, eligibleOn: "2021-04-14" });
    const text = draftPetition(setup({ ended: "deferred", endedOn: "2021-04-14" }, f));
    expect(text).toContain("REQUEST FOR ORDER OF NONDISCLOSURE UNDER SECTION 411.072");
    expect(text).toContain("Defendant was placed on deferred adjudication community supervision");
  });
});

const FULL_IDENTITY: Identity = {
  sex: "Female",
  race: "Black",
  dlNumber: "TX 99418823",
  ssn: "000-41-2290",
  address: "123 Main St, Houston, TX 77002",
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

const offenseDate = {
  key: "k",
  field: "offense_date",
  value: "2021-03-04",
  file: "information.pdf",
  page: 1,
  docType: "charging_instrument",
  quote: "q",
  verification: "verified",
  trusted: true,
} as Finding["facts"][number];

function fullInput() {
  return setup(
    {
      county: "Harris",
      offense: "Theft of Property >= $100 < $750",
      level: "class_b",
      ended: "dismissed",
      endedOn: "2021-08-12",
      causeNumber: "2389117",
      court: "County Criminal Court at Law No. 9",
    },
    finding({ facts: [offenseDate] }),
    { name: "Malik Okafor", dateOfBirth: "1994-06-09" },
    { arrestDate: "2021-03-04", agency: "HOUSTON POLICE DEPT" },
    FULL_IDENTITY,
    DIRECTORY,
  );
}

describe("filled petition blanks", () => {
  it("takes the offense date from the charge when the rule didn't need it (an acquittal)", () => {
    const input = fullInput();
    input.finding = { ...input.finding, facts: [] };
    input.charge = { ...input.charge, offenseDate: "2021-03-04" };
    const text = draftPetition(input);
    expect(text).toContain("Date the offense was alleged to have been committed: March 4, 2021");
    expect(blanksBlockingReady(text)).toEqual([]);
  });
  it("lists an agency that publishes no e-mail by its mailing address alone", () => {
    const input = fullInput();
    const key = agencyKey("Houston Police Department");
    input.directory = { ...DIRECTORY, agencies: { ...DIRECTORY.agencies, [key]: { mail: "Houston Police Department, 1200 Travis Street, Houston, TX 77002", email: "", source: "https://example.gov" } } };
    const text = draftPetition(input);
    expect(text).toContain("Houston Police Department, 1200 Travis Street, Houston, TX 77002\n");
    expect(text).not.toMatch(/77002; /);
    expect(blanksBlockingReady(text)).toEqual([]);
  });
  it("prints a directory address as the envelope reads, naming the office once", () => {
    const input = fullInput();
    const key = agencyKey("Harris County District Attorney's Office");
    const mail = "Harris County Criminal District Attorney's Office, Attn: Expunctions, 1201 Franklin, Houston, TX 77002";
    input.directory = { ...DIRECTORY, agencies: { ...DIRECTORY.agencies, [key]: { mail, email: "", source: "https://example.gov" } } };
    const text = draftPetition(input);
    expect(text).toContain(`   4. ${mail}\n`);
    expect(text).not.toMatch(/Office, Harris County/);
  });
  it("has no blank blocking ready when identity and directory are complete, and shows the full SSN", () => {
    const text = draftPetition(fullInput());
    expect(blanksBlockingReady(text)).toEqual([]);
    expect(text).toContain("000-41-2290");
    expect(text).toContain("State Bar No. 24012345");
    expect(text).toContain("1 Agency Way; agency1@example.gov");
    expect(text).toContain("CAUSE NO. [assigned by the district clerk]");
    expect(text).toContain("[court number, assigned at filing]");
  });

  it("names the city of arrest when a city police department made the arrest", () => {
    expect(draftPetition(fullInput())).toContain("County of arrest: Harris County; municipality: Houston");
  });

  it("leaves the city of arrest for the lawyer when a sheriff's office made the arrest", () => {
    const input = fullInput();
    const text = draftPetition({ ...input, arrest: { ...input.arrest, agency: "HARRIS COUNTY SHERIFF'S OFFICE" } });
    expect(blanksBlockingReady(text)).toContain("[city of arrest, if any]");
  });

  it("lists [client to provide] when the SSN is missing", () => {
    const input = fullInput();
    const text = draftPetition({ ...input, identity: { ...FULL_IDENTITY, ssn: null } });
    expect(blanksBlockingReady(text)).toContain("[client to provide]");
  });

  it("masks all but the last four digits on screens", () => {
    expect(maskId("000-41-2290")).toBe("•••-••-2290");
    expect(maskId("99418823")).toBe("••••8823");
  });

  it("puts the cause number into the text in place of the clerk blank", () => {
    const text = draftPetition(fullInput());
    const filed = withCauseNumber(text, "2026-12345");
    expect(filed).toContain("CAUSE NO. 2026-12345");
    expect(filed).not.toContain("[assigned by the district clerk]");
  });

  it("replaces the attestation blank with the attestation", () => {
    const f = finding({ remedy: "nondisclosure", rule: { id: "r", cite: "Tex. Gov't Code § 411.0735", title: "t" } });
    const text = draftPetition(
      setup(
        { ended: "convicted", endedOn: "2021-04-14", county: "Harris", offense: "Assault", level: "class_a", causeNumber: "C-1", court: "County Court at Law No. 2" },
        f,
        { name: "Malik Okafor", dateOfBirth: "1994-06-09" },
        { arrestDate: "2021-01-01", agency: "HOUSTON POLICE DEPT" },
        FULL_IDENTITY,
        DIRECTORY,
      ),
    );
    expect(text).toContain(ATTEST_BLANK);
    expect(blanksBlockingReady(text)).toContain(ATTEST_BLANK);
    const attested = withAttestation(text);
    expect(attested).not.toContain(ATTEST_BLANK);
    expect(attested).toContain(ATTESTATION);
  });
});

describe("titleCase", () => {
  it("capitalizes Mc and O' surnames, hyphenated names, and leaves a possessive alone", () => {
    expect(titleCase("DEVON MCALLISTER")).toBe("Devon McAllister");
    expect(titleCase("SEAN O'BRIEN")).toBe("Sean O'Brien");
    expect(titleCase("ANNA SMITH-JONES")).toBe("Anna Smith-Jones");
    expect(titleCase("HARRIS COUNTY SHERIFF'S OFFICE")).toBe("Harris County Sheriff's Office");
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
