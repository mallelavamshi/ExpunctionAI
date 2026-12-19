/**
 * The sample firm's history (seed/story.json): which clients the firm contacted, when, and how far
 * each got. scripts/story.ts plays it through the real API; validateStory checks it first, so the
 * history can't say something the rules or the court process wouldn't allow.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { judgeCase, keyFacts, type CaseJudgment, type Confirmation } from "../packages/judge/src/index.ts";
import type { CaseResult } from "../packages/reader/src/core.ts";
import { sameValue } from "../packages/reader/src/score.ts";
import { chicagoDay } from "../packages/web/server/clock.ts";

export type StepKind = "draft" | "edit" | "send" | "open" | "verify" | "yes" | "pay" | "petition" | "review" | "attest" | "ready" | "filed" | "hearing" | "granted" | "denied";
export type Story = { clientId: string; steps: { at: string; do: StepKind; data?: Record<string, string> }[] }[];

/** Where each step sits in the flow. Steps of the same rank are optional alternatives. */
const RANK: Record<Exclude<StepKind, "edit">, number> = {
  draft: 0, send: 1, open: 2, verify: 3, yes: 4, pay: 5, petition: 6, review: 7, attest: 7, ready: 8, filed: 9, hearing: 10, granted: 11, denied: 11,
};
/** Steps nothing later can happen without. */
const REQUIRED: StepKind[] = ["draft", "send", "open", "verify", "yes", "pay", "petition", "ready", "filed"];

export function validateStory(story: Story, judgments: Record<string, CaseJudgment>): string[] {
  const problems: string[] = [];
  for (const { clientId: c, steps } of story) {
    const j = judgments[c];
    if (!j) {
      problems.push(`${c}: no such client`);
      continue;
    }
    const best = j.best;
    const canContact = best?.status === "eligible" || best?.status === "waiting";
    const done = new Set<StepKind>();
    let prevAt = "";
    let prevRank = -1;
    let hearingOn: string | null = null;
    for (const s of steps) {
      const day = chicagoDay(s.at);
      if (prevAt && Date.parse(s.at) < Date.parse(prevAt)) problems.push(`${c}: ${s.do} on ${day} is before the step before it`);
      prevAt = s.at;
      if (s.do === "edit") {
        if (!done.has("draft")) problems.push(`${c}: edit comes before draft`);
        continue;
      }
      const rank = RANK[s.do];
      if (rank === undefined) {
        problems.push(`${c}: unknown step "${s.do}"`);
        continue;
      }
      if (rank < prevRank) problems.push(`${c}: ${s.do} comes after a later stage`);
      const missing = REQUIRED.find((r) => RANK[r as Exclude<StepKind, "edit">] < rank && !done.has(r));
      if (missing) problems.push(`${c}: ${s.do} comes before ${missing}`);
      prevRank = Math.max(prevRank, rank);
      done.add(s.do);

      if ((s.do === "draft" || s.do === "send") && !canContact) problems.push(`${c}: ${s.do} on ${day}, but the client is not eligible or waiting`);
      // A client who qualifies later is scheduled: the firm emails them on the day they qualify, not before.
      else if ((s.do === "draft" || s.do === "send") && best?.eligibleOn && day < best.eligibleOn) problems.push(`${c}: ${s.do} on ${day}, before they qualify on ${best.eligibleOn}`);
      if (s.do === "petition") {
        if (best?.status !== "eligible") problems.push(`${c}: petition on ${day}, but the client is not eligible`);
        else if (best.eligibleOn && day < best.eligibleOn) problems.push(`${c}: petition on ${day}, before eligible on ${best.eligibleOn}`);
      }
      if (s.do === "filed" && !s.data?.causeNumber) problems.push(`${c}: filed needs data.causeNumber`);
      if (s.do === "hearing") {
        hearingOn = s.data?.date ?? null;
        if (!hearingOn || hearingOn <= day) problems.push(`${c}: hearing date ${hearingOn ?? "(none)"} is not after the day it was set (${day})`);
      }
      if ((s.do === "granted" || s.do === "denied") && hearingOn && day !== hearingOn) problems.push(`${c}: ${s.do} on ${day}, not on the hearing day ${hearingOn}`);
    }
  }
  return problems;
}

type TruthFact = { file: string; docType: string; field: string; value: string };

/**
 * What a careful lawyer does with each fact read from a page image, checked against the page (the
 * answer key): confirms it when it is right; corrects it, or fills it in when the reader couldn't
 * read it, when the page gives that field one answer. Where the page gives a field more than one
 * answer (two charges' levels on one paper), a wrong reading is left for the lawyer to look at.
 */
export function confirmationsFor(result: CaseResult, truth: { facts: TruthFact[] }): Record<string, Confirmation> {
  const out: Record<string, Confirmation> = {};
  for (const { fact, key } of keyFacts(result.facts)) {
    if (fact.verification !== "needs_confirmation" && fact.verification !== "illegible") continue;
    const onPage = truth.facts.filter((t) => t.file === fact.file && t.docType === fact.docType && t.field === fact.field);
    if (fact.value && onPage.some((t) => sameValue(t.field as never, t.value, fact.value))) {
      out[key] = {};
      continue;
    }
    const answers = onPage.filter((t, i) => onPage.findIndex((u) => sameValue(t.field as never, u.value, t.value)) === i);
    if (answers.length === 1) out[key] = { value: answers[0]!.value };
  }
  return out;
}

/** Each seeded client judged as of `asOf`, with its scanned facts confirmed as above. */
export async function judgmentsForStory(seedDir: string, fixturesDir: string, asOf: string): Promise<Record<string, CaseJudgment>> {
  const out: Record<string, CaseJudgment> = {};
  for (const f of readdirSync(join(seedDir, "cases")).filter((x) => x.endsWith(".json"))) {
    const result = JSON.parse(readFileSync(join(seedDir, "cases", f), "utf8")) as CaseResult;
    const truth = JSON.parse(readFileSync(join(fixturesDir, "truth", f), "utf8")) as { facts: TruthFact[] };
    out[result.caseId] = judgeCase(result, { asOf, confirmations: confirmationsFor(result, truth) });
  }
  return out;
}
