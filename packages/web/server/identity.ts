/**
 * The client's identity facts, from the intake sheet only. A fact counts when the page's text
 * layer backs it, or when the lawyer confirms a scan; a rejected fact never counts. Screens show
 * only the last four digits of an ID number; the petition text alone shows the full value.
 */
import type { Confirmation } from "@expunction/judge";
import type { Fact } from "@expunction/reader/core";

export type Identity = {
  sex: string | null;
  race: string | null;
  dlNumber: string | null;
  ssn: string | null;
  address: string | null;
};

function sexValue(value: string): string {
  const v = value.trim().toLowerCase();
  if (v === "f" || v === "female") return "Female";
  if (v === "m" || v === "male") return "Male";
  return value.trim();
}

export function identityFrom(facts: { fact: Fact; key: string }[], confirmations: Record<string, Confirmation>): Identity {
  const valueOf = (field: string): string | null => {
    for (const { fact, key } of facts) {
      if (fact.field !== field || fact.docType !== "intake_sheet") continue;
      const answer = confirmations[key];
      if (answer?.reject) continue;
      const trusted = fact.verification === "verified" || (fact.verification === "needs_confirmation" && !!answer);
      if (!trusted) continue;
      const value = (answer?.value ?? fact.value).trim();
      if (value) return value;
    }
    return null;
  };
  const sex = valueOf("sex");
  return {
    sex: sex === null ? null : sexValue(sex),
    race: valueOf("race"),
    dlNumber: valueOf("dl_number"),
    ssn: valueOf("ssn"),
    address: valueOf("address_at_arrest"),
  };
}

/** Every digit except the last four becomes a bullet: "000-41-2290" → "•••-••-2290". */
export function maskId(s: string): string {
  const digits = s.replace(/\D/g, "");
  if (digits.length <= 4) return s;
  let seen = 0;
  const keepFrom = digits.length - 4;
  return s.replace(/\d/g, () => (seen++ < keepFrom ? "•" : digits[seen - 1]!));
}
