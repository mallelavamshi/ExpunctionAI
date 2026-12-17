import type { Fact } from "@expunction/reader";
import type { Day } from "./dates.ts";

export type { Day };
export type Remedy = "expunction" | "nondisclosure";

/** What the rules give once nothing is left open. */
export type Outcome = "eligible" | "waiting" | "not_eligible";

/**
 * What the lawyer sees, most urgent first:
 * missing_facts: a fact the rule needs is in no document.
 * confirm_facts: the result leans on facts read from scans; the lawyer confirms them.
 * needs_review: a question of law the rules leave to the lawyer.
 * Otherwise the outcome itself.
 */
export type Status = "missing_facts" | "confirm_facts" | "needs_review" | Outcome;

/** How a charge ended, from the documents. */
export type Track = "not_filed" | "no_billed" | "dismissed" | "acquitted" | "deferred" | "convicted" | "pending" | "unknown";

/** A reader fact as the judge holds it. */
export type CaseFact = Fact & {
  /** Stable id for the lawyer's confirmations: file, page, document, group and field. */
  key: string;
  /** Checked against the page's text layer, or confirmed by the lawyer. Only trusted facts settle a result. */
  trusted: boolean;
  confirmed?: boolean;
};

export type FactRef = Pick<CaseFact, "key" | "field" | "value" | "file" | "page" | "docType" | "quote" | "verification" | "trusted" | "confirmed">;

export type Rule = { id: string; cite: string; title: string };

export type Finding = {
  remedy: Remedy;
  status: Status;
  /** What the rules give if the open items check out; null when a needed fact is missing. */
  outcome: Outcome | null;
  /** First day the order or petition is available (may be in the past). */
  eligibleOn: Day | null;
  rule: Rule;
  /** Plain reasons in order, including how the date was counted. */
  why: string[];
  /** Things outside the documents the lawyer checks before filing. */
  confirm: string[];
  /** Questions of law the rules leave to the lawyer. */
  review: string[];
  /** Facts the rule needs that no document gave. */
  missing: string[];
  /** Facts read from scans that this result leans on. */
  unconfirmed: FactRef[];
  /** Every fact the result used, with its quote. */
  facts: FactRef[];
};

export type ChargeSummary = {
  id: string;
  /** When the offense was alleged to have happened, from any document of this charge. */
  offenseDate: Day | null;
  causeNumber: string | null;
  court: string | null;
  county: string | null;
  offense: string | null;
  statute: string | null;
  level: string | null;
  ended: Track;
  /** Date of the last step: dismissal, judgment, discharge, decline. */
  endedOn: Day | null;
  files: string[];
  findings: Finding[];
};

export type ArrestSummary = { id: string; arrestDate: Day | null; agency: string | null; charges: ChargeSummary[] };

export type Best = { chargeId: string; remedy: Remedy; status: Status; eligibleOn: Day | null; label: string };

export type CaseJudgment = {
  caseId: string;
  asOf: Day;
  person: { name: string | null; dateOfBirth: Day | null };
  arrests: ArrestSummary[];
  /** The most useful result for the client right now. */
  best: Best | null;
  /** Earliest later day a result changes by itself (a waiting period ends): when to look at the case again. */
  nextCheckAt: Day | null;
  /** Facts left out: unverified quotes, or dates that aren't real dates. */
  ignored: number;
};

/** The lawyer's answer about one fact, keyed by CaseFact.key: confirm it, correct its value, or reject it. */
export type Confirmation = { value?: string; reject?: boolean };

export type JudgeOptions = {
  /** The day to judge on. Defaults to today; move it forward to see what changes. */
  asOf?: Day;
  confirmations?: Record<string, Confirmation>;
};
