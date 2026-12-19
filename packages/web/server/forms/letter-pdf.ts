/** Draws one of the firm's letters (letters.ts) as letter-size pages on the firm's letterhead. */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { longDate, type Letter } from "./letters.ts";

const [W, H, M] = [612, 792, 72];
const INK = rgb(0.1, 0.1, 0.1);
const MUTED = rgb(0.4, 0.4, 0.4);

/** Keeps the characters the standard fonts can write; the rest (rare in names and addresses) are dropped, not fatal. */
function encodable(font: PDFFont, text: string): string {
  let out = "";
  for (const ch of text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')) {
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      // not in WinAnsi
    }
  }
  return out;
}

function wrap(font: PDFFont, size: number, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(next, size) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export async function drawLetter(doc: PDFDocument, letter: Letter): Promise<void> {
  const body = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const size = 11.5;
  const lead = 15;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;

  const footer = (p: PDFPage) => {
    const text = "Draft for attorney review";
    p.drawText(text, { x: W - M - body.widthOfTextAtSize(text, 8), y: 36, size: 8, font: body, color: MUTED });
  };
  const line = (text: string, opts: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; x?: number } = {}) => {
    if (y < M + lead) {
      footer(page);
      page = doc.addPage([W, H]);
      y = H - M;
    }
    const f = opts.font ?? body;
    page.drawText(encodable(f, text), { x: opts.x ?? M, y, size: opts.size ?? size, font: f, color: opts.color ?? INK });
    y -= lead;
  };
  const paragraph = (text: string, font: PDFFont = body) => {
    for (const l of wrap(font, size, encodable(font, text), W - 2 * M)) line(l, { font });
    y -= lead / 2;
  };

  // Letterhead: the firm, centred, over a rule.
  const f = letter.firm;
  const centre = (text: string, font: PDFFont, s: number, color = INK) => {
    const t = encodable(font, text);
    page.drawText(t, { x: (W - font.widthOfTextAtSize(t, s)) / 2, y, size: s, font, color });
    y -= s + 4;
  };
  centre(f.name, bold, 15);
  centre(f.address, body, 9.5, MUTED);
  centre(`${f.phone}  |  ${f.email}`, body, 9.5, MUTED);
  page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, thickness: 0.6, color: MUTED });
  y -= lead * 1.5;

  line(longDate(letter.date));
  y -= lead / 2;
  for (const l of letter.to) for (const w of wrap(body, size, encodable(body, l), W - 2 * M)) line(w);
  y -= lead / 2;
  paragraph(letter.re, bold);
  const [salutation, ...rest] = letter.lines;
  const signOff = rest.length >= 2 ? rest.slice(-2) : [];
  const paras = rest.length >= 2 ? rest.slice(0, -2) : rest;
  if (salutation) paragraph(salutation);
  for (const p of paras) paragraph(p);
  if (signOff.length) {
    line(signOff[0]!);
    y -= lead * 2;
    for (const l of signOff[1]!.split("\n")) line(l);
  }
  if (letter.enclosures.length) {
    y -= lead / 2;
    line("Enclosures:");
    for (const e of letter.enclosures) for (const [i, l] of wrap(body, size, encodable(body, e), W - 2 * M - 14).entries()) line(i === 0 ? `-  ${l}` : `   ${l}`, { x: M + 6 });
  }
  footer(page);
}

/** One letter as its own PDF. */
export async function letterPdf(letter: Letter): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(letter.title);
  doc.setProducer(letter.firm.name);
  await drawLetter(doc, letter);
  return doc.save();
}
