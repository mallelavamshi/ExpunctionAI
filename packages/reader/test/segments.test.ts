import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildSegments, startsNewDocument } from "../src/classify.ts";
import { loadPdf } from "../src/pdf.ts";
import type { DocType, PageInput } from "../src/types.ts";

const caption = (cause: string) => `CAUSE NO. ${cause}

THE STATE OF TEXAS          §   IN THE COUNTY CRIMINAL COURT AT LAW NO. 9
                            §
V.                          §   OF
                            §
MALIK OKAFOR                §   HARRIS COUNTY, TEXAS
`;

const typed = (file: string, page: number, text: string): PageInput => ({ file, page, text, hasTextLayer: true });
const scanned = (file: string, page: number): PageInput => ({ file, page, text: "", hasTextLayer: false });
const result = (docType: DocType, continues = false, confidence = 0.9) => ({ docType, continues, confidence, model: "test-model" });

describe("startsNewDocument", () => {
  it("is true for a cause-number caption at the top", () => {
    expect(startsNewDocument(caption("2389117") + "\nORDER OF DISMISSAL")).toBe(true);
    expect(startsNewDocument("Cause No. MD-0413-2019\n\nJUDGMENT")).toBe(true);
  });

  it("accepts lower-case captions", () => {
    expect(startsNewDocument("cause no. 18-331206\nthe state of texas")).toBe(true);
  });

  it("is true for Page 1 of N", () => {
    expect(startsNewDocument("DOCKET SHEET\nPage 1 of 1")).toBe(true);
    expect(startsNewDocument("CASE SUMMARY\n...\nPage 1 of 3")).toBe(true);
  });

  it("is false for a later page number, even with a caption", () => {
    expect(startsNewDocument(caption("2389117") + "\nPage 2 of 3")).toBe(false);
  });

  it("is false when the top says continued", () => {
    expect(startsNewDocument("CAUSE NO. 2389117\nCONDITIONS OF COMMUNITY SUPERVISION (CONTINUED)")).toBe(false);
    expect(startsNewDocument("CAUSE NO. 2389117\nORDER (cont.)")).toBe(false);
  });

  it("is false for plain body text or a cause number mentioned mid-sentence", () => {
    expect(startsNewDocument("The Defendant shall commit no offense against the laws of this State.")).toBe(false);
    expect(startsNewDocument("The Defendant was convicted in another case, Cause No. MD-0412-2019.")).toBe(false);
    expect(startsNewDocument("")).toBe(false);
  });
});

describe("buildSegments", () => {
  it("splits two same-type typed orders back to back, each with its own caption", () => {
    const pages = [
      typed("orders.pdf", 1, caption("2389117") + "\nORDER OF DISMISSAL\nThe cause is DISMISSED."),
      typed("orders.pdf", 2, caption("2389118") + "\nORDER OF DISMISSAL\nThe cause is DISMISSED."),
    ];
    const segments = buildSegments(pages, [result("dismissal_order"), result("dismissal_order", false, 0.8)]);
    expect(segments).toEqual([
      { file: "orders.pdf", docType: "dismissal_order", pages: [1], confidence: 0.9, model: "test-model" },
      { file: "orders.pdf", docType: "dismissal_order", pages: [2], confidence: 0.8, model: "test-model" },
    ]);
  });

  it("keeps a 2-page typed order together when page 2 has no caption", () => {
    const pages = [
      typed("order.pdf", 1, caption("2389117") + "\nORDER OF DISMISSAL"),
      typed("order.pdf", 2, "The motion is GRANTED.\n\nJudge Presiding"),
    ];
    const segments = buildSegments(pages, [result("dismissal_order", false, 0.95), result("dismissal_order", false, 0.7)]);
    expect(segments).toHaveLength(1);
    expect(segments[0]!.pages).toEqual([1, 2]);
    expect(segments[0]!.confidence).toBe(0.7);
  });

  it("merges a page marked Page 2 of 2 even though it repeats the caption", () => {
    const pages = [
      typed("order.pdf", 1, caption("2389117") + "\nORDER\nPage 1 of 2"),
      typed("order.pdf", 2, caption("2389117") + "\nSigned this day.\nPage 2 of 2"),
    ];
    const segments = buildSegments(pages, [result("dismissal_order"), result("dismissal_order")]);
    expect(segments).toHaveLength(1);
    expect(segments[0]!.pages).toEqual([1, 2]);
  });

  it("starts a new segment for a fresh caption even when the classifier says continues", () => {
    const pages = [
      typed("orders.pdf", 1, caption("2389117") + "\nORDER OF DISMISSAL"),
      typed("orders.pdf", 2, caption("2389118") + "\nORDER OF DISMISSAL"),
    ];
    const segments = buildSegments(pages, [result("dismissal_order"), result("dismissal_order", true)]);
    expect(segments.map((s) => s.pages)).toEqual([[1], [2]]);
  });

  it("merges scanned pages of the same type", () => {
    const pages = [scanned("booking.pdf", 1), scanned("booking.pdf", 2)];
    const segments = buildSegments(pages, [result("booking_sheet"), result("booking_sheet", false, 0.6)]);
    expect(segments).toEqual([{ file: "booking.pdf", docType: "booking_sheet", pages: [1, 2], confidence: 0.6, model: "test-model" }]);
  });

  it("merges a different-type page only when it continues, keeping the first type", () => {
    const pages = [
      typed("f.pdf", 1, caption("1") + "\nORDER OF DEFERRED ADJUDICATION"),
      typed("f.pdf", 2, "CONDITIONS OF COMMUNITY SUPERVISION"),
      typed("f.pdf", 3, caption("2") + "\nINFORMATION"),
    ];
    const segments = buildSegments(pages, [
      result("deferred_adjudication_order"),
      result("other", true),
      result("charging_instrument"),
    ]);
    expect(segments.map((s) => [s.docType, s.pages])).toEqual([
      ["deferred_adjudication_order", [1, 2]],
      ["charging_instrument", [3]],
    ]);
  });

  it("never merges pages of different files", () => {
    const pages = [
      typed("a.pdf", 1, "ORDER OF DISMISSAL"),
      typed("b.pdf", 1, "The motion is GRANTED."),
      scanned("c.pdf", 1),
      scanned("d.pdf", 1),
    ];
    const segments = buildSegments(pages, [
      result("dismissal_order"),
      result("dismissal_order", true),
      result("booking_sheet"),
      result("booking_sheet", true),
    ]);
    expect(segments.map((s) => s.file)).toEqual(["a.pdf", "b.pdf", "c.pdf", "d.pdf"]);
  });

  it("keeps the real 2-page deferred adjudication order as one segment", () => {
    const path = fileURLToPath(new URL("../../../fixtures/cases/ferreira-sam/order-of-deferred-adjudication.pdf", import.meta.url));
    const pages = loadPdf(path);
    expect(pages).toHaveLength(2);
    expect(pages.every((p) => p.hasTextLayer)).toBe(true);
    expect(startsNewDocument(pages[0]!.text)).toBe(true);
    expect(startsNewDocument(pages[1]!.text)).toBe(false);
    const segments = buildSegments(pages, pages.map(() => result("deferred_adjudication_order")));
    expect(segments).toHaveLength(1);
    expect(segments[0]!.pages).toEqual([1, 2]);
  });
});
