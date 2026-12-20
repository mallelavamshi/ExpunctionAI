/**
 * Answer keys (fixtures/truth/<case>.json) judged by the same rules as the reader's output.
 * Every true fact counts as verified, so the result is what the rules give when nothing was misread.
 */
import type { CaseResult, DocType, Fact } from "@expunction/reader";
import type { CaseJudgment, Day, Remedy, Status } from "./types.ts";

export type TruthFile = {
  caseId: string;
  note?: string;
  documents: { file: string; pages: number[]; docType: string }[];
  /** `illegible`: the paper states this field but it can't be read (value is ""). */
  facts: { file: string; docType: string; field: string; value: string; group?: number; illegible?: boolean }[];
  /** What the case should come to, checked against the rules by `pnpm --filter @expunction/judge truth`. */
  expectedResult?: ExpectedResult;
};

export type ExpectedResult = { status: Status | "none"; remedy: Remedy | null; eligibleOn: Day | null; rule: string | null };

export function resultFromTruth(t: TruthFile): CaseResult {
  const firstPage = (file: string, docType: string) =>
    t.documents.find((d) => d.file === file && d.docType === docType)?.pages[0] ?? 1;
  // An unreadable value is something the lawyer types in from the page; the rules never see it.
  const facts: Fact[] = t.facts.filter((f) => !f.illegible).map((f) => ({
    field: f.field,
    value: f.value,
    group: f.group ?? 1,
    file: f.file,
    page: firstPage(f.file, f.docType),
    docType: f.docType as DocType,
    quote: f.value,
    verification: "verified",
    model: "answer-key",
  }));
  const files = [...new Set(t.documents.map((d) => d.file))].map((file) => ({
    file,
    pages: Math.max(...t.documents.filter((d) => d.file === file).flatMap((d) => d.pages)),
    scannedPages: [],
  }));
  return {
    caseId: t.caseId,
    readAt: "1970-01-01T00:00:00.000Z",
    files,
    segments: t.documents.map((d) => ({ file: d.file, docType: d.docType as DocType, pages: d.pages, confidence: 1, model: "answer-key" })),
    facts,
    events: [],
    totals: {
      ms: 0,
      calls: 0,
      tokensIn: 0,
      tokensOut: 0,
      models: {},
      verification: { verified: facts.length, needs_confirmation: 0, illegible: 0, quote_not_found: 0, value_mismatch: 0 },
    },
  };
}

/** The best result in the shape an answer key states it. */
export function summarize(j: CaseJudgment): ExpectedResult {
  const best = j.best;
  if (!best) return { status: "none", remedy: null, eligibleOn: null, rule: null };
  const finding = j.arrests
    .flatMap((a) => a.charges)
    .find((c) => c.id === best.chargeId)
    ?.findings.find((f) => f.remedy === best.remedy);
  return { status: best.status, remedy: best.remedy, eligibleOn: best.eligibleOn, rule: finding?.rule.id ?? null };
}
