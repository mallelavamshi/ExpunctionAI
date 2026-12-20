import { describe, expect, it } from "vitest";
import * as core from "../src/core.ts";
import * as pdf from "../src/pdf.ts";
import { layoutText, looksGarbled, MIN_TEXT_CHARS, textLayerOf } from "../src/page-text.ts";

describe("the page-text rules, shared with the browser", () => {
  it("flags bad OCR and leaves clean legal text alone", () => {
    expect(looksGarbled("BAYT0WN P0L1CE DEPT - B00K1NG SHEET\nNAME  WH1TF1ELD, DAN4\nD0B  O8/2l/l98B\nARREST DATE  ll/l4/2O2O")).toBe(true);
    expect(looksGarbled("CAUSE NO. 18-DCR-0457 IN THE 400TH JUDICIAL DISTRICT. Statute: Penal Code 31.03(e)(2)(A).")).toBe(false);
  });

  it("counts a page as text only with enough visible characters and no bad OCR", () => {
    const enough = "x".repeat(MIN_TEXT_CHARS);
    expect(textLayerOf(enough)).toEqual({ text: enough, hasTextLayer: true });
    expect(textLayerOf(" x ".repeat(MIN_TEXT_CHARS - 1))).toEqual({ text: "", hasTextLayer: false });
    const ocr = "BAYT0WN P0L1CE DEPT B00K1NG SHEET WH1TF1ELD DAN4 O8/2l/l98B ll/l4/2O2O";
    expect(textLayerOf(ocr)).toEqual({ text: "", hasTextLayer: false, garbledText: true });
  });

  it("is the rule pdf.ts and core.ts offer", () => {
    expect(pdf.looksGarbled).toBe(looksGarbled);
    expect(pdf.MIN_TEXT_CHARS).toBe(MIN_TEXT_CHARS);
    expect(core.looksGarbled).toBe(looksGarbled);
    expect(core.textLayerOf).toBe(textLayerOf);
  });
});

/** A horizontal run: its text set from x in `size`-point type, each character `w` wide, on baseline y (measured down the page). */
function run(text: string, x: number, y: number, size = 10, w = size * 0.5) {
  return { chars: [...text].map((c, i) => ({ c, x0: x + i * w, x1: x + (i + 1) * w })), y, size, horizontal: true };
}

describe("a page's text in reading order", () => {
  it("puts an entry typed onto a form beside its label, though the PDF stores it last", () => {
    const runs = [run("Respectfully submitted", 340, 550), run("Date Signed", 450, 632), run("ORDER", 300, 665), run("11/30/2017", 342, 630)];
    expect(layoutText(runs)).toBe("Respectfully submitted\n11/30/2017 Date Signed\nORDER");
  });

  it("writes an entry into the blank it fills, not after the printed line", () => {
    const printed = run("A.D. 20          , and the same having been considered", 50, 710);
    const fill = run("17", 92, 709);
    expect(layoutText([printed, fill])).toBe("A.D. 20 17 , and the same having been considered");
  });

  it("keeps a typed entry whole where it runs over the printed label after it", () => {
    const printed = run("CASE NO.          COUNT NO.", 216, 40);
    const fill = run("18-DCR-0412", 263, 41);
    expect(layoutText([printed, fill, run("1", 360, 41)])).toBe("CASE NO. 18-DCR-0412 COUNT NO. 1");
  });

  it("drops the underscores of a blank, so the entry written over it reads cleanly", () => {
    expect(layoutText([run("Cause No. ____________", 260, 91), run("17-CC-0419", 320, 89)])).toBe("Cause No. 17-CC-0419");
  });

  it("orders lines down the page and keeps a raised suffix on its line", () => {
    const runs = [run("of Brazoria County, Texas", 345, 830), run("this the", 260, 680), run("30th", 304, 678), run("day of November", 330, 680)];
    expect(layoutText(runs)).toBe("this the 30th day of November\nof Brazoria County, Texas");
  });

  it("keeps a run set at an angle on its own line, in its own order", () => {
    const side = { chars: [...run("RECEIVED", 0, 0).chars], y: 300, size: 10, horizontal: false };
    expect(layoutText([run("ORDER OF DISMISSAL", 200, 100), side, run("SIGNED", 200, 500)])).toBe("ORDER OF DISMISSAL\nRECEIVED\nSIGNED");
  });
});
