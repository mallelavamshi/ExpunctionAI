import { layoutText, type TextRun } from "@expunction/reader/page-text";

/** A pdf.js text item, as getTextContent() gives it: its string, where it sits (transform[4], transform[5]) and how wide it is. */
export type TextPiece = { str: string; transform: number[]; width?: number; height?: number; hasEOL?: boolean };

/**
 * pdf.js items as the reader's text runs. pdf.js gives a run's start and width, not each
 * character's, so its characters share the width evenly; the baseline is turned to count down
 * the page, as the reader's runs do.
 */
export function runsOf(items: TextPiece[]): TextRun[] {
  return items
    .filter((it) => it.str)
    .map((it) => {
      const [a = 0, b = 0, , , x = 0, baseline = 0] = it.transform;
      const size = Math.hypot(a, b) || it.height || 10;
      const chars = [...it.str];
      const w = (it.width ?? chars.length * size * 0.5) / chars.length;
      return {
        chars: chars.map((c, i) => ({ c, x0: x + i * w, x1: x + (i + 1) * w })),
        y: -baseline,
        size,
        horizontal: a > 0 && Math.abs(b) <= 0.1 * a,
      };
    });
}

/**
 * A page's text from its pdf.js items, in reading order: the reader's own rule (layoutText), so an
 * entry typed onto a form reads beside its label in an upload exactly as in the sample firm's files.
 */
export function joinLines(items: TextPiece[]): string {
  return layoutText(runsOf(items));
}
