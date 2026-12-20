/** Offense levels, statutes and offense names: the facts the rules branch on. */

const FELONY = new Set(["capital", "felony_1", "felony_2", "felony_3", "state_jail"]);
export const isFelony = (level?: string | null): boolean => !!level && FELONY.has(level);

const LEVEL_LABEL: Record<string, string> = {
  capital: "capital felony",
  felony_1: "first-degree felony",
  felony_2: "second-degree felony",
  felony_3: "third-degree felony",
  state_jail: "state jail felony",
  class_a: "Class A misdemeanor",
  class_b: "Class B misdemeanor",
  class_c: "Class C misdemeanor",
};
export const levelLabel = (level?: string | null): string => (level ? (LEVEL_LABEL[level] ?? level) : "level unknown");

export type Statute = { code: "PC" | "HSC" | "ABC" | "TC" | "other"; section: string; chapter: string };

/** "Texas Penal Code Section 31.03(e)(2)(A)" -> { code: "PC", section: "31.03", chapter: "31" }. */
export function parseStatute(text?: string | null): Statute | null {
  if (!text) return null;
  const m = text.match(/(\d+[A-Z]?)\.(\d+[A-Z]?)/i);
  if (!m) return null;
  const code: Statute["code"] = /penal|\bp\.?\s?c\.?\b/i.test(text)
    ? "PC"
    : /health|\bh\.?\s?&\s?s\b|\bhsc\b/i.test(text)
      ? "HSC"
      : /alcohol|\babc\b/i.test(text)
        ? "ABC"
        : /transp/i.test(text)
          ? "TC"
          : "other";
  return { code, section: `${m[1]}.${m[2]}`.toUpperCase(), chapter: m[1]!.toUpperCase() };
}

export const statuteLabel = (s: Statute): string =>
  ({ PC: "Penal Code", HSC: "Health & Safety Code", ABC: "Alcoholic Beverage Code", TC: "Transportation Code", other: "" })[s.code] +
  ` § ${s.section}`;

const pc = (s: Statute | null, ...sections: string[]) => s?.code === "PC" && sections.includes(s.section);

export const isDwi = (s: Statute | null, offense: string) => pc(s, "49.04") || /driving while intoxicated|\bdwi\b/i.test(offense);
export const isBwi = (s: Statute | null, offense: string) => pc(s, "49.06") || /boating while intoxicated|\bbwi\b/i.test(offense);

/** Penal Code chapters whose misdemeanors wait 2 years for nondisclosure (§§ 411.0725, 411.073) and get no automatic order (§ 411.072). */
export const LISTED_CHAPTERS = ["20", "21", "22", "25", "42", "43", "46"];
export const inListedChapter = (s: Statute | null) => s?.code === "PC" && LISTED_CHAPTERS.includes(s.chapter);

/** Penal Code sections that bar every order of nondisclosure (§ 411.074(b)). */
export const isBarred = (s: Statute | null) =>
  pc(s, "19.02", "19.03", "20.04", "20A.02", "20A.03", "22.04", "22.041", "25.07", "25.072", "42.072");

/** Misdemeanor convictions § 411.0735 leaves out. */
export const excludedFromConvictionRoute = (s: Statute | null) =>
  pc(s, "49.04", "49.05", "49.06", "49.065") || (s?.code === "PC" && s.chapter === "71") || (s?.code === "ABC" && s.section === "106.041");

const STOP = new Set(["of", "or", "the", "and", "a", "an", "to", "in", "on", "with", "by", "for"]);
const EXPAND: Record<string, string> = {
  dwi: "driving while intoxicated",
  bwi: "boating while intoxicated",
  pcs: "possession controlled substance",
  cs: "controlled substance",
  pg: "penalty group",
  ucw: "unlawful carrying weapon",
  uuv: "unauthorized use vehicle",
  mj: "marijuana",
  g: "gram",
  gm: "gram",
};

function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/(\d)([a-z])/g, "$1 $2") // "1G" -> "1 g"
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .flatMap((w) => (EXPAND[w] ?? w).split(" "))
    .filter((w) => w && !STOP.has(w));
}

const sameWord = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));

/** Share of the shorter name's words found in the longer one. Prefixes count, so "POSS MARIJ" matches "Possession of Marijuana". */
export function offenseSimilarity(a: string, b: string): number {
  const wa = words(a);
  const wb = words(b);
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  if (!short.length) return 0;
  return short.filter((w) => long.some((u) => sameWord(w, u))).length / short.length;
}
