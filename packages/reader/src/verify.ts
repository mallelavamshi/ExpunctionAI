import { fieldKind } from "./fields.ts";
import type { Fact, PageInput, Verification } from "./types.ts";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", sect: "§" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Lowercase, entity-free, one space between words, plain quotes and dashes. */
export function normalizeText(s: string): string {
  return decodeEntities(s)
    .normalize("NFKC")
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/[\u00ad‐-―−]/g, "-")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Where a quote sits on a page: whole, in pieces (table rows, captions), or not at all. */
export function findQuote(quote: string, pageText: string): "exact" | "parts" | "none" {
  // A caption's columns are divided by section marks; a quote may run down one column across them.
  // A typeset page breaks a long word at a line end with a soft hyphen ("De\u00ad\nfendant's"): the
  // quote may stop at the break ("the De-") or join the word back ("the Defendant's").
  const page = normalizeText(pageText.replace(/§/g, " "));
  const joined = pageText.includes("\u00ad") ? normalizeText(pageText.replace(/§/g, " ").replace(/\u00ad\s*/g, "")) : page;
  const q = normalizeText(quote.replace(/§/g, " "));
  if (!q) return "none";
  if (page.includes(q) || joined.includes(q)) return "exact";
  const parts = decodeEntities(quote)
    .split(/\s{2,}|\n|\t|:|§/)
    .map(normalizeText)
    .filter((p) => p.length >= 2);
  if (parts.length >= 2 && parts.every((p) => page.includes(p))) return "parts";
  return "none";
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += y <= 40 ? 2000 : 1900;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function monthIndex(word: string): number {
  const w = word.toLowerCase().replace(/\.$/, "");
  const i = MONTHS.findIndex((m) => m === w || (w.length >= 3 && m.startsWith(w)));
  return i + 1;
}

/** Every date written in the text, as YYYY-MM-DD. */
export function datesIn(text: string): string[] {
  // A form's "A.D. 20__" with the year's last two digits typed into the blank: "A.D. 20 17".
  const s = normalizeText(text).replace(/\b(a\.?\s?d\.?\s*)(19|20) (\d{2})\b/g, "$1$2$3");
  const out = new Set<string>();
  const add = (v: string | null) => v && out.add(v);
  for (const m of s.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)) add(iso(+m[1]!, +m[2]!, +m[3]!));
  for (const m of s.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/g)) add(iso(+m[3]!, +m[1]!, +m[2]!));
  // The DPS CR-43 writes dates as YYYYMMDD: "DATE OF ARREST (DOA) 20230305".
  for (const m of s.matchAll(/\b(19\d{2}|20\d{2})(\d{2})(\d{2})\b/g)) add(iso(+m[1]!, +m[2]!, +m[3]!));
  const mon = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
  const year = "\\s*,?\\s*(?:a\\.?\\s?d\\.?\\s*)?(\\d{4})\\b";
  for (const m of s.matchAll(new RegExp(`\\b${mon}\\s+(\\d{1,2})(?:st|nd|rd|th)?${year}`, "g"))) add(iso(+m[3]!, monthIndex(m[1]!), +m[2]!));
  for (const m of s.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:day\\s+of\\s+)?${mon}${year}`, "g"))) add(iso(+m[3]!, monthIndex(m[2]!), +m[1]!));
  return [...out];
}

const LEVEL_PATTERNS: Record<string, RegExp> = {
  capital: /capital/,
  felony_1: /first[- ]degree|\bf1\b|1st degree/,
  felony_2: /second[- ]degree|\bf2\b|2nd degree/,
  felony_3: /third[- ]degree|\bf3\b|3rd degree/,
  state_jail: /state jail|\bsjf\b/,
  class_a: /class a\b|\bma\b/,
  class_b: /class b\b|\bmb\b/,
  class_c: /class c\b|\bmc\b/,
};

/**
 * A checkbox form (the DPS CR-43) prints the choices, then the code written in:
 * "MISDEMEANOR (A, B or C) B", "FELONY (X,1,2,3 or S) S". Read once the printed choices are gone.
 */
const WRITTEN_LEVEL: Record<string, RegExp> = {
  capital: /felony\s+x(?![a-z0-9])/,
  felony_1: /felony\s+1(?![a-z0-9])/,
  felony_2: /felony\s+2(?![a-z0-9])/,
  felony_3: /felony\s+3(?![a-z0-9])/,
  state_jail: /felony\s+s(?![a-z0-9])/,
  class_a: /misdemeanor\s+a(?![a-z0-9])/,
  class_b: /misdemeanor\s+b(?![a-z0-9])/,
  class_c: /misdemeanor\s+c(?![a-z0-9])/,
};

const DISPOSITION_PATTERNS: Record<string, RegExp> = {
  dismissed: /dismiss/,
  acquitted: /acquit|not guilty/,
  convicted: /guilty|convict/,
  deferred_adjudication: /defer/,
  discharged: /discharg/,
  no_billed: /no[- ]?bill/,
  // "no complaint will be filed", "no charges were filed", "no charge filed"
  not_filed: /declin|refus|reject|not (be )?filed|\bno (charges?|complaints?|information|indictments?) (\w+ ){0,2}filed/,
  pending: /pending/,
  other: /./,
};

function tokens(s: string): string[] {
  return normalizeText(s)
    .split(/[^a-z0-9$<>=.]+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter((t) => t.length >= 2);
}

const SEX_CODE = (s: string): string | null => {
  const v = s.trim().toLowerCase();
  return v === "f" || v === "female" ? "female" : v === "m" || v === "male" ? "male" : null;
};

/** Runs of digits with their internal spaces and dashes, e.g. "TX 99418823" → ["99418823"]. */
function digitRuns(s: string): string[] {
  return (s.match(/\d[\d\s-]*\d|\d/g) ?? []).map((r) => r.replace(/\D/g, ""));
}

/** Does the quote actually back the value? */
export function valueSupported(field: string, value: string, quote: string): boolean {
  const q = normalizeText(quote);
  const v = normalizeText(value);
  if (!v) return false;
  if (field === "sex") {
    const sex = SEX_CODE(v);
    if (sex === "female") return /\b(f|female)\b/.test(q);
    if (sex === "male") return /\b(m|male)\b/.test(q);
    return false;
  }
  if (field === "ssn" || field === "dl_number") {
    const want = value.replace(/\D/g, "");
    return !!want && digitRuns(quote).includes(want);
  }
  // A DPS tracking incident number is 10 digits, sometimes with a charge suffix (A001); the State ID
  // printed beside it on court captions is 8. Anything else is the wrong number.
  if (field === "trn") {
    const want = value.replace(/[\s-]/g, "").toUpperCase();
    return /^\d{10}([A-Z]\d{3})?$/.test(want) && quote.replace(/[\s-]/g, "").toUpperCase().includes(want);
  }
  if (field === "sid") {
    const want = value.replace(/[\s-]/g, "").toUpperCase().replace(/^TX/, "");
    return /^\d{8}$/.test(want) && digitRuns(quote).includes(want);
  }
  // A judge's name is taken only where the page shows them as the judge, not the clerk or a lawyer.
  if (field === "judge") {
    const t = tokens(value).filter((x) => x !== "hon");
    return t.length > 0 && t.every((x) => q.includes(x)) && /\b(hon|honorable|judge|presiding|magistrate|judicial)\b/.test(q);
  }
  switch (fieldKind(field)) {
    case "date": {
      const want = datesIn(value)[0];
      return !!want && datesIn(quote).includes(want);
    }
    case "level": {
      if (LEVEL_PATTERNS[v]?.test(q)) return true;
      const written = q.replace(/\([^)]*\bor\b[^)]*\)/g, " ").replace(/\s+/g, " ");
      return WRITTEN_LEVEL[v]?.test(written) ?? false;
    }
    case "disposition":
      return DISPOSITION_PATTERNS[v]?.test(q) ?? false;
    case "name": {
      const t = tokens(value);
      return t.length > 0 && t.every((x) => q.includes(x));
    }
    default: {
      if (q.includes(v)) return true;
      const t = tokens(value);
      if (!t.length) return false;
      const hit = t.filter((x) => q.includes(x)).length;
      return hit / t.length >= 0.6;
    }
  }
}

/**
 * The one outcome code the quote supports, when exactly one does. A model sometimes quotes
 * "declined to file charges" and still picks no_billed; the quote is the evidence, so the code
 * follows the quote, with a note saying so.
 */
/** No-billed by a grand jury, or never filed: either way the State did not prosecute. */
const NOT_PROSECUTED = new Set(["no_billed", "not_filed"]);

function onlyDisposition(field: string, quote: string): string | null {
  if (fieldKind(field) !== "disposition") return null;
  const q = normalizeText(quote);
  const hits = Object.keys(DISPOSITION_PATTERNS).filter((k) => k !== "other" && DISPOSITION_PATTERNS[k]!.test(q));
  return hits.length === 1 ? hits[0]! : null;
}

export function verifyFact(
  fact: Pick<Fact, "field" | "value" | "quote"> & Pick<Partial<Fact>, "legibility">,
  page: PageInput | undefined,
): { verification: Verification; note?: string; value?: string } {
  if (!page) return { verification: "quote_not_found", note: "page number is not in this document" };
  if (fact.legibility === "illegible") return { verification: "illegible", note: "couldn't be read; type it from the page" };
  const unsure = fact.legibility === "unsure";
  const result = verifyReadable(fact, page);
  // A partly legible reading is never verified: the lawyer confirms it like a scan.
  if (unsure && result.verification === "verified") {
    const note = [result.note, "partly legible; confirm against the page"].filter(Boolean).join("; ");
    return { verification: "needs_confirmation", note, ...(result.value !== undefined ? { value: result.value } : {}) };
  }
  return result;
}

/** A fact read from a page image: confirmed by the lawyer, and only if its own quote backs it. */
function readFromImage(fact: Pick<Fact, "field" | "value" | "quote">, how: string): { verification: Verification; note?: string; value?: string } {
  if (!valueSupported(fact.field, fact.value, fact.quote)) {
    const fixed = onlyDisposition(fact.field, fact.quote);
    if (fixed) return { verification: "needs_confirmation", value: fixed, note: `${how} as ${fact.value}; the quote says ${fixed}; confirm against the page` };
    return { verification: "value_mismatch", note: `${how}; the quote does not show this value` };
  }
  return { verification: "needs_confirmation", note: `${how}; confirm against the page` };
}

function verifyReadable(
  fact: Pick<Fact, "field" | "value" | "quote">,
  page: PageInput,
): { verification: Verification; note?: string; value?: string } {
  // A scan has no text to find the quote in, but the model's own quote must still back its value.
  if (!page.hasTextLayer) return readFromImage(fact, "read from a scan");
  const where = findQuote(fact.quote, page.text);
  // On a typed page with a signature, handwriting or a stamp drawn on it, a quote the text layer
  // lacks was read from that image: the lawyer confirms it, as for a scan.
  if (where === "none" && page.imageContent) return readFromImage(fact, "read from handwriting, a signature or a stamp on the page image");
  if (where === "none") return { verification: "quote_not_found", note: "quote is not on the page" };
  const pieces = where === "parts" ? "quote found in pieces on the page" : null;
  if (!valueSupported(fact.field, fact.value, fact.quote)) {
    const fixed = onlyDisposition(fact.field, fact.quote);
    if (fixed) {
      const note = [`read as ${fact.value}; the quote says ${fixed}`, pieces].filter(Boolean).join("; ");
      // Between the two ways the State declines to prosecute, the quote settles it. Any other
      // change of outcome (a conviction read off a stray "refused") waits for the lawyer.
      if (NOT_PROSECUTED.has(fact.value) && NOT_PROSECUTED.has(fixed)) return { verification: "verified", value: fixed, note };
      return { verification: "needs_confirmation", value: fixed, note: `${note}; confirm against the page` };
    }
    return { verification: "value_mismatch", note: "quote does not show this value" };
  }
  return { verification: "verified", ...(pieces ? { note: pieces } : {}) };
}
