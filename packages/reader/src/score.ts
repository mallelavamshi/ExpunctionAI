import { FIELDS } from "./fields.ts";
import type { FieldName } from "./fields.ts";
import type { CaseResult, DocType, Verification } from "./types.ts";

export type Truth = {
  caseId: string;
  note?: string;
  documents: { file: string; pages: number[]; docType: DocType }[];
  /** `illegible`: the paper states this field but it can't be read; its value is "". */
  facts: { file: string; docType: DocType; field: FieldName; value: string; illegible?: boolean }[];
};

export type FactOutcome =
  | { status: "correct"; expected: Truth["facts"][number]; got: { value: string; page: number; verification: string } }
  | { status: "wrong"; expected: Truth["facts"][number]; got: { value: string; page: number; verification: string } }
  | { status: "missing"; expected: Truth["facts"][number] };

export type DocOutcome =
  | { status: "correct"; expected: Truth["documents"][number] }
  | { status: "wrong_type"; expected: Truth["documents"][number]; got: DocType }
  | { status: "wrong_pages"; expected: Truth["documents"][number]; got: { pages: number[]; docType: DocType }[] }
  | { status: "missing"; expected: Truth["documents"][number] };

export type CaseScore = {
  caseId: string;
  documents: { correct: number; total: number; outcomes: DocOutcome[] };
  facts: {
    correct: number; wrong: number; missing: number; total: number;
    /** wrong facts whose verification is "verified" or "needs_confirmation": a wrong value that would be trusted. Most important number. */
    wrongButTrusted: number;
    extra: { file: string; docType: DocType; field: string; value: string; verification: string }[];
    outcomes: FactOutcome[];
  };
};

const TRUSTED = new Set<Verification>(["verified", "needs_confirmation"]);

/** Letters and digits are kept; apostrophes and hyphens only when inside a word. */
function nameTokens(s: string): Set<string> {
  const tokens = s
    .toLowerCase()
    .split(/[^\p{L}\p{N}'-]+/u)
    .map((t) => t.replace(/^['-]+|['-]+$/g, ""))
    .filter(Boolean);
  return new Set(tokens);
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

/** Lowercase, "<" / ">=" said in words, punctuation to spaces, single spaces. */
function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/>=/g, " at least ")
    .replace(/</g, " less than ")
    .replace(/[^a-z0-9$]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function words(s: string): Set<string> {
  return new Set(s.split(" ").filter(Boolean));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const x of a) if (b.has(x)) shared++;
  const union = a.size + b.size - shared;
  return union === 0 ? 1 : shared / union;
}

function sameText(expected: string, actual: string): boolean {
  const e = normalizeText(expected);
  const a = normalizeText(actual);
  if (!e || !a) return e === a;
  if (e.includes(a) || a.includes(e)) return true;
  return jaccard(words(e), words(a)) >= 0.6;
}

function sameStatute(expected: string, actual: string): boolean {
  const e = expected.match(/\d+\.\d+/);
  const a = actual.match(/\d+\.\d+/);
  if (e && a) return e[0] === a[0];
  return sameText(expected, actual);
}

/**
 * An unreadable value is read right only when the reader says it can't read it.
 * A discharge order both discharges the person and dismisses the proceedings, so either word reads it right.
 */
function sameFact(expected: Truth["facts"][number], actual: { value: string; verification: string }): boolean {
  if (expected.illegible) return actual.verification === "illegible";
  if (actual.verification === "illegible") return false;
  if (sameValue(expected.field, expected.value, actual.value)) return true;
  const both = new Set(["discharged", "dismissed"]);
  return expected.docType === "discharge_order" && expected.field === "disposition" && both.has(expected.value) && both.has(actual.value.trim().toLowerCase());
}

/** Does the reader's value say the same thing as the hand-written answer key? */
export function sameValue(field: FieldName, expected: string, actual: string): boolean {
  if (field === "cause_number" || field === "booking_number") {
    return expected.toUpperCase().replace(/[^A-Z0-9]/g, "") === actual.toUpperCase().replace(/[^A-Z0-9]/g, "");
  }
  if (field === "county") {
    const norm = (s: string) => s.toLowerCase().replace(/\bcounty\b/g, "").replace(/\s+/g, " ").trim();
    return norm(expected) === norm(actual);
  }
  if (field === "statute") return sameStatute(expected, actual);
  if (field === "sex") {
    const sex = (s: string) => {
      const v = s.trim().toLowerCase();
      return v === "f" || v === "female" ? "female" : v === "m" || v === "male" ? "male" : v;
    };
    return sex(expected) === sex(actual);
  }
  if (field === "ssn" || field === "dl_number") {
    return expected.replace(/\D/g, "") === actual.replace(/\D/g, "");
  }

  switch (FIELDS[field].kind) {
    case "date":
      return expected === actual;
    case "level":
    case "disposition":
      return expected.trim().toLowerCase() === actual.trim().toLowerCase();
    case "name":
      return sameSet(nameTokens(expected), nameTokens(actual));
    default:
      return sameText(expected, actual);
  }
}

function samePageSet(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(b);
  return a.every((p) => set.has(p));
}

function scoreDocument(result: CaseResult, expected: Truth["documents"][number]): DocOutcome {
  const segments = result.segments.filter((s) => s.file === expected.file);
  if (segments.some((s) => samePageSet(s.pages, expected.pages) && s.docType === expected.docType)) {
    return { status: "correct", expected };
  }
  const exact = segments.find((s) => samePageSet(s.pages, expected.pages));
  if (exact) return { status: "wrong_type", expected, got: exact.docType };
  const overlapping = segments.filter((s) => s.pages.some((p) => expected.pages.includes(p)));
  if (overlapping.length) {
    return { status: "wrong_pages", expected, got: overlapping.map((s) => ({ pages: s.pages, docType: s.docType })) };
  }
  return { status: "missing", expected };
}

export function scoreCase(result: CaseResult, truth: Truth): CaseScore {
  const docOutcomes = truth.documents.map((expected) => scoreDocument(result, expected));

  const used = new Set<number>();
  const outcomes: FactOutcome[] = new Array(truth.facts.length);
  const candidatesFor = (expected: Truth["facts"][number]) =>
    result.facts
      .map((f, i) => ({ f, i }))
      .filter(({ f, i }) => !used.has(i) && f.file === expected.file && f.field === expected.field && f.docType === expected.docType);

  // First pass: every truth fact gets a chance at an unused candidate that actually matches.
  const pending: number[] = [];
  truth.facts.forEach((expected, ti) => {
    const hit = candidatesFor(expected).find(({ f }) => sameFact(expected, f));
    if (!hit) {
      pending.push(ti);
      return;
    }
    used.add(hit.i);
    outcomes[ti] = { status: "correct", expected, got: { value: hit.f.value, page: hit.f.page, verification: hit.f.verification } };
  });

  // Second pass: what is left can only be wrong or missing.
  for (const ti of pending) {
    const expected = truth.facts[ti]!;
    const hit = candidatesFor(expected)[0];
    if (hit) {
      used.add(hit.i);
      outcomes[ti] = { status: "wrong", expected, got: { value: hit.f.value, page: hit.f.page, verification: hit.f.verification } };
    } else {
      outcomes[ti] = { status: "missing", expected };
    }
  }

  let correct = 0;
  let wrong = 0;
  let missing = 0;
  let wrongButTrusted = 0;
  for (const o of outcomes) {
    if (o.status === "correct") correct++;
    else if (o.status === "wrong") {
      wrong++;
      if (TRUSTED.has(o.got.verification as Verification)) wrongButTrusted++;
    } else missing++;
  }

  const extra = result.facts.flatMap((f, i) =>
    used.has(i) ? [] : [{ file: f.file, docType: f.docType, field: f.field, value: f.value, verification: f.verification as string }],
  );

  return {
    caseId: truth.caseId,
    documents: { correct: docOutcomes.filter((o) => o.status === "correct").length, total: truth.documents.length, outcomes: docOutcomes },
    facts: { correct, wrong, missing, total: truth.facts.length, wrongButTrusted, extra, outcomes },
  };
}

function docLine(o: DocOutcome): string {
  const e = o.expected;
  const at = `${e.file} p${e.pages.join(",")}`;
  switch (o.status) {
    case "wrong_type":
      return `  DOC wrong_type    ${at}  expected ${e.docType}, got ${o.got}`;
    case "wrong_pages":
      return `  DOC wrong_pages   ${at}  expected ${e.docType}; got ${o.got.map((g) => `${g.docType} p${g.pages.join(",")}`).join("; ")}`;
    case "missing":
      return `  DOC missing       ${at}  expected ${e.docType}`;
    default:
      return "";
  }
}

function factLine(o: FactOutcome): string {
  const e = o.expected;
  const field = `${e.docType}.${e.field}`;
  const want = e.illegible ? "illegible" : `"${e.value}"`;
  if (o.status === "missing") return `  FACT missing      ${field}  expected ${want}  ${e.file}`;
  if (o.status === "wrong") {
    return `  FACT wrong        ${field}  expected ${want} got "${o.got.value}"  ${e.file} p${o.got.page}  ${o.got.verification}`;
  }
  return "";
}

export function formatScore(score: CaseScore): string {
  const f = score.facts;
  const pct = f.total ? Math.round((f.correct / f.total) * 100) : 0;
  const lines = [
    `${score.caseId}  |  documents ${score.documents.correct}/${score.documents.total}  |  facts ${f.correct}/${f.total} (${pct}%)  |  wrong ${f.wrong}, missing ${f.missing}, wrongButTrusted ${f.wrongButTrusted}`,
  ];
  for (const o of score.documents.outcomes) if (o.status !== "correct") lines.push(docLine(o));
  for (const o of f.outcomes) if (o.status !== "correct") lines.push(factLine(o));
  lines.push(`  extras: ${f.extra.length} reader fact(s) not in the answer key`);
  return lines.join("\n");
}
