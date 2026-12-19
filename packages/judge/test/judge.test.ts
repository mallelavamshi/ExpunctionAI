import { describe, expect, it } from "vitest";
import type { Fact } from "@expunction/reader";
import { judgeCase, type CaseJudgment, type Finding, type Remedy } from "../src/index.ts";
import { doc, ferreira, okafor, raman, sato } from "./samples.ts";

const TODAY = "2026-12-14";

function charges(j: CaseJudgment) {
  return j.arrests.flatMap((a) => a.charges);
}
function finding(j: CaseJudgment, offense: RegExp, remedy: Remedy): Finding {
  const c = charges(j).find((c) => offense.test(c.offense ?? ""));
  const f = c?.findings.find((f) => f.remedy === remedy);
  if (!f) throw new Error(`no ${remedy} finding for ${offense}`);
  return f;
}
const hasFinding = (j: CaseJudgment, offense: RegExp, remedy: Remedy) =>
  !!charges(j).find((c) => offense.test(c.offense ?? ""))?.findings.some((f) => f.remedy === remedy);

describe("joining documents into arrests and charges", () => {
  it("puts court papers, booking sheet and DPS history for one charge together", () => {
    const j = judgeCase(okafor, { asOf: TODAY });
    expect(j.arrests).toHaveLength(1);
    expect(charges(j)).toHaveLength(1);
    expect(charges(j)[0]!.files.sort()).toEqual(["booking-sheet.pdf", "dps-history.pdf", "information.pdf", "order-of-dismissal.pdf"]);
    expect(j.person).toEqual({ name: "Malik Okafor", dateOfBirth: "1994-06-09" });
  });

  it("gives each charge its offense date, whatever rule its findings use", () => {
    const j = judgeCase(okafor, { asOf: TODAY });
    expect(charges(j)[0]!.offenseDate).toBe("2021-03-04");
  });

  it("splits one booking sheet with two charges into two charges of one arrest", () => {
    const j = judgeCase(sato, { asOf: TODAY });
    expect(j.arrests).toHaveLength(1);
    expect(j.arrests[0]!.arrestDate).toBe("2019-10-06");
    const cs = charges(j);
    expect(cs.map((c) => c.causeNumber)).toEqual(["MD-0412-2019", "MD-0413-2019"]);
    expect(cs.map((c) => c.ended)).toEqual(["convicted", "dismissed"]);
    expect(cs[1]!.level).toBe("class_a"); // only the booking sheet gives the evading level
  });

  it("takes no cause number from a booking sheet, whose case number is the police's", () => {
    const facts = [
      ...doc("cr-43.pdf", "booking_sheet", [
        ["person_name", "Emilio Garza"],
        ["arrest_date", "2023-08-02"],
        ["offense", "POSSESSION OF MARIJUANA <2OZ"],
        ["offense_level", "class_b"],
        ["cause_number", "2023-1601191"],
      ]),
      ...doc("da-decline-letter.pdf", "charge_declined", [
        ["person_name", "Emilio Garza"],
        ["arrest_date", "2023-08-02"],
        ["offense", "POSSESSION OF MARIJUANA <2OZ"],
        ["disposition", "not_filed"],
        ["disposition_date", "2023-08-19"],
      ]),
    ];
    const j = judgeCase({ caseId: "garza-emilio", facts }, { asOf: TODAY });
    expect(charges(j)).toHaveLength(1);
    expect(charges(j)[0]!.causeNumber).toBeNull();
  });

  it("matches a decline letter to the booking record without a cause number", () => {
    const j = judgeCase(raman, { asOf: TODAY });
    expect(charges(j)).toHaveLength(1);
    expect(charges(j)[0]!.files.sort()).toEqual(["booking-record.pdf", "da-decline-letter.pdf"]);
  });
});

describe("a DPS history with two arrests and a court paper for one of them", () => {
  // The facts Nexus Auto returned for fixtures/inbox/ortega-luis.
  const dps = doc(
    "dps-criminal-history.pdf",
    "dps_criminal_history",
    [
      ["person_name", "Luis Ortega"],
      ["date_of_birth", "1992-10-11"],
      ["arrest_date", "2019-10-05"],
      ["arresting_agency", "GALVESTON POLICE DEPT"],
      ["offense", "DRIVING WHILE INTOXICATED"],
      ["offense_level", "class_b"],
      ["disposition", "deferred_adjudication"],
      ["disposition_date", "2020-01-10"],
      ["arrest_date", "2023-08-19", 2],
      ["arresting_agency", "TEXAS CITY POLICE DEPT", 2],
      ["offense", "POSS CS PG 1 < 1G", 2],
      ["offense_level", "state_jail", 2],
      ["disposition", "dismissed", 2],
      ["disposition_date", "2024-03-01", 2],
    ],
    "needs_confirmation",
  );
  const order: [string, string][] = [
    ["person_name", "Luis Ortega"],
    ["cause_number", "23-CR-2210"],
    ["court", "56TH DISTRICT COURT"],
    ["county", "Galveston"],
    ["offense", "Possession of a Controlled Substance, Penalty Group 1, less than 1 gram"],
    ["disposition", "dismissed"],
    ["disposition_date", "2024-03-01"],
    ["dismissal_reason", "insufficient evidence; the laboratory was unable to confirm the substance"],
  ];
  const possession = (j: CaseJudgment) => j.arrests.find((a) => a.arrestDate === "2023-08-19")?.charges ?? [];

  it("joins the dismissal order to the DPS line even when the DPS abbreviates the offense", () => {
    const j = judgeCase({ caseId: "ortega-luis", facts: [...dps, ...doc("possession-dismissal.pdf", "dismissal_order", order)] }, { asOf: TODAY });
    expect(j.arrests).toHaveLength(2);
    expect(possession(j)).toHaveLength(1);
    expect(possession(j)[0]!.files.sort()).toEqual(["dps-criminal-history.pdf", "possession-dismissal.pdf"]);
  });

  it("counts limitations from the offense date and leaves out only the time the indictment was pending", () => {
    const dismissal = doc("possession-dismissal.pdf", "dismissal_order", [...order, ["offense_level", "state_jail"], ["offense_date", "2023-08-19"]]);
    const indictment = doc("indictment.pdf", "charging_instrument", [["cause_number", order.find(([f]) => f === "cause_number")![1]], ["filing_date", "2023-09-12"]]);
    const j = judgeCase({ caseId: "ortega-luis", facts: [...dps, ...dismissal, ...indictment] }, { asOf: TODAY });
    expect(possession(j)).toHaveLength(1);
    const f = possession(j)[0]!.findings.find((x) => x.remedy === "expunction")!;
    expect(f.rule.id).toBe("55A.054");
    // 3 years from 2023-08-19, plus the 171 days from filing (2023-09-12) to dismissal (2024-03-01), plus one day.
    expect(f.eligibleOn).toBe("2027-02-07");
  });

  it("with no charging paper's filing date, leaves out every day up to the dismissal, never fewer", () => {
    const stamped = doc("possession-dismissal.pdf", "dismissal_order", [...order, ["offense_level", "state_jail"], ["offense_date", "2023-08-19"], ["filing_date", "2024-03-01"]]);
    const f = possession(judgeCase({ caseId: "ortega-luis", facts: [...dps, ...stamped] }, { asOf: TODAY }))[0]!.findings.find((x) => x.remedy === "expunction")!;
    // 3 years from 2023-08-19, plus all 195 days to the dismissal (2024-03-01), plus one day.
    expect(f.eligibleOn).toBe("2027-03-03");
    expect(f.why.join(" ")).toContain("No filing date was found");
  });
});

describe("the sample cases", () => {
  it("counts the time pending from the charge's own filing, not the FILED stamp on the motion to dismiss", () => {
    const stamped = { ...okafor, facts: [...okafor.facts, ...doc("motion-and-order-to-dismiss.pdf", "dismissal_order", [["cause_number", "2389117"], ["offense", "Theft of Property >= $100 < $750"], ["filing_date", "2021-08-12"]])] };
    const f = finding(judgeCase(stamped, { asOf: TODAY }), /Theft/, "expunction");
    expect(f.status).toBe("eligible");
    expect(f.eligibleOn).toBe("2023-08-12");
    expect(f.why.join(" ")).toContain("filed 2021-03-05");
  });

  it("Okafor: dismissed misdemeanor, eligible once limitations ran", () => {
    const j = judgeCase(okafor, { asOf: TODAY });
    const f = finding(j, /Theft/, "expunction");
    expect(f.rule.id).toBe("55A.054");
    expect(f.status).toBe("eligible");
    // 2 years from the 2021-03-04 offense, plus 160 days pending, then the next day.
    expect(f.eligibleOn).toBe("2023-08-12");
    expect(f.unconfirmed).toEqual([]); // the scans aren't needed: typed court papers carry it
    expect(f.facts.every((x) => x.trusted)).toBe(true);
    expect(hasFinding(j, /Theft/, "nondisclosure")).toBe(false);
    expect(j.nextCheckAt).toBeNull();
  });

  it("Ferreira: deferred adjudication, so nondisclosure and not expunction", () => {
    const j = judgeCase(ferreira, { asOf: TODAY });
    const exp = finding(j, /Marijuana/, "expunction");
    expect(exp.status).toBe("not_eligible");
    expect(exp.rule.id).toBe("55A.051");
    const nd = finding(j, /Marijuana/, "nondisclosure");
    expect(nd.rule.id).toBe("411.072");
    expect(nd.status).toBe("eligible");
    expect(nd.eligibleOn).toBe("2019-11-04");
    expect(nd.confirm.join(" ")).toMatch(/already issued/);
    expect(j.best?.remedy).toBe("nondisclosure");
  });

  it("Ferreira: a discharge read only from the page image still ends the supervision, for the lawyer to confirm", () => {
    const facts = ferreira.facts.map((f) =>
      f.file === "order-of-discharge.pdf" && f.field === "disposition" ? { ...f, verification: "needs_confirmation" as const } : f,
    );
    const j = judgeCase({ ...ferreira, facts }, { asOf: TODAY });
    // Deferred adjudication alone rules out expunction: that answer doesn't wait on the discharge.
    expect(finding(j, /Marijuana/, "expunction").status).toBe("not_eligible");
    const nd = finding(j, /Marijuana/, "nondisclosure");
    expect(nd.missing).toEqual([]);
    expect(nd.status).toBe("confirm_facts");
    expect(nd.eligibleOn).toBe("2019-11-04");
    expect(nd.unconfirmed.map((f) => f.field)).toContain("disposition");
  });

  it("Sato: DWI conviction gets nondisclosure; the dismissed charge from the same arrest needs the lawyer", () => {
    const j = judgeCase(sato, { asOf: TODAY });
    expect(finding(j, /Driving/, "expunction").status).toBe("not_eligible");
    const dwi = finding(j, /Driving/, "nondisclosure");
    expect(dwi.rule.id).toBe("411.0736");
    expect(dwi.status).toBe("eligible");
    expect(dwi.eligibleOn).toBe("2025-02-10");
    expect(dwi.confirm.join(" ")).toMatch(/0\.15/);

    const evading = finding(j, /Evading/, "expunction");
    expect(evading.rule.id).toBe("55A.054");
    expect(evading.status).toBe("confirm_facts"); // level and arrest date come only from the scanned booking sheet
    expect(evading.unconfirmed.map((u) => u.field).sort()).toEqual(["arrest_date", "offense_level"]);
    expect(evading.outcome).toBe("eligible");
    // No offense or filing date: count from the arrest and leave out all 127 days to the dismissal.
    expect(evading.eligibleOn).toBe("2022-02-11");
    expect(evading.review.join(" ")).toMatch(/R\.P\.G\.P\./);
  });

  it("Sato: once the lawyer confirms the scan, only the legal question is left", () => {
    const first = judgeCase(sato, { asOf: TODAY });
    const keys = finding(first, /Evading/, "expunction").unconfirmed.map((u) => u.key);
    const j = judgeCase(sato, { asOf: TODAY, confirmations: Object.fromEntries(keys.map((k) => [k, {}])) });
    const f = finding(j, /Evading/, "expunction");
    expect(f.status).toBe("needs_review");
    expect(f.unconfirmed).toEqual([]);
  });

  it("Raman: no charge filed, waiting out one year from the arrest", () => {
    const j = judgeCase(raman, { asOf: TODAY });
    const f = finding(j, /Trespass/, "expunction");
    expect(f.rule.cite).toBe("Tex. Code Crim. Proc. art. 55A.052(a)(2)");
    expect(f.status).toBe("waiting");
    expect(f.eligibleOn).toBe("2026-12-18");
    expect(j.nextCheckAt).toBe("2026-12-18");
    expect(j.best?.label).toBe("Expunction · Eligible on 2026-12-18 (in 4 days)");
  });

  it("Raman: moving the clock to the anniversary makes her eligible", () => {
    const j = judgeCase(raman, { asOf: "2026-12-18" });
    expect(finding(j, /Trespass/, "expunction").status).toBe("eligible");
    expect(j.nextCheckAt).toBeNull();
    expect(judgeCase(raman, { asOf: "2026-12-17" }).best?.status).toBe("waiting");
  });
});

describe("client intake sheet facts", () => {
  it("leave the judgment's best result and the arrest and charge counts unchanged", () => {
    const intake = doc("intake-sheet.pdf", "intake_sheet", [
      ["sex", "female"],
      ["race", "Black"],
      ["dl_number", "TX 99418823"],
      ["ssn", "000-41-2290"],
      ["address_at_arrest", "123 Main St, Houston, TX 77002"],
    ]);
    const before = judgeCase(okafor, { asOf: TODAY });
    const after = judgeCase({ ...okafor, facts: [...okafor.facts, ...intake] }, { asOf: TODAY });
    expect(after.best).toEqual(before.best);
    expect(after.arrests).toHaveLength(before.arrests.length);
    expect(charges(after)).toHaveLength(charges(before).length);
  });
});

describe("papers that state only who the person is", () => {
  it("belong to no arrest: a jail screening form with a name, sex, birth date and county adds no arrest or charge", () => {
    const screening = doc("jail-screening.pdf", "booking_sheet", [
      ["person_name", "Malik Okafor"],
      ["date_of_birth", "1994-06-09"],
      ["sex", "M"],
      ["county", "Harris"],
      ["sid", "TX01234567"],
      ["aliases", "Malik K. Okafor"],
    ]);
    const before = judgeCase(okafor, { asOf: TODAY });
    const after = judgeCase({ ...okafor, facts: [...okafor.facts, ...screening] }, { asOf: TODAY });
    expect(after.best).toEqual(before.best);
    expect(after.arrests).toHaveLength(1);
    expect(charges(after)).toHaveLength(1);
    expect(charges(after)[0]!.files).not.toContain("jail-screening.pdf");
  });

  it("still joins a magistrate's warning that gives an arrest date and offense", () => {
    const warning = doc("magistrates-warning.pdf", "booking_sheet", [
      ["person_name", "Malik Okafor"],
      ["arrest_date", "2021-03-04"],
      ["offense", "Theft $100-$750"],
      ["county", "Harris"],
    ]);
    const j = judgeCase({ ...okafor, facts: [...okafor.facts, ...warning] }, { asOf: TODAY });
    expect(charges(j)).toHaveLength(1);
    expect(charges(j)[0]!.files).toContain("magistrates-warning.pdf");
  });
});

describe("which facts count", () => {
  it("never uses a fact whose quote didn't check out", () => {
    const bad: Fact = { ...doc("order-of-dismissal.pdf", "dismissal_order", [["disposition", "convicted"]])[0]!, page: 2, verification: "quote_not_found" };
    const j = judgeCase({ ...okafor, facts: [...okafor.facts, bad] }, { asOf: TODAY });
    expect(finding(j, /Theft/, "expunction").status).toBe("eligible");
    expect(j.ignored).toBe(1);
  });

  it("flags two typed documents that disagree on a date", () => {
    const facts = [...okafor.facts.filter((f) => f.field !== "offense_date"), ...doc("information.pdf", "charging_instrument", [["offense_date", "2021-03-04"]]), ...doc("order-of-dismissal.pdf", "dismissal_order", [["offense_date", "2021-02-27"]])];
    const f = finding(judgeCase({ ...okafor, facts }, { asOf: TODAY }), /Theft/, "expunction");
    expect(f.status).toBe("needs_review");
    expect(f.review.join(" ")).toMatch(/disagree on the offense date/);
  });

  it("lets the lawyer correct a value", () => {
    const j0 = judgeCase(raman, { asOf: TODAY });
    const level = finding(j0, /Trespass/, "expunction").facts.find((f) => f.field === "offense_level")!;
    const j = judgeCase(raman, { asOf: TODAY, confirmations: { [level.key]: { value: "class_c" } } });
    const f = finding(j, /Trespass/, "expunction");
    expect(f.rule.cite).toMatch(/\(a\)\(1\)$/); // Class C: 180 days
    expect(f.eligibleOn).toBe("2026-06-16");
  });
});

describe("other rules", () => {
  const caseOf = (facts: Fact[]) => ({ caseId: "t", facts });

  it("pretrial intervention dismissal opens expunction on the dismissal date", () => {
    const facts = okafor.facts.map((f) =>
      f.field === "dismissal_reason" ? { ...f, value: "Defendant successfully completed the pretrial intervention program" } : f,
    );
    const f = finding(judgeCase(caseOf(facts), { asOf: TODAY }), /Theft/, "expunction");
    expect(f.rule.id).toBe("55A.053");
    expect(f.eligibleOn).toBe("2021-08-12");
    expect(f.confirm.join(" ")).toMatch(/court finds/);
  });

  it("a felony arrest with no charge filed waits three years", () => {
    const facts = raman.facts.map((f) => (f.field === "offense_level" ? { ...f, value: "state_jail" } : f));
    const f = finding(judgeCase(caseOf(facts), { asOf: TODAY }), /Trespass/, "expunction");
    expect(f.rule.cite).toMatch(/\(a\)\(3\)$/);
    expect(f.eligibleOn).toBe("2028-12-18");
  });

  it("acquittal opens expunction at once", () => {
    const facts = doc("judgment.pdf", "acquittal_judgment", [
      ["cause_number", "X-1"],
      ["offense", "Assault"],
      ["offense_level", "class_a"],
      ["disposition", "acquitted"],
      ["disposition_date", "2024-05-01"],
    ]);
    const f = finding(judgeCase(caseOf(facts), { asOf: TODAY }), /Assault/, "expunction");
    expect([f.rule.id, f.status, f.eligibleOn]).toEqual(["55A.002", "eligible", "2024-05-01"]);
  });

  const deferred = (statute: string, offense: string, level: string, discharged: string) =>
    caseOf([
      ...doc("deferred.pdf", "deferred_adjudication_order", [
        ["cause_number", "D-1"],
        ["offense", offense],
        ["statute", statute],
        ["offense_level", level],
        ["disposition", "deferred_adjudication"],
        ["disposition_date", "2023-01-10"],
      ]),
      ...doc("discharge.pdf", "discharge_order", [
        ["cause_number", "D-1"],
        ["disposition", "discharged"],
        ["disposition_date", discharged],
      ]),
    ]);

  it("deferred DWI waits two years from the discharge (§ 411.0726)", () => {
    const f = finding(judgeCase(deferred("Penal Code 49.04", "Driving While Intoxicated", "class_b", "2025-03-01"), { asOf: TODAY }), /Driving/, "nondisclosure");
    expect([f.rule.id, f.status, f.eligibleOn]).toEqual(["411.0726", "waiting", "2027-03-01"]);
  });

  it("deferred assault (Penal Code ch. 22) waits two years (§ 411.0725)", () => {
    const f = finding(judgeCase(deferred("Penal Code 22.01", "Assault Causes Bodily Injury", "class_a", "2024-01-10"), { asOf: TODAY }), /Assault/, "nondisclosure");
    expect([f.rule.id, f.eligibleOn]).toEqual(["411.0725", "2026-01-10"]);
  });

  it("felony deferred waits five years (§ 411.0725)", () => {
    const f = finding(judgeCase(deferred("Health and Safety Code 481.115(b)", "Possession of Controlled Substance", "state_jail", "2024-01-10"), { asOf: TODAY }), /Possession/, "nondisclosure");
    expect([f.rule.id, f.status, f.eligibleOn]).toEqual(["411.0725", "waiting", "2029-01-10"]);
  });

  it("stalking bars nondisclosure (§ 411.074(b))", () => {
    const f = finding(judgeCase(deferred("Penal Code 42.072", "Stalking", "felony_3", "2020-01-10"), { asOf: TODAY }), /Stalking/, "nondisclosure");
    expect([f.rule.id, f.status]).toEqual(["411.074", "not_eligible"]);
  });

  it("felony conviction has no nondisclosure route", () => {
    const facts = doc("judgment.pdf", "judgment_of_conviction", [
      ["cause_number", "F-1"],
      ["offense", "Burglary of a Habitation"],
      ["statute", "Penal Code 30.02"],
      ["offense_level", "felony_2"],
      ["disposition", "convicted"],
      ["disposition_date", "2015-06-01"],
      ["sentence", "2 years TDCJ"],
    ]);
    const j = judgeCase(caseOf(facts), { asOf: TODAY });
    expect(finding(j, /Burglary/, "nondisclosure").status).toBe("not_eligible");
    expect(finding(j, /Burglary/, "expunction").status).toBe("not_eligible");
    expect(j.best?.status).toBe("not_eligible");
  });

  it("asks for the documents it needs when the outcome is unknown", () => {
    const f = finding(judgeCase(caseOf(raman.facts.filter((x) => x.docType === "booking_sheet")), { asOf: TODAY }), /TRESPASS/, "expunction");
    expect(f.status).toBe("missing_facts");
    expect(f.missing[0]).toMatch(/how the charge ended/);
  });
});

describe("two orders of one type in one PDF", () => {
  const order = (page: number, cause: string, offense: string) =>
    doc("dismissals.pdf", "dismissal_order", [
      ["person_name", "Dana Whitfield"],
      ["cause_number", cause],
      ["court", "County Criminal Court at Law No. 2"],
      ["county", "Harris"],
      ["offense", offense],
      ["disposition", "dismissed"],
      ["disposition_date", "2021-06-02"],
      ["dismissal_reason", "in the interest of justice"],
    ]).map((f) => ({ ...f, page }));
  const booking = doc("booking.pdf", "booking_sheet", [
    ["person_name", "Dana Whitfield"],
    ["arrest_date", "2020-11-14"],
    ["arresting_agency", "BAYTOWN POLICE DEPT"],
    ["offense", "THEFT PROP >=$100<$750"],
    ["offense_level", "class_b"],
    ["offense", "CRIMINAL TRESPASS", 2],
    ["offense_level", "class_b", 2],
  ]);
  const whitfield = {
    caseId: "whitfield-dana",
    facts: [...order(1, "2377120", "Theft of Property >=$100<$750"), ...order(2, "2377121", "Criminal Trespass"), ...booking],
    segments: [
      { file: "dismissals.pdf", docType: "dismissal_order" as const, pages: [1], confidence: 1, model: "test" },
      { file: "dismissals.pdf", docType: "dismissal_order" as const, pages: [2], confidence: 1, model: "test" },
      { file: "booking.pdf", docType: "booking_sheet" as const, pages: [1], confidence: 1, model: "test" },
    ],
  };

  it("keeps each order with its own charge when the reader says where each document starts", () => {
    const j = judgeCase(whitfield, { asOf: TODAY });
    expect(j.arrests).toHaveLength(1);
    expect(charges(j).map((c) => [c.causeNumber, c.ended]).sort()).toEqual([
      ["2377120", "dismissed"],
      ["2377121", "dismissed"],
    ]);
    expect(finding(j, /Trespass/i, "expunction").status).toBe("eligible");
    expect(finding(j, /Theft/i, "expunction").status).toBe("eligible");
  });
});
