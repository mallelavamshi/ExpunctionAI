import type { Day } from "./dates.ts";
import type { ArrestRec, ChargeRec, Picked } from "./join.ts";
import type { CaseFact, FactRef, Finding, Outcome, Remedy, Rule, Status } from "./types.ts";

/**
 * Citations. Expunction moved to Code of Criminal Procedure Chapter 55A on Jan. 1, 2025
 * (H.B. 4504, a nonsubstantive recodification of former Chapter 55). Nondisclosure is
 * Government Code Chapter 411, Subchapter E-1. Waiting periods follow the Office of Court
 * Administration's "Overview of Orders of Nondisclosure" (rev. Aug. 2026).
 */
export const RULES = {
  exp_acquitted: { id: "55A.002", cite: "Tex. Code Crim. Proc. art. 55A.002", title: "Acquitted at trial" },
  exp_released: { id: "55A.051", cite: "Tex. Code Crim. Proc. art. 55A.051", title: "Released without a conviction or community supervision" },
  exp_no_charge: { id: "55A.052", cite: "Tex. Code Crim. Proc. art. 55A.052(a)", title: "No charge filed: wait from the arrest" },
  exp_dismissed: { id: "55A.053", cite: "Tex. Code Crim. Proc. art. 55A.053(a)(2)", title: "Dismissed for a reason the statute lists" },
  exp_limitations: { id: "55A.054", cite: "Tex. Code Crim. Proc. art. 55A.054", title: "Limitations has run" },
  nd_auto: { id: "411.072", cite: "Tex. Gov't Code § 411.072", title: "Automatic order after deferred adjudication for a nonviolent misdemeanor" },
  nd_deferred: { id: "411.0725", cite: "Tex. Gov't Code § 411.0725", title: "Petition after deferred adjudication" },
  nd_deferred_dwi: { id: "411.0726", cite: "Tex. Gov't Code § 411.0726", title: "Petition after deferred adjudication for DWI or BWI" },
  nd_probation: { id: "411.073", cite: "Tex. Gov't Code § 411.073", title: "Petition after community supervision for a misdemeanor conviction" },
  nd_probation_dwi: { id: "411.0731", cite: "Tex. Gov't Code § 411.0731", title: "Petition after community supervision for a DWI conviction" },
  nd_conviction: { id: "411.0735", cite: "Tex. Gov't Code § 411.0735", title: "Petition after a misdemeanor conviction" },
  nd_conviction_dwi: { id: "411.0736", cite: "Tex. Gov't Code § 411.0736", title: "Petition after a DWI conviction" },
  nd_barred: { id: "411.074", cite: "Tex. Gov't Code § 411.074(b)", title: "Offenses that bar every order of nondisclosure" },
  nd_none: { id: "411", cite: "Tex. Gov't Code ch. 411, subch. E-1", title: "No nondisclosure route for this outcome" },
} as const satisfies Record<string, Rule>;

/** What a rule looks at: the charge, its arrest, the arrest's other charges, and the day. */
export type Ctx = { charge: ChargeRec; arrest: ArrestRec; others: ChargeRec[]; asOf: Day };

const toRef = (f: CaseFact): FactRef => ({
  key: f.key,
  field: f.field,
  value: f.value,
  file: f.file,
  page: f.page,
  docType: f.docType,
  quote: f.quote,
  verification: f.verification,
  trusted: f.trusted,
  ...(f.confirmed ? { confirmed: true } : {}),
});

/** A finding being worked out. Records every fact a rule reads so the result can cite it. */
export class Draft {
  readonly why: string[] = [];
  readonly confirm: string[] = [];
  readonly review: string[] = [];
  readonly missing: string[] = [];
  private readonly used = new Map<string, CaseFact>();
  private outcome: Outcome | null = null;
  private day: Day | null = null;

  constructor(
    readonly remedy: Remedy,
    public rule: Rule,
  ) {}

  cite(facts: readonly CaseFact[]): void {
    for (const f of facts) this.used.set(f.key, f);
  }

  /** A fact the rule can't do without. */
  need(p: Picked | undefined, label: string): string | undefined {
    if (!p) {
      this.missing.push(label);
      return undefined;
    }
    return this.take(p, label);
  }

  /** A fact the rule uses if it is there. */
  maybe(p: Picked | undefined, label: string): string | undefined {
    return p ? this.take(p, label) : undefined;
  }

  private take(p: Picked, label: string): string {
    this.cite(p.facts);
    if (p.others.length) this.review.push(`The documents disagree on the ${label}: ${[p.value, ...p.others].join(" vs ")}.`);
    return p.value;
  }

  opensOn(day: Day): void {
    this.day = day;
  }

  notEligible(reason: string): void {
    this.outcome = "not_eligible";
    this.why.push(reason);
  }

  finish(asOf: Day): Finding {
    const facts = [...this.used.values()].map(toRef);
    const unconfirmed = facts.filter((f) => !f.trusted);
    let outcome = this.outcome;
    if (!outcome && this.day && !this.missing.length) outcome = this.day <= asOf ? "eligible" : "waiting";
    const status: Status = this.missing.length
      ? "missing_facts"
      : unconfirmed.length
        ? "confirm_facts"
        : this.review.length || !outcome
          ? "needs_review"
          : outcome;
    const unique = (xs: string[]) => [...new Set(xs)];
    return {
      remedy: this.remedy,
      status,
      outcome,
      eligibleOn: outcome === "not_eligible" ? null : this.day,
      rule: this.rule,
      why: unique(this.why),
      confirm: unique(this.confirm),
      review: unique(this.review),
      missing: unique(this.missing),
      unconfirmed,
      facts,
    };
  }
}
