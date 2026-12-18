import { readFileSync } from "node:fs";
import { basename } from "node:path";
import * as mupdf from "mupdf";
import type { PageInput } from "./types.ts";

/** A page counts as scanned when its text layer has fewer visible characters than this. */
const MIN_TEXT_CHARS = 40;
/** Scans are rendered at 150 dpi in grayscale: legible for a vision model, small to send. */
const SCAN_SCALE = 150 / 72;

/** A digit inside a word ("P0L1CE") or a letter inside a number ("2O2O", "ll/l4"): the marks of bad OCR. */
const OCR_SLIP = /[A-Za-z][0-9][A-Za-z]|[0-9][lIO][0-9]|[0-9][lIO][/.-]|[/.-][lIO][0-9]|^[lIO][0-9]|[0-9][lIO]$/;

/**
 * True when a page's text layer is a bad OCR of a scan: many words with digits for letters
 * or letters for digits. Such a page is read from its image instead, and its facts are
 * confirmed by the lawyer like any scan, because the text can't prove them.
 */
export function looksGarbled(text: string): boolean {
  const words = text.split(/\s+/).filter((w) => w.length >= 3);
  const slips = words.filter((w) => OCR_SLIP.test(w.replace(/^[^\w/.-]+|[^\w/.-]+$/g, ""))).length;
  return slips >= 4 && slips / words.length >= 0.1;
}

export function loadPdf(path: string): PageInput[] {
  const doc = mupdf.Document.openDocument(readFileSync(path), "application/pdf");
  const file = basename(path);
  const pages: PageInput[] = [];
  try {
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i);
      const text = page.toStructuredText("preserve-whitespace").asText();
      const garbled = looksGarbled(text);
      const hasTextLayer = text.replace(/\s/g, "").length >= MIN_TEXT_CHARS && !garbled;
      const input: PageInput = { file, page: i + 1, text: hasTextLayer ? text : "", hasTextLayer, ...(garbled ? { garbledText: true } : {}) };
      if (!hasTextLayer) {
        const pix = page.toPixmap(mupdf.Matrix.scale(SCAN_SCALE, SCAN_SCALE), mupdf.ColorSpace.DeviceGray, false, true);
        input.png = pix.asPNG();
        pix.destroy();
      }
      page.destroy();
      pages.push(input);
    }
  } finally {
    doc.destroy();
  }
  return pages;
}

export { pngDataUrl } from "./png.ts";

const IMAGE_MAGIC: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };

/** A case folder may hold PDFs and phone photos/scans (JPG, PNG). */
export function isImageFile(file: string): boolean {
  return /\.(jpe?g|png)$/i.test(file);
}

export function isCaseFile(file: string): boolean {
  return /\.pdf$/i.test(file) || isImageFile(file);
}

/** A JPG or PNG is a one-page scan: no text layer, rendered as PNG for the vision model. */
export function loadImage(path: string): PageInput[] {
  const ext = path.split(".").pop()?.toLowerCase() ?? "png";
  const doc = mupdf.Document.openDocument(readFileSync(path), IMAGE_MAGIC[ext] ?? "image/png");
  try {
    if (doc.countPages() < 1) return [];
    const page = doc.loadPage(0);
    try {
      const [x0, y0, x1, y1] = page.getBounds();
      const longest = Math.max(x1 - x0, y1 - y0);
      const scale = longest > 1600 ? 1600 / longest : 1;
      const pix = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceGray, false, true);
      const png = pix.asPNG();
      pix.destroy();
      return [{ file: basename(path), page: 1, text: "", hasTextLayer: false, png }];
    } finally {
      page.destroy();
    }
  } finally {
    doc.destroy();
  }
}

/** Load one case-folder file: a PDF's pages, or an image as one scanned page. */
export function loadCaseFile(path: string): PageInput[] {
  return isImageFile(path) ? loadImage(path) : loadPdf(path);
}
