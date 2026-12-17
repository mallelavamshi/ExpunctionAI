// Pure helpers for the landing page: dates, model names, the court paper and
// quote highlighting. No imports beyond types, so they test directly.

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
  result: { status: string; remedy: string; eligibleOn: string; cite: string; title: string };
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

// ---------- model names ----------

const BRANDS: Record<string, string> = {
  deepseek: "DeepSeek",
  glm: "GLM",
  qwen: "Qwen",
  kimi: "Kimi",
  llama: "Llama",
  mistral: "Mistral",
  "gpt-oss": "GPT-OSS",
  claude: "Claude",
  opus: "Opus",
  sonnet: "Sonnet",
  haiku: "Haiku",
  anthropic: "Anthropic",
};

/** Tokens rendered after a comma, in lowercase, like "ultrafast" → ", ultra-fast". */
const QUALIFIERS: Record<string, string> = { ultrafast: "ultra-fast" };

function labelToken(token: string): string {
  const brand = BRANDS[token];
  if (brand) return brand;
  for (const [id, name] of Object.entries(BRANDS)) {
    if (token.startsWith(id) && /^\d+$/.test(token.slice(id.length))) return name + token.slice(id.length);
  }
  return token
    .replace(/(\d)p(\d)/g, "$1.$2") // "v4p1" → "V4.1", "5p3" → "5.3"
    .replace(/(^|[0-9])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase()); // "k2" → "K2", "480b" → "480B"
}

/** "deepseek-v4p1-flash-1214-ultrafast" → "DeepSeek V4.1 Flash, ultra-fast". */
export function modelLabel(id: string): string {
  const main: string[] = [];
  const extra: string[] = [];
  for (const token of id.split("-")) {
    if (/^\d{4}$/.test(token)) continue; // the date segment
    if (QUALIFIERS[token]) extra.push(QUALIFIERS[token]);
    else main.push(labelToken(token));
  }
  return extra.length ? `${main.join(" ")}, ${extra.join("-")}` : main.join(" ");
}

// ---------- the court paper ----------

export type Paper = {
  causeNo: string;
  /** "THE STATE OF TEXAS", "V.", "MARCUS BELL". */
  left: string[];
  /** "IN THE COUNTY COURT AT LAW NO. 3", "OF", "MONTGOMERY COUNTY, TEXAS". */
  right: string[];
  title: string;
  paragraphs: string[];
  signed: string | null;
  judge: string | null;
};

/** Split the judgment's page text into its caption, body paragraphs and signature. */
export function parsePaper(text: string): Paper {
  const blocks: string[][] = [];
  let current: string[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (current.length) blocks.push(current);
      current = [];
    } else current.push(trimmed);
  }
  if (current.length) blocks.push(current);
  const flat = (lines: string[]) => lines.join(" ");

  const paper: Paper = { causeNo: "", left: [], right: [], title: "", paragraphs: [], signed: null, judge: null };
  for (const block of blocks) {
    if (!paper.causeNo) {
      paper.causeNo = flat(block);
      continue;
    }
    if (!paper.title && !paper.left.length) {
      // The caption: content lines alternate between the two § columns.
      const lines = block.filter((l) => l !== "§");
      for (const [i, line] of lines.entries()) (i % 2 === 0 ? paper.left : paper.right).push(line);
      continue;
    }
    if (!paper.title) {
      paper.title = flat(block);
      continue;
    }
    if (/^SIGNED\b/i.test(block[0] ?? "")) {
      paper.signed = flat(block);
      continue;
    }
    if (paper.signed && !paper.judge) {
      paper.judge = flat(block);
      continue;
    }
    if (/FICTIONAL TEST DOCUMENT/i.test(block[0] ?? "")) continue;
    paper.paragraphs.push(flat(block));
  }
  return paper;
}

/** "Acquitted by a jury" when the judgment says jury, "Acquitted" when it doesn't. */
export function dispositionLabel(value: string, text: string): string {
  const label = value.toLowerCase() === "acquitted" && /\bjury\b/i.test(text) ? "acquitted by a jury" : value.toLowerCase();
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** The article part of a citation, "Tex. Code Crim. Proc. art. 55A.002" → "art. 55A.002". */
export function shortCite(cite: string): string {
  return cite.match(/art\.\s*[\w.]+/)?.[0] ?? cite;
}

// ---------- quote highlighting ----------

/** A quote as a matcher: case-insensitive, whitespace runs match any whitespace. */
export function quoteRegex(quote: string): RegExp {
  const pattern = quote
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
  return new RegExp(pattern, "gi");
}

/** One highlighted span of `text`. */
export type MarkPart = { hit: string; fact: number };

/** Splits `text` into plain runs and the spans where the quotes occur. Overlaps keep the earlier match. */
export function withMarks(text: string, quotes: string[]): (string | MarkPart)[] {
  const hits: { start: number; end: number; fact: number }[] = [];
  for (const [fact, quote] of quotes.entries()) {
    for (const m of text.matchAll(quoteRegex(quote))) {
      hits.push({ start: m.index, end: m.index + m[0].length, fact });
    }
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: typeof hits = [];
  for (const h of hits) if (!kept.length || h.start >= kept[kept.length - 1]!.end) kept.push(h);

  const out: (string | MarkPart)[] = [];
  let at = 0;
  for (const h of kept) {
    if (h.start > at) out.push(text.slice(at, h.start));
    out.push({ hit: text.slice(h.start, h.end), fact: h.fact });
    at = h.end;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
