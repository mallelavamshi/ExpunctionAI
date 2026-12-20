import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { findOnPage, loadPdf, looksGarbled } from "../src/pdf.ts";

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

describe("a typed form with entries, signatures and stamps", () => {
  const [page] = loadPdf(join(CASES, "mcallister-devon", "motion-and-order-to-dismiss.pdf"));

  it("gives each typed entry beside its label", () => {
    const lines = page!.text.split("\n");
    expect(lines).toContain("11/30/2017 Date Signed");
    expect(lines.find((l) => l.includes("Cause No."))).toMatch(/Cause No\. 17-CC-0419/);
    expect(lines.find((l) => l.startsWith("The foregoing motion"))).toMatch(/this the 30th day of November/);
  });

  it("keeps the text layer and also renders the page, because signatures sit on it as images", () => {
    expect(page!.hasTextLayer).toBe(true);
    expect(page!.imageContent).toBe(true);
    expect(page!.png?.length).toBeGreaterThan(1000);
  });

  it("renders no image for a typed page that has none", () => {
    const [info] = loadPdf(join(CASES, "castillo-rhea", "case-summary.pdf"));
    expect(info!.hasTextLayer).toBe(true);
    expect(info!.imageContent).toBeUndefined();
    expect(info!.png).toBeUndefined();
  });
});

describe("finding words on a PDF page", () => {
  const judgment = resolve(import.meta.dirname, "../../../fixtures/inbox/bell-marcus/judgment-of-acquittal.pdf");

  it("boxes the first text it finds, as shares of the page, trying each text in turn", () => {
    const rects = findOnPage(judgment, 0, ["NOT ON THIS PAGE AT ALL", "MARCUS BELL"]);
    expect(rects?.length).toBeGreaterThan(0);
    for (const [x0, y0, x1, y1] of rects!) {
      expect(0 <= x0 && x0 < x1 && x1 <= 1).toBe(true);
      expect(0 <= y0 && y0 < y1 && y1 <= 1).toBe(true);
    }
  });

  it("gives null when none of the texts is on the page", () => {
    expect(findOnPage(judgment, 0, ["NOT ON THIS PAGE AT ALL"])).toBeNull();
  });
});
