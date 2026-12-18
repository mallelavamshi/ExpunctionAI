import { readFileSync } from "node:fs";
import { basename } from "node:path";
import * as mupdf from "mupdf";
import { textLayerOf } from "./page-text.ts";
import type { PageInput } from "./types.ts";

export { looksGarbled, MIN_TEXT_CHARS, textLayerOf } from "./page-text.ts";

/** Scans are rendered at 150 dpi in grayscale: legible for a vision model, small to send. */
const SCAN_SCALE = 150 / 72;

export function loadPdf(path: string): PageInput[] {
  const doc = mupdf.Document.openDocument(readFileSync(path), "application/pdf");
  const file = basename(path);
  const pages: PageInput[] = [];
  try {
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i);
      const input: PageInput = { file, page: i + 1, ...textLayerOf(page.toStructuredText("preserve-whitespace").asText()) };
      if (!input.hasTextLayer) {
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
