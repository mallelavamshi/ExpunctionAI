import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { checkChosen, checkPageCount, safeFileName, sniffKind, UPLOAD_LIMITS } from "../server/upload-rules.ts";
import { joinLines, type TextPiece } from "../src/upload/lines.ts";
import { grayPng, toGray } from "../src/upload/png.ts";

const MB = 1024 * 1024;
const bytes = (s: string) => new TextEncoder().encode(s);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

/** A pdf.js text item: its string at (x, y), `width` wide, in a `size`-point font. */
const at = (str: string, x: number, y: number, width = str.length * 5, size = 10): TextPiece => ({ str, transform: [size, 0, 0, size, x, y], width, height: size });

describe("joining pdf.js text items into lines", () => {
  it("joins items on one baseline with spaces and starts a new line when y changes", () => {
    const items = [at("CAUSE NO.", 72, 700), at("17-CC-0419", 140, 700), at("THE STATE OF TEXAS", 72, 686), at("v.", 72, 672), at("DEVON MCALLISTER", 90, 672)];
    expect(joinLines(items)).toBe("CAUSE NO. 17-CC-0419\nTHE STATE OF TEXAS\nv. DEVON MCALLISTER");
  });

  it("keeps a word split into touching pieces whole, and tolerates a small baseline wobble", () => {
    const items = [at("Ord", 72, 500, 15), at("er of Dismissal", 87, 500.4), at("signed", 72, 480)];
    expect(joinLines(items)).toBe("Order of Dismissal\nsigned");
  });

  it("puts an entry typed onto a form beside its label and into its blank, though pdf.js lists it last", () => {
    const items = [at("Date Signed", 450, 160), at("A.D. 20", 50, 120, 35), at(", and the same", 120, 120), at("11/30/2017", 342, 161), at("17", 92, 121, 10)];
    expect(joinLines(items)).toBe("11/30/2017 Date Signed\nA.D. 20 17 , and the same");
  });

  it("skips empty items and doesn't double spaces an item already carries", () => {
    const items = [at("Judge ", 72, 300, 30), at("", 102, 300, 0), at("Presiding", 105, 300), { str: "", transform: [10, 0, 0, 10, 0, 0], width: 0, height: 0, hasEOL: true }];
    expect(joinLines(items)).toBe("Judge Presiding");
  });
});

describe("telling files apart by their first bytes", () => {
  it("refuses a .pdf that holds HTML", () => {
    expect(sniffKind(bytes("<!DOCTYPE html><html><body>%PDF-1.7</body></html>"))).toBeNull();
  });

  it("takes a JPEG named .png as a JPEG, and names it .jpg", () => {
    expect(sniffKind(JPEG)).toBe("jpeg");
    expect(safeFileName("IMG_2041.PNG", "jpeg", new Set())).toBe("img_2041.jpg");
  });

  it("knows PDFs and PNGs", () => {
    expect(sniffKind(bytes("%PDF-1.4\n%âãÏÓ\n1 0 obj"))).toBe("pdf");
    expect(sniffKind(PNG)).toBe("png");
    expect(sniffKind(new Uint8Array(0))).toBeNull();
  });

  it("gives every file a plain, unique name", () => {
    const taken = new Set<string>();
    expect(safeFileName("Order of Dismissal (signed).pdf", "pdf", taken)).toBe("order-of-dismissal-signed.pdf");
    expect(safeFileName("order of dismissal signed.PDF", "pdf", taken)).toBe("order-of-dismissal-signed-2.pdf");
    expect(safeFileName("Фото.jpeg", "jpeg", taken)).toBe("file.jpg");
  });
});

describe("upload limits", () => {
  const file = (name: string, size = 100_000) => ({ name, size });

  it("refuses 21 files", () => {
    const files = Array.from({ length: 21 }, (_, i) => file(`p${i}.pdf`));
    expect(checkChosen(files)).toMatch(/21 files.*at most 20/);
    expect(checkChosen(files.slice(0, 20))).toBeNull();
  });

  it("refuses a 16 MB file, naming it", () => {
    expect(checkChosen([file("scan.pdf", 16 * MB)])).toMatch(/scan\.pdf is 16\.0 MB.*at most 15 MB/);
  });

  it("refuses more than 40 MB together", () => {
    expect(checkChosen([file("a.pdf", 14 * MB), file("b.pdf", 14 * MB), file("c.pdf", 14 * MB)])).toMatch(/42\.0 MB.*at most 40 MB/);
  });

  it("refuses 61 pages with the message", () => {
    expect(checkPageCount(61)).toBe("These files have 61 pages; at most 60 can be read at once. Remove some files and try again.");
    expect(checkPageCount(UPLOAD_LIMITS.pages)).toBeNull();
  });
});

describe("grayscale PNG", () => {
  it("turns RGBA into gray by luminance", () => {
    expect([...toGray(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]))]).toEqual([255, 0, 76]);
  });

  it("writes an 8-bit grayscale PNG whose pixels read back", async () => {
    const png = await grayPng(new Uint8Array([0, 128, 255, 64, 32, 16]), 3, 2);
    expect([...png.slice(0, 8)]).toEqual([...PNG.slice(0, 8)]);
    const view = new DataView(png.buffer, png.byteOffset);
    expect(new TextDecoder().decode(png.slice(12, 16))).toBe("IHDR");
    expect([view.getUint32(16), view.getUint32(20), png[24], png[25]]).toEqual([3, 2, 8, 0]);
    const idatLen = view.getUint32(33);
    expect(new TextDecoder().decode(png.slice(37, 41))).toBe("IDAT");
    const raw = inflateSync(png.slice(41, 41 + idatLen));
    expect([...raw]).toEqual([0, 0, 128, 255, 0, 64, 32, 16]);
    expect(new TextDecoder().decode(png.slice(-8, -4))).toBe("IEND");
  });
});
