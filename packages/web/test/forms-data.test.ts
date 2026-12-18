import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { judgeCase, keyFacts, type CaseJudgment } from "@expunction/judge";
import type { CaseResult } from "@expunction/reader/core";
import type { Directory } from "../server/directory.ts";
import { identityFrom } from "../server/identity.ts";
import { filingData, type FilingInput } from "../server/forms/data.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const AS_OF = "2026-12-17";

const result = (id: string) => JSON.parse(readFileSync(join(REPO, "seed", "cases", `${id}.json`), "utf8")) as CaseResult;
const DIRECTORY: Directory = JSON.parse(readFileSync(join(REPO, "seed", "directory.json"), "utf8")) as Directory;

/** The petition input for one case's charge, judged as of the fixed day, like POST /api/petitions builds it. */
function input(caseId: string, chargeId = "C1", remedy: "expunction" | "nondisclosure" = "expunction"): FilingInput {
  const r = result(caseId);
  const judgment: CaseJudgment = judgeCase(r, { asOf: AS_OF });
  const facts = keyFacts(r.facts);
  const identity = identityFrom(facts, {});
  for (const arrest of judgment.arrests)
    for (const charge of arrest.charges) {
      const finding = charge.findings.find((f) => f.remedy === remedy);
      if (charge.id === chargeId && finding) return { judgment, arrest, charge, finding, identity, facts, confirmations: {}, segments: r.segments ?? [], directory: DIRECTORY };
    }
  throw new Error(`${caseId} has no ${remedy} finding for ${chargeId}`);
}

describe("filingData for a dismissed case (mcallister-devon, all facts verified)", () => {
  const d = filingData(input("mcallister-devon"));

  it("gives the petitioner's name, initials and date-of-birth parts", () => {
    expect(d.petitioner.name?.value).toBe("Devon McAllister");
    expect(d.petitioner.initials).toBe("D.M.");
    expect(d.petitioner.dob?.parts).toEqual({ month: "1", day: "24", year: "1990" });
    expect(d.petitioner.sex).toBe("Male");
    expect(d.petitioner.race?.value).toBe("White");
  });

  it("gives the identity numbers and the parsed address at arrest", () => {
    expect(d.petitioner.dl.number?.value).toBe("99387012");
    expect(d.petitioner.dl.state).toBe("TX");
    expect(d.petitioner.ssn?.value).toBe("000-52-4187");
    expect(d.petitioner.address?.parsed).toEqual({ street: "507 Pecan Crossing", city: "Lake Jackson", state: "TX", zip: "77566" });
  });

  it("leaves the SID and TRN empty when no document gave them, and never ticks a no-number box", () => {
    expect(d.petitioner.sid).toBeNull();
    expect(d.arrests[0]!.trn).toBeNull();
    expect(d.petitioner.aliases).toBeNull();
  });

  it("gives the charge's cause number, county, dismissal date, ground and limitations years", () => {
    const c = d.charges[0]!;
    expect(c.causeNumber?.value).toBe("17-CC-0419");
    expect(c.causeNumber?.quote).toContain("CAUSE NO. 17-CC-0419");
    expect(d.countyName).toBe("Brazoria County");
    expect(c.dispositionDate?.parts).toEqual({ month: "11", day: "30", year: "2017" });
    expect(c.ground).toBe("limitations_passed");
    expect(c.limitationsYears).toBe("2");
    expect(c.levelLabel).toBe("Class B misdemeanor");
  });

  it("reads the court's kind and number from the court name", () => {
    expect(d.court?.kind).toBe("county");
    expect(d.court?.number).toBe("1");
    expect(d.court?.name?.value).toBe("County Court at Law No. 1");
  });

  it("points the exhibit at the dismissal order's pages in the case file", () => {
    expect(d.charges[0]!.exhibit).toEqual({ file: "order-of-dismissal.pdf", pages: [1] });
  });

  it("names the agencies to serve, with the directory's addresses and N/A for offices that publish no e-mail", () => {
    const by = (c: string) => d.agencies.find((a) => a.category === c);
    expect(by("arresting_agency")?.name).toBe("Lake Jackson Police Department");
    expect(by("arresting_agency")?.mail?.value).toContain("Lake Jackson Police Department, 5 Oak Drive");
    expect(by("jail")?.name).toBe("Brazoria County Sheriff's Office");
    expect(by("jail")?.mail?.value).toContain("3602 County Road 45");
    expect(by("jail")?.email?.value).toBe("N/A"); // a known office that publishes no e-mail → N/A, as the form instructs
    expect(by("prosecutor")?.name).toBe("Brazoria County District Attorney's Office");
    expect(by("clerk")?.name).toBe("Brazoria County Clerk");
    expect(by("clerk")?.email?.value).toBe("N/A"); // known office, no published e-mail → N/A, as the form instructs
  });

  it("addresses the county's IT office, treasurer and criminal courts from the county's own published addresses", () => {
    const by = (c: string) => d.agencies.find((a) => a.category === c);
    expect(by("county_it")?.mail?.value).toContain("237 E. Locust");
    expect(by("county_treasurer")?.mail?.value).toBe("Brazoria County Treasurer's Office, 237 East Locust, Suite 404, Angleton, TX 77515-4654");
    expect(by("county_treasurer")?.email?.value).toBe("N/A");
    // The court is looked up by its own name first, then as the county's county-level criminal courts.
    expect(by("court")?.mail?.value).toBe("Brazoria County Courthouse, 111 E. Locust St., Angleton, TX 77515");
  });

  it("carries the firm's contact block, with its own mailing address and e-mail", () => {
    expect(d.firm.name).toBe("Quintavalle Defense Law");
    expect(d.firm.lawyer).toBe("Ana Quintavalle");
    expect(d.firm.barNumber).toBe("99000417");
    expect(d.firm.address).toBe("1 Quintavalle Plaza, Suite 400, Houston, TX 77002");
    expect(d.firm.email).toBe("office@quintavalle-law.test");
  });
});

describe("filingData across the other seeded results", () => {
  it("marks a not-filed charge not_filed and keeps the arresting agency", () => {
    const d = filingData(input("garza-emilio"));
    expect(d.charges[0]!.ground).toBe("not_filed");
    expect(d.charges[0]!.causeNumber).toBeNull();
    expect(d.arrests[0]!.agency?.value).toMatch(/port arthur/i);
  });

  it("marks an acquittal acquitted", () => {
    expect(filingData(input("bhatt-anish")).charges[0]!.ground).toBe("acquitted");
  });

  it("reads a mistake-of-identity dismissal as mistake or false information, not limitations", () => {
    const d = filingData(input("lowery-jasmine"));
    expect(d.charges[0]!.ground).toBe("mistake_or_false_information");
  });

  it("leaves a date of birth that no trusted document gives empty, not guessed", () => {
    expect(filingData(input("okafor-malik")).petitioner.dob).toBeNull();
  });

  it("uses the judge's misdemeanor limitations (2 years); a felony gets 3", () => {
    expect(filingData(input("okafor-malik")).charges[0]!.limitationsYears).toBe("2");
    expect(filingData(input("ashford-simone")).charges[0]!.limitationsYears).toBe("2");
    expect(filingData(input("hollingsworth-dean", "C1", "nondisclosure")).charges[0]!.limitationsYears).toBe("3");
  });

  it("gives the nondisclosure deferral dates from the deferred-adjudication order", () => {
    const d = filingData(input("adewale-tobi", "C1", "nondisclosure"));
    expect(d.remedy).toBe("nondisclosure");
    expect(d.cite).toContain("411.072");
    expect(d.nondisclosure?.plea?.value).toMatch(/guilty|nolo/i);
    expect(d.nondisclosure?.pleaDate?.parts).toEqual({ month: "8", day: "15", year: "2022" });
    expect(d.nondisclosure?.discharge?.parts).toEqual({ month: "5", day: "14", year: "2023" });
  });

  it("names the judge from the deferred-adjudication order, ahead of a judge read from another paper", () => {
    const base = input("adewale-tobi", "C1", "nondisclosure");
    const judgeFact = (value: string, docType: string, key: string) => ({
      key,
      fact: { file: "x.pdf", docType, field: "judge", value, quote: `HON. ${value.toUpperCase()}`, page: 1, group: 1, verification: "verified" },
    }) as FilingInput["facts"][number];
    const d = filingData({ ...base, facts: [...base.facts, judgeFact("Ruth Abernathy", "discharge_order", "j2"), judgeFact("Margaret Ellis", "deferred_adjudication_order", "j1")] });
    expect(d.nondisclosure?.judge).toEqual({ value: "Margaret Ellis", origin: "fact", quote: "HON. MARGARET ELLIS" });
    expect(filingData(base).nondisclosure?.judge ?? null).toBeNull();
  });

  it("derives a district court's number from its name", () => {
    const d = filingData(input("hollingsworth-dean", "C1", "nondisclosure"));
    expect(d.court?.kind).toBe("district");
  });
});
