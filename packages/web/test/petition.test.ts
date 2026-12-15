import { describe, expect, it } from "vitest";
import type { ArrestSummary, CaseJudgment, ChargeSummary, Finding } from "@expunction/judge";
import { draftPetition } from "../server/petition.ts";

/** Same pattern the server uses to refuse "ready" while blanks remain (server/api.ts). */
const BLANK = /\[[^\]\n]{2,120}\]/g;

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

function setup(charge: Partial<ChargeSummary>, f: Finding, person: CaseJudgment["person"] = { name: null, dateOfBirth: null }) {
  const c: ChargeSummary = { id: "C1", causeNumber: null, court: null, county: null, offense: null, statute: null, level: null, ended: "dismissed", endedOn: null, files: [], findings: [f], ...charge };
  const arrest: ArrestSummary = { id: "A1", arrestDate: null, agency: null, charges: [c] };
  const judgment: CaseJudgment = { caseId: "t", asOf: "2026-12-15", person, arrests: [arrest], best: null, nextCheckAt: null, ignored: 0 };
  return { judgment, arrest, charge: c, finding: f };
}

describe("draftPetition", () => {
  it("every bracket in an expunction draft with nothing known is a blank the server catches", () => {
    const text = draftPetition(setup({}, finding({})));
    expect(text.split("[").length - 1).toBe((text.match(BLANK) ?? []).length);
    expect((text.match(BLANK) ?? []).length).toBeGreaterThan(10);
  });

  it("every bracket in a nondisclosure draft with nothing known is a blank the server catches", () => {
    const f = finding({ remedy: "nondisclosure", rule: { id: "r", cite: "Tex. Gov't Code § 411.0735", title: "t" } });
    const text = draftPetition(setup({ ended: "convicted" }, f));
    expect(text.split("[").length - 1).toBe((text.match(BLANK) ?? []).length);
  });

  it("writes formal grounds, never the screen's shortened reasons", () => {
    const f = finding({ facts: [{ key: "k", field: "dismissal_reason", value: "The evidence is insufficient to prove the case beyond a reasonable doubt.", file: "f.pdf", page: 1, docType: "dismissal_order", quote: "q", verification: "verified", trusted: true } as Finding["facts"][number]] });
    const text = draftPetition(setup({ endedOn: "2021-08-12", county: "HARRIS" }, f, { name: "MALIK OKAFOR", dateOfBirth: "1994-06-09" }));
    expect(text).toContain('The order of dismissal states the reason: "The evidence is insufficient to prove the case beyond a reasonable doubt."');
    expect(text).toContain("a new prosecution has been barred since August 12, 2023");
    expect(text).not.toContain("…");
    expect(text).not.toContain("County County");
    expect(text).toContain("Harris County Clerk");
  });

  it("names the 411.072 paper a request, from the defendant", () => {
    const f = finding({ remedy: "nondisclosure", rule: { id: "r", cite: "Tex. Gov't Code § 411.072", title: "t" }, eligibleOn: "2021-04-14" });
    const text = draftPetition(setup({ ended: "deferred", endedOn: "2021-04-14" }, f));
    expect(text).toContain("REQUEST FOR ORDER OF NONDISCLOSURE UNDER SECTION 411.072");
    expect(text).toContain("Defendant was placed on deferred adjudication community supervision");
  });
});
