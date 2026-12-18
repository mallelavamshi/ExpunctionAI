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

/** One character of a text run and where its left and right edges sit across the page. */
export type TextChar = { c: string; x0: number; x1: number };

/**
 * A run of text as a PDF library gives it (a mupdf line, a pdf.js item): its characters,
 * its baseline measured down from the top of the page, its type size, and whether it runs
 * left to right (false for text set sideways or at an angle).
 */
export type TextRun = { chars: TextChar[]; y: number; size: number; horizontal: boolean };

/** Characters that only draw a blank: whitespace and the underscores of a fill-in line. */
const BLANK = /[\s_]/;

/**
 * A page's text in reading order: line by line down the page, each line left to right.
 *
 * A filled-in form stores its entries after its printed text, so in the PDF's own order
 * "Date Signed" and "11/30/2017" are far apart, and a typed year lands at the page's end
 * instead of in the blank after "A.D. 20". Here every character is placed where it is drawn:
 * runs whose baselines are close share a line, the line's characters are sorted across the
 * page, and spaces come from the gaps between them. The model then reads each entry beside its
 * label, and quotes the page the way it looks, so the quote check finds it.
 */
export function layoutText(runs: TextRun[]): string {
  type Word = { text: string; x0: number; x1: number };
  type Line = { y: number; size: number; runs: TextRun[]; sorted: boolean };
  const lines: Line[] = [];
  for (const r of runs.filter((r) => r.horizontal).sort((a, b) => a.y - b.y)) {
    if (!r.chars.some((ch) => !BLANK.test(ch.c))) continue;
    const line = lines.find((l) => l.sorted && Math.abs(l.y - r.y) <= 0.4 * Math.max(l.size, r.size));
    if (line) {
      line.runs.push(r);
      line.size = Math.max(line.size, r.size);
    } else lines.push({ y: r.y, size: r.size, runs: [r], sorted: true });
  }
  // A run set sideways keeps its own line and its own order.
  for (const r of runs.filter((r) => !r.horizontal)) if (r.chars.some((ch) => !BLANK.test(ch.c))) lines.push({ y: r.y, size: r.size, runs: [r], sorted: false });
  lines.sort((a, b) => a.y - b.y);

  return lines
    .map((l) => {
      // Words, each kept whole: a typed entry that runs over the printed label beside it stays
      // readable. A blank, or a gap wider than letters leave, ends a word.
      const words: Word[] = [];
      for (const r of l.runs) {
        let word: Word | null = null;
        for (const ch of r.chars) {
          if (BLANK.test(ch.c)) {
            word = null;
            continue;
          }
          if (word && ch.x0 - word.x1 <= 0.15 * l.size) {
            word.text += ch.c;
            word.x1 = Math.max(word.x1, ch.x1);
          } else words.push((word = { text: ch.c, x0: ch.x0, x1: ch.x1 }));
        }
      }
      if (l.sorted) words.sort((a, b) => a.x0 - b.x0);
      let out = "";
      let end: number | null = null;
      for (const w of words) {
        // Words that touch are one word split across runs ("Ord" + "er"); any gap, or an overlap, is a space.
        const gap = end === null ? 0 : w.x0 - end;
        if (end !== null && (gap > 0.15 * l.size || gap < -0.1 * l.size)) out += " ";
        out += w.text;
        end = end === null ? w.x1 : Math.max(end, w.x1);
      }
      return out;
    })
    .join("\n");
}
