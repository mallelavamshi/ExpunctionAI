import { readFileSync } from "node:fs";
import { basename } from "node:path";
import * as mupdf from "mupdf";
import type { PageInput } from "./types.ts";

/** A page counts as scanned when its text layer has fewer visible characters than this. */
const MIN_TEXT_CHARS = 40;
/** Scans are rendered at 150 dpi in grayscale: legible for a vision model, small to send. */
const SCAN_SCALE = 150 / 72;

export function loadPdf(path: string): PageInput[] {
  const doc = mupdf.Document.openDocument(readFileSync(path), "application/pdf");
  const file = basename(path);
  const pages: PageInput[] = [];
  try {
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i);
      const text = page.toStructuredText("preserve-whitespace").asText();
      const hasTextLayer = text.replace(/\s/g, "").length >= MIN_TEXT_CHARS;
      const input: PageInput = { file, page: i + 1, text: hasTextLayer ? text : "", hasTextLayer };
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

export function pngDataUrl(png: Uint8Array): string {
  return "data:image/png;base64," + Buffer.from(png).toString("base64");
}
