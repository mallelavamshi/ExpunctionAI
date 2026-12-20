// Pure helpers for the landing page: dates, model names, the result and
// where a quote sits on the page. No imports beyond types, so they test directly.

/** The reader's real output for the hero file, `seed/hero.json`. */
export type HeroFact = {
  field: string;
  value: string;
  quote: string;
  page: number;
  verification: string;
};

export type Hero = {
  caseId: string;
  seconds: number;
  calls: number;
  models: Record<string, number>;
  file: string;
  text: string;
  facts: HeroFact[];
  /** Where each fact's words sit on the page image, as fractions of its width and height: [x0, y0, x1, y1]. */
  image: { width: number; height: number };
  marks: { field: string; rects: [number, number, number, number][] }[];
  /** `unconfirmed`: how many facts the result waits on a lawyer to confirm. */
  result: { status: string; remedy: string; eligibleOn: string; cite: string; title: string; unconfirmed: number };
};

// ---------- dates ----------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DAY_MS = 86_400_000;

const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];
const utc = (iso: string) => {
  const [y, m, d] = parts(iso);
  return Date.UTC(y, m - 1, d);
};

/** "2016-05-10" → "May 10, 2016". */
export function fmtDate(iso: string): string {
  const [y, m, d] = parts(iso);
  return `${MONTHS_LONG[m - 1]} ${d}, ${y}`;
}

/** "2026-12-17" → "Dec 17". */
export function fmtMonthDay(iso: string): string {
  const [, m, d] = parts(iso);
  return `${MONTHS[m - 1]} ${d}`;
}

export function addDay(iso: string, n: number): string {
  return new Date(utc(iso) + n * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / DAY_MS);
}

// ---------- the result ----------

/** "Acquitted by a jury" when the judgment says jury, "Acquitted" when it doesn't. */
export function dispositionLabel(value: string, text: string): string {
  const label = value.toLowerCase() === "acquitted" && /\bjury\b/i.test(text) ? "acquitted by a jury" : value.toLowerCase();
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** The article part of a citation, "Tex. Code Crim. Proc. art. 55A.002" → "art. 55A.002". */
export function shortCite(cite: string): string {
  return cite.match(/art\.\s*[\w.]+/)?.[0] ?? cite;
}

// ---------- where a quote sits on the page ----------

/**
 * What to look for on the page to mark a fact, best first: the quote itself, then the part after
 * its printed label ("Charged Offense: ASSAULT…" → "ASSAULT…"), where a form prints the label and
 * the entry apart, then the value as the reader wrote it.
 */
export function searchTexts(quote: string, value: string): string[] {
  const afterLabel = quote.includes(": ") ? quote.slice(quote.lastIndexOf(": ") + 2).trim() : "";
  return [...new Set([quote.trim(), afterLabel, value.trim()].filter(Boolean))];
}
