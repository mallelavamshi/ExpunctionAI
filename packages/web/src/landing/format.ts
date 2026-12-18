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
