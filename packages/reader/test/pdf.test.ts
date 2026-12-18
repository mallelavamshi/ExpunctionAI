import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadPdf, looksGarbled } from "../src/pdf.ts";

const CASES = resolve(import.meta.dirname, "../../../fixtures/cases");

describe("spotting a bad OCR text layer", () => {
  it("flags digits inside words and letters inside numbers", () => {
    const ocr = [
      "BAYT0WN P0L1CE DEPT - B00K1NG SHEET",
      "NAME  WH1TF1ELD, DAN4",
      "D0B  O8/2l/l98B",
      "ARREST DATE  ll/l4/2O2O",
      "CHARGE l  THEFT PR0P >=$lOO<$75O",
    ].join("\n");
    expect(looksGarbled(ocr)).toBe(true);
  });

  it("leaves clean legal text alone, codes and statutes included", () => {
    const clean = [
      "CAUSE NO. 18-DCR-0457 IN THE 400TH JUDICIAL DISTRICT",
      "ORI: TX0790000  TRN: 9102331457A001  BOOKING NO TEST-21-0917-332",
      "Statute: Penal Code 31.03(e)(2)(A), Article 42A.111, Code of Criminal Procedure.",
      "SIGNED on April 14, 2021. FILED 2022 MAR 11 PM 2:05 Bond $1,500 >=$100<$750",
      "the 1st and 2nd settings were reset; see admin order 20-7 and form CR-11b.",
    ].join("\n");
    expect(looksGarbled(clean)).toBe(false);
  });

  it("does not flag one stray slip on an otherwise clean page", () => {
    expect(looksGarbled("The order was signed on June 2, 2021 by the court in cause 2377120. Ref H2O-7 only.")).toBe(false);
  });

  it("reads every typed fixture page as text, and the bad-OCR booking sheet as a scan", () => {
    const flagged: string[] = [];
    for (const c of readdirSync(CASES)) {
      for (const f of readdirSync(join(CASES, c)).filter((f) => f.endsWith(".pdf"))) {
        for (const p of loadPdf(join(CASES, c, f))) if (p.garbledText) flagged.push(`${c}/${f} p${p.page}`);
      }
    }
    expect(flagged).toEqual(["whitfield-dana/cr-43-arrest-report.pdf p1"]);
    const [page] = loadPdf(join(CASES, "whitfield-dana", "cr-43-arrest-report.pdf"));
    expect(page!.hasTextLayer).toBe(false);
    expect(page!.png?.length).toBeGreaterThan(1000);
  }, 120_000); // opens every PDF in the sample firm's library
});
