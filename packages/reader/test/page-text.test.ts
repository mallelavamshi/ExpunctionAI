import { describe, expect, it } from "vitest";
import * as core from "../src/core.ts";
import * as pdf from "../src/pdf.ts";
import { looksGarbled, MIN_TEXT_CHARS, textLayerOf } from "../src/page-text.ts";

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
