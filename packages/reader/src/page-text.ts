/**
 * When a page's text layer is good enough to read as text, and when it must be read from its image.
 * No PDF library here: the browser (pdf.js, packages/web/src/upload) applies the same rules as
 * the Node reader (mupdf, pdf.ts).
 */

/** A page counts as scanned when its text layer has fewer visible characters than this. */
export const MIN_TEXT_CHARS = 40;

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

/** A page's text as the reader keeps it: the text when it is readable, otherwise nothing (the page is read from its image). */
export function textLayerOf(text: string): { text: string; hasTextLayer: boolean; garbledText?: true } {
  const garbled = looksGarbled(text);
  const hasTextLayer = text.replace(/\s/g, "").length >= MIN_TEXT_CHARS && !garbled;
  return { text: hasTextLayer ? text : "", hasTextLayer, ...(garbled ? { garbledText: true as const } : {}) };
}
