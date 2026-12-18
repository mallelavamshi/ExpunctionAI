import { describe, expect, it } from "vitest";
import { formatScore, sameValue, scoreCase } from "../src/score.ts";
import type { Truth } from "../src/score.ts";
import type { CaseResult, Fact, Segment } from "../src/types.ts";

function fact(over: Partial<Fact> & Pick<Fact, "field" | "value">): Fact {
  return {
    group: 1,
    file: "a.pdf",
    page: 1,
    docType: "dismissal_order",
    quote: "quote",
    verification: "verified",
    model: "model",
    ...over,
  };
}

function seg(over: Partial<Segment> & Pick<Segment, "docType" | "pages">): Segment {
  return { file: "a.pdf", confidence: 1, model: "model", ...over };
}

function result(facts: Fact[], segments: Segment[] = []): CaseResult {
  return {
    caseId: "case-1",
    readAt: "2026-01-01T00:00:00Z",
    files: [],
    segments,
    facts,
    events: [],
    totals: { ms: 0, calls: 0, tokensIn: 0, tokensOut: 0, models: {}, verification: { verified: 0, needs_confirmation: 0, illegible: 0, quote_not_found: 0, value_mismatch: 0 } },
  };
}

const doc = (over: Partial<Truth["documents"][number]> = {}): Truth["documents"][number] => ({
  file: "a.pdf",
  pages: [1, 2],
  docType: "dismissal_order",
  ...over,
});

const tfact = (over: Partial<Truth["facts"][number]> & Pick<Truth["facts"][number], "field" | "value">): Truth["facts"][number] => ({
  file: "a.pdf",
  docType: "dismissal_order",
  ...over,
});

function truth(documents: Truth["documents"], facts: Truth["facts"]): Truth {
  return { caseId: "case-1", documents, facts };
}

describe("sameValue", () => {
  it("compares dates exactly", () => {
    expect(sameValue("disposition_date", "2021-08-12", "2021-08-12")).toBe(true);
    expect(sameValue("disposition_date", "2021-08-12", "2021-08-13")).toBe(false);
  });

  it("compares level and disposition codes ignoring case and padding", () => {
    expect(sameValue("offense_level", "class_b", " CLASS_B ")).toBe(true);
    expect(sameValue("offense_level", "class_b", "class_a")).toBe(false);
    expect(sameValue("disposition", "dismissed", "DISMISSED")).toBe(true);
    expect(sameValue("disposition", "dismissed", "convicted")).toBe(false);
  });

  it("compares names as word sets", () => {
    expect(sameValue("person_name", "Priya Raman", "RAMAN, PRIYA")).toBe(true);
    expect(sameValue("person_name", "Sean O'Brien", "O'BRIEN, SEAN")).toBe(true);
    expect(sameValue("person_name", "Malik Okafor", "Malik Okafor Jr")).toBe(false);
    expect(sameValue("person_name", "Mary Smith-Jones", "Smith Jones, Mary")).toBe(false);
  });

  it("compares cause and booking numbers by letters and digits only", () => {
    expect(sameValue("cause_number", "MD-0412-2019", "md 0412 2019")).toBe(true);
    expect(sameValue("cause_number", "MD-0412-2019", "MD-0413-2019")).toBe(false);
    expect(sameValue("booking_number", "2019-000123", "2019000123")).toBe(true);
    expect(sameValue("booking_number", "2019-000123", "2019-000124")).toBe(false);
  });

  it("drops the word county", () => {
    expect(sameValue("county", "Harris County", "harris")).toBe(true);
    expect(sameValue("county", "Harris County", "HARRIS COUNTY")).toBe(true);
    expect(sameValue("county", "Harris County", "Fort Bend")).toBe(false);
  });

  it("compares statutes by their first section number", () => {
    expect(sameValue("statute", "Penal Code § 22.01(a)(1)", "PC 22.01")).toBe(true);
    expect(sameValue("statute", "22.01", "22.02")).toBe(false);
  });

  it("falls back to the text rule for statutes without a section number", () => {
    expect(sameValue("statute", "Assault", "assault by contact")).toBe(true);
    expect(sameValue("statute", "Theft", "murder")).toBe(false);
  });

  it("treats < and >= as their words", () => {
    expect(sameValue("offense", "Theft of Property >= $100 < $750", "theft of property at least $100 less than $750")).toBe(true);
    expect(sameValue("offense", "Theft >= $750", "theft less than $750")).toBe(false);
  });

  it("compares free text by containment or word overlap", () => {
    expect(sameValue("arresting_agency", "Houston Police Department", "Houston Police")).toBe(true);
    expect(sameValue("offense", "theft of property", "property theft")).toBe(true);
    expect(sameValue("offense", "theft of property", "assault causing injury")).toBe(false);
  });

  it("treats F and female as the same sex, and compares IDs by digits", () => {
    expect(sameValue("sex", "F", "female")).toBe(true);
    expect(sameValue("sex", "M", "male")).toBe(true);
    expect(sameValue("sex", "F", "male")).toBe(false);
    expect(sameValue("ssn", "000-41-2290", "000412290")).toBe(true);
    expect(sameValue("ssn", "000-41-2290", "000-41-2291")).toBe(false);
    expect(sameValue("dl_number", "99418823", "TX 99418823")).toBe(true);
    expect(sameValue("dl_number", "99418823", "99418824")).toBe(false);
  });

  it("does not let an empty value match everything", () => {
    expect(sameValue("court", "County Criminal Court", "")).toBe(false);
    expect(sameValue("court", "", "")).toBe(true);
  });
});

describe("scoreCase documents", () => {
  it("marks a document correct when a segment has the same pages and type", () => {
    const score = scoreCase(result([], [seg({ pages: [1, 2], docType: "dismissal_order" })]), truth([doc()], []));
    expect(score.documents.outcomes).toEqual([{ status: "correct", expected: doc() }]);
    expect(score.documents.correct).toBe(1);
    expect(score.documents.total).toBe(1);
  });

  it("finds the correct segment even when another segment shares the pages", () => {
    const segments = [seg({ pages: [1, 2], docType: "docket_sheet" }), seg({ pages: [1, 2], docType: "dismissal_order" })];
    const score = scoreCase(result([], segments), truth([doc()], []));
    expect(score.documents.outcomes[0]!.status).toBe("correct");
  });

  it("marks a document wrong_type when the pages match but the type does not", () => {
    const score = scoreCase(result([], [seg({ pages: [1, 2], docType: "docket_sheet" })]), truth([doc()], []));
    expect(score.documents.outcomes[0]).toEqual({ status: "wrong_type", expected: doc(), got: "docket_sheet" });
    expect(score.documents.correct).toBe(0);
  });

  it("marks a document wrong_pages and reports the overlapping segments", () => {
    const segments = [seg({ pages: [2, 3], docType: "dismissal_order" }), seg({ pages: [5], docType: "dismissal_order" })];
    const score = scoreCase(result([], segments), truth([doc()], []));
    expect(score.documents.outcomes[0]).toEqual({
      status: "wrong_pages",
      expected: doc(),
      got: [{ pages: [2, 3], docType: "dismissal_order" }],
    });
  });

  it("marks a document missing when no segment overlaps its pages", () => {
    const score = scoreCase(result([], [seg({ pages: [5], docType: "dismissal_order" })]), truth([doc()], []));
    expect(score.documents.outcomes[0]).toEqual({ status: "missing", expected: doc() });
  });
});

describe("scoreCase facts", () => {
  it("counts a discharge order read as dismissed as discharged: the order does both", () => {
    const got = fact({ field: "disposition", value: "dismissed", docType: "discharge_order" });
    const want = tfact({ field: "disposition", value: "discharged", docType: "discharge_order" });
    expect(scoreCase(result([got]), truth([], [want])).facts.correct).toBe(1);
    const plain = scoreCase(result([{ ...got, docType: "dismissal_order" }]), truth([], [{ ...want, docType: "dismissal_order" }]));
    expect(plain.facts.correct).toBe(0);
  });
  it("marks a fact correct when the value matches", () => {
    const score = scoreCase(result([fact({ field: "disposition", value: "DISMISSED" })]), truth([], [tfact({ field: "disposition", value: "dismissed" })]));
    expect(score.facts.outcomes[0]).toEqual({
      status: "correct",
      expected: tfact({ field: "disposition", value: "dismissed" }),
      got: { value: "DISMISSED", page: 1, verification: "verified" },
    });
    expect(score.facts).toMatchObject({ correct: 1, wrong: 0, missing: 0, total: 1, wrongButTrusted: 0, extra: [] });
  });

  it("marks a fact wrong when only a different value exists", () => {
    const score = scoreCase(result([fact({ field: "disposition", value: "convicted", page: 4 })]), truth([], [tfact({ field: "disposition", value: "dismissed" })]));
    expect(score.facts.outcomes[0]).toEqual({
      status: "wrong",
      expected: tfact({ field: "disposition", value: "dismissed" }),
      got: { value: "convicted", page: 4, verification: "verified" },
    });
    expect(score.facts).toMatchObject({ correct: 0, wrong: 1, missing: 0 });
  });

  it("marks a fact missing when no candidate exists", () => {
    const score = scoreCase(result([]), truth([], [tfact({ field: "disposition", value: "dismissed" })]));
    expect(score.facts.outcomes[0]).toEqual({ status: "missing", expected: tfact({ field: "disposition", value: "dismissed" }) });
    expect(score.facts).toMatchObject({ correct: 0, wrong: 0, missing: 1, total: 1 });
  });

  it("does not match facts from another file, field, or document type", () => {
    const facts = [
      fact({ file: "b.pdf", field: "disposition", value: "dismissed" }),
      fact({ field: "offense", value: "dismissed" }),
      fact({ docType: "docket_sheet", field: "disposition", value: "dismissed" }),
    ];
    const score = scoreCase(result(facts), truth([], [tfact({ field: "disposition", value: "dismissed" })]));
    expect(score.facts.outcomes[0]!.status).toBe("missing");
    expect(score.facts.extra).toHaveLength(3);
  });

  it("runs the correct pass first so a later match is not stolen by an earlier wrong one", () => {
    const facts = [fact({ field: "offense", value: "Assault" }), fact({ field: "offense", value: "Theft" })];
    const score = scoreCase(
      result(facts),
      truth([], [tfact({ field: "offense", value: "Theft" }), tfact({ field: "offense", value: "Assault" })]),
    );
    expect(score.facts.outcomes.map((o) => o.status)).toEqual(["correct", "correct"]);
    expect(score.facts).toMatchObject({ correct: 2, wrong: 0, missing: 0 });
  });

  it("counts wrong values that would be trusted, but not unverified ones", () => {
    const facts = [
      fact({ field: "disposition", value: "convicted", verification: "verified" }),
      fact({ field: "offense", value: "Burglary", verification: "quote_not_found" }),
      fact({ field: "county", value: "Fort Bend", verification: "needs_confirmation" }),
    ];
    const score = scoreCase(
      result(facts),
      truth(
        [],
        [
          tfact({ field: "disposition", value: "dismissed" }),
          tfact({ field: "offense", value: "Theft" }),
          tfact({ field: "county", value: "Harris" }),
        ],
      ),
    );
    expect(score.facts).toMatchObject({ correct: 0, wrong: 3, missing: 0, wrongButTrusted: 2 });
  });

  it("reports reader facts that no truth fact used as extra", () => {
    const facts = [fact({ field: "disposition", value: "dismissed" }), fact({ field: "plea", value: "guilty" })];
    const score = scoreCase(result(facts), truth([], [tfact({ field: "disposition", value: "dismissed" })]));
    expect(score.facts.extra).toEqual([{ file: "a.pdf", docType: "dismissal_order", field: "plea", value: "guilty", verification: "verified" }]);
  });

  it("counts an unreadable value as read right only when the reader marks it illegible", () => {
    const key = truth([], [tfact({ docType: "booking_sheet", field: "person_name", value: "", illegible: true })]);
    const at = (over: Partial<Fact>) => scoreCase(result([fact({ docType: "booking_sheet", field: "person_name", value: "", ...over })]), key).facts;
    expect(at({ verification: "illegible" })).toMatchObject({ correct: 1, wrong: 0, missing: 0 });
    expect(at({ value: "Ann Lee", verification: "needs_confirmation" })).toMatchObject({ correct: 0, wrong: 1, wrongButTrusted: 1 });
    expect(at({ verification: "quote_not_found" })).toMatchObject({ correct: 0, wrong: 1 });
    expect(at({ file: "b.pdf", verification: "illegible" })).toMatchObject({ correct: 0, missing: 1 });
    expect(at({ docType: "dps_criminal_history", verification: "illegible" })).toMatchObject({ correct: 0, missing: 1 });
  });
});

describe("formatScore", () => {
  it("prints a header, the non-correct outcomes, and the extra count", () => {
    const facts = [fact({ field: "disposition", value: "convicted" }), fact({ field: "plea", value: "guilty" })];
    const score = scoreCase(
      result(facts, [seg({ pages: [1], docType: "docket_sheet" })]),
      truth([doc()], [tfact({ field: "disposition", value: "dismissed" })]),
    );
    const text = formatScore(score);
    expect(text).toContain("case-1");
    expect(text).toContain("documents 0/1");
    expect(text).toContain("facts 0/1 (0%)");
    expect(text).toContain("wrongButTrusted 1");
    expect(text).toContain("DOC wrong_pages");
    expect(text).toContain("FACT wrong");
    expect(text).toContain("dismissal_order.disposition");
    expect(text).toContain('expected "dismissed" got "convicted"');
    expect(text).toContain("extras: 1");
  });
});
