import { readFileSync } from "node:fs";
import { basename } from "node:path";
import * as mupdf from "mupdf";
import { layoutText, textLayerOf, type TextRun } from "./page-text.ts";
import type { PageInput } from "./types.ts";

export { layoutText, looksGarbled, MIN_TEXT_CHARS, textLayerOf } from "./page-text.ts";

/** Scans are rendered at 150 dpi in grayscale: legible for a vision model, small to send. */
const SCAN_SCALE = 150 / 72;

/** A page's text in reading order (see layoutText), and whether anything on it is drawn as an image. */
function readPage(page: mupdf.Page): { text: string; images: number } {
  const st = page.toStructuredText("preserve-whitespace,preserve-images");
  const runs: TextRun[] = [];
  let images = 0;
  let run: TextRun | null = null;
  let baselines: number[] = [];
  try {
    st.walk({
      onImageBlock: () => {
        images++;
      },
      beginLine: (_bbox, _wmode, dir) => {
        run = { chars: [], y: 0, size: 0, horizontal: dir[0] > 0 && Math.abs(dir[1]) <= 0.1 };
        baselines = [];
      },
      onChar: (c, origin, _font, size, quad) => {
        if (!run) return;
        run.chars.push({ c, x0: Math.min(quad[0], quad[4]), x1: Math.max(quad[2], quad[6]) });
        baselines.push(origin[1]);
        run.size = Math.max(run.size, size);
      },
      endLine: () => {
        if (run && run.chars.length) {
          const sorted = [...baselines].sort((a, b) => a - b);
          run.y = sorted[Math.floor(sorted.length / 2)]!;
          runs.push(run);
        }
        run = null;
      },
    });
  } finally {
    st.destroy();
  }
  return { text: layoutText(runs), images };
}

export function loadPdf(path: string): PageInput[] {
  const doc = mupdf.Document.openDocument(readFileSync(path), "application/pdf");
  const file = basename(path);
  const pages: PageInput[] = [];
  try {
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i);
      const { text, images } = readPage(page);
      const input: PageInput = { file, page: i + 1, ...textLayerOf(text) };
      // A typed page with signatures, handwriting or a stamp drawn as an image is read from both.
      if (input.hasTextLayer && images > 0) input.imageContent = true;
      if (!input.hasTextLayer || input.imageContent) {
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

/**
 * Where text sits on a PDF page: the boxes of the first of `texts` found there, each [x0, y0, x1, y1]
 * as shares of the page's width and height (one box per line the text runs over); null when none is.
 */
export function findOnPage(path: string, pageIndex: number, texts: string[]): [number, number, number, number][] | null {
  const doc = mupdf.Document.openDocument(readFileSync(path), "application/pdf");
  const page = doc.loadPage(pageIndex);
  const [bx0, by0, bx1, by1] = page.getBounds();
  const share = (n: number, from: number, size: number) => Math.round(((n - from) / size) * 10000) / 10000;
  for (const text of texts) {
    const hit = page.search(text, undefined)[0];
    if (!hit?.length) continue;
    return hit.map((q) => {
      const xs = [q[0], q[2], q[4], q[6]];
      const ys = [q[1], q[3], q[5], q[7]];
      return [share(Math.min(...xs), bx0, bx1 - bx0), share(Math.min(...ys), by0, by1 - by0), share(Math.max(...xs), bx0, bx1 - bx0), share(Math.max(...ys), by0, by1 - by0)];
    });
  }
  return null;
}
