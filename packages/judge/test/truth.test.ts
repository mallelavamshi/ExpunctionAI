import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { judgeCase } from "../src/judge.ts";
import { resultFromTruth, summarize, type TruthFile } from "../src/truth.ts";

const truthOf = (id: string) =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, `../../../fixtures/truth/${id}.json`), "utf8")) as TruthFile;

describe("judging an answer key", () => {
  it("turns every truth fact into a verified fact on its document's first page", () => {
    const t = truthOf("brennan-skyler");
    const r = resultFromTruth(t);
    expect(r.caseId).toBe("brennan-skyler");
    expect(r.facts.length).toBe(t.facts.length);
    expect(r.facts.every((f) => f.verification === "verified" && f.group === 1)).toBe(true);
    const declined = r.facts.find((f) => f.docType === "charge_declined" && f.field === "disposition")!;
    expect(declined.page).toBe(2);
  });

  it("gives the result the rules reach from the true facts", () => {
    const j = judgeCase(resultFromTruth(truthOf("brennan-skyler")), { asOf: "2026-12-17", confirmations: {} });
    expect(summarize(j)).toEqual({ status: "eligible", remedy: "expunction", eligibleOn: "2026-06-30", rule: "55A.052" });
  });

  it("keeps a fact's group when the answer key gives one", () => {
    const t: TruthFile = {
      caseId: "x",
      documents: [{ file: "a.pdf", pages: [1], docType: "dps_criminal_history" }],
      facts: [{ file: "a.pdf", docType: "dps_criminal_history", field: "offense", value: "Theft", group: 2 }],
    };
    expect(resultFromTruth(t).facts[0]!.group).toBe(2);
  });
});
