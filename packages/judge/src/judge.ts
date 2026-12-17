import type { CaseResult, Fact } from "@expunction/reader";
import { daysBetween, isDay, today, type Day } from "./dates.ts";
import { expunction, sentenceCase } from "./expunction.ts";
import { join, pick, type ChargeRec } from "./join.ts";
import { nondisclosure } from "./nondisclosure.ts";
import type { ArrestSummary, CaseFact, CaseJudgment, ChargeSummary, Confirmation, Finding, JudgeOptions, Status } from "./types.ts";

export const NOTICE = "Screening aid for a Texas criminal-defense lawyer. The lawyer reviews every result before anything is filed.";

const DATE_FIELDS = new Set(["date_of_birth", "arrest_date", "offense_date", "filing_date", "plea_date", "disposition_date"]);

/** Stable id for a fact, used to record the lawyer's confirmations. */
export const factKey = (f: Fact) => `${f.file}#p${f.page}/${f.docType}/${f.group}/${f.field}`;

/** Each fact with the key a Confirmation uses: factKey, plus "#2", "#3"… when a document repeats one. */
export function keyFacts<F extends Fact>(facts: readonly F[]): { fact: F; key: string }[] {
  const seen = new Map<string, number>();
  return facts.map((fact) => {
    const base = factKey(fact);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { fact, key: n === 1 ? base : `${base}#${n}` };
  });
}

/**
 * Keeps facts the judge may use. Verified facts are trusted; facts from scans wait for the
 * lawyer; facts whose quote didn't check out are left out unless the lawyer confirms them.
 */
export function prepare(facts: readonly Fact[], confirmations: Record<string, Confirmation> = {}): { facts: CaseFact[]; ignored: number } {
  const out: CaseFact[] = [];
  let ignored = 0;
  for (const { fact: f, key } of keyFacts(facts)) {
    const answer = confirmations[key];
    if (answer?.reject) continue;
    const value = (answer?.value ?? f.value).trim();
    const readable = f.verification === "verified" || f.verification === "needs_confirmation";
    if ((!answer && !readable) || (DATE_FIELDS.has(f.field) && !isDay(value))) {
      ignored++;
      continue;
    }
    out.push({ ...f, value, key, trusted: f.verification === "verified" || !!answer, ...(answer ? { confirmed: true } : {}) });
  }
  return { facts: out, ignored };
}

const RANK: Record<Status, number> = { eligible: 0, waiting: 1, confirm_facts: 2, needs_review: 3, missing_facts: 4, not_eligible: 5 };

/** Judge every arrest and charge in a case as of one day. Pure: same input, same answer, no AI. */
export function judgeCase(result: Pick<CaseResult, "caseId" | "facts"> & Partial<Pick<CaseResult, "segments">>, opts: JudgeOptions = {}): CaseJudgment {
  const asOf = opts.asOf ?? today();
  if (!isDay(asOf)) throw new Error(`asOf must be a date like 2026-12-18, got "${asOf}"`);
  const { facts, ignored } = prepare(result.facts, opts.confirmations);
  const joined = join(facts, result.segments);

  const value = (c: ChargeRec, field: string) => pick(c.facts, field)?.value ?? null;
  const arrests: ArrestSummary[] = joined.arrests.map((a) => ({
    id: a.id,
    arrestDate: a.date?.value ?? null,
    agency: a.agency?.value ?? null,
    charges: a.charges.map((c): ChargeSummary => {
      const ctx = { charge: c, arrest: a, others: a.charges.filter((o) => o !== c), asOf };
      const findings = [expunction(ctx), nondisclosure(ctx)].filter((f): f is Finding => f !== null);
      return {
        id: c.id,
        offenseDate: value(c, "offense_date") as Day | null,
        causeNumber: value(c, "cause_number"),
        court: value(c, "court"),
        county: value(c, "county"),
        offense: value(c, "offense"),
        statute: value(c, "statute"),
        level: value(c, "offense_level"),
        ended: c.track.kind,
        endedOn: c.track.on,
        files: c.files,
        findings,
      };
    }),
  }));

  const all = arrests.flatMap((a) => a.charges.flatMap((c) => c.findings.map((f) => ({ c, f }))));
  const top = [...all].sort(
    (x, y) =>
      RANK[x.f.status] - RANK[y.f.status] ||
      (x.f.status === "waiting" ? (x.f.eligibleOn ?? "").localeCompare(y.f.eligibleOn ?? "") : 0) ||
      Number(x.f.remedy !== "expunction") - Number(y.f.remedy !== "expunction"),
  )[0];
  const nextCheckAt = all.map((x) => x.f.eligibleOn).filter((d): d is Day => !!d && d > asOf).sort()[0] ?? null;

  return {
    caseId: result.caseId,
    asOf,
    person: { name: joined.name?.value ?? null, dateOfBirth: joined.dob?.value ?? null },
    arrests,
    best: top
      ? {
          chargeId: top.c.id,
          remedy: top.f.remedy,
          status: top.f.status,
          eligibleOn: top.f.eligibleOn,
          label: `${sentenceCase(top.f.remedy)} · ${labelFor(top.f, asOf)}`,
        }
      : null,
    nextCheckAt,
    ignored,
  };
}

/** One line for a finding, e.g. "Eligible on 2026-12-18 (in 4 days)". */
export function labelFor(f: Finding, asOf: Day): string {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const when = !f.eligibleOn
    ? ""
    : f.eligibleOn <= asOf
      ? `eligible since ${f.eligibleOn}`
      : `eligible on ${f.eligibleOn} (in ${plural(daysBetween(asOf, f.eligibleOn), "day")})`;
  switch (f.status) {
    case "eligible":
      return f.eligibleOn === asOf ? "Eligible today" : `Eligible since ${f.eligibleOn}`;
    case "waiting":
      return sentenceCase(when);
    case "not_eligible":
      return "Not eligible";
    case "needs_review":
      return `Needs your review${when ? `; rules say ${when}` : ""}`;
    case "confirm_facts":
      return `Confirm ${plural(f.unconfirmed.length, "fact")} from scans${f.outcome === "not_eligible" ? "; then not eligible" : when ? `; then ${when}` : ""}`;
    case "missing_facts":
      return `Missing ${f.missing.join(", ")}`;
  }
}
