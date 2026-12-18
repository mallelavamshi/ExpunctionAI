/** A pdf.js text item, as getTextContent() gives it: its string, where it sits (transform[4], transform[5]) and how wide it is. */
export type TextPiece = { str: string; transform: number[]; width?: number; height?: number; hasEOL?: boolean };

/**
 * A page's text from its pdf.js items, one line per baseline: items on the same baseline are
 * joined with a space (none when they touch, so a word split into pieces stays whole), and a new
 * line starts when the baseline moves by more than a fraction of the type size.
 */
export function joinLines(items: TextPiece[]): string {
  const lines: string[] = [];
  let line = "";
  let y: number | null = null;
  let end = 0;
  for (const it of items) {
    if (!it.str) continue;
    const [a = 0, b = 0, , , x = 0, top = 0] = it.transform;
    const size = Math.hypot(a, b) || it.height || 10;
    if (y === null || Math.abs(top - y) > Math.max(1, size * 0.3)) {
      if (y !== null) lines.push(line.trimEnd());
      line = it.str;
    } else {
      const touching = it.width !== undefined && x - end < size * 0.15;
      const spaced = /\s$/.test(line) || /^\s/.test(it.str);
      line += touching || spaced ? it.str : ` ${it.str}`;
    }
    y = top;
    end = x + (it.width ?? 0);
  }
  if (y !== null) lines.push(line.trimEnd());
  return lines.join("\n");
}
