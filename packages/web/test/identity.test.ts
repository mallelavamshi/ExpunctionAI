import { describe, expect, it } from "vitest";
import type { Fact } from "@expunction/reader";
import { identityFrom } from "../server/identity.ts";

function intake(over: Partial<Fact> & Pick<Fact, "field" | "value">): Fact {
  return { group: 1, file: "intake-sheet.pdf", page: 1, docType: "intake_sheet", quote: "quote", verification: "verified", model: "test", ...over };
}

describe("identityFrom", () => {
  it("uses verified intake facts", () => {
    const facts = [
      { fact: intake({ field: "sex", value: "F" }), key: "sex" },
      { fact: intake({ field: "race", value: "Black" }), key: "race" },
      { fact: intake({ field: "dl_number", value: "TX 99418823" }), key: "dl" },
      { fact: intake({ field: "ssn", value: "000-41-2290" }), key: "ssn" },
      { fact: intake({ field: "address_at_arrest", value: "123 Main St, Houston, TX 77002" }), key: "address" },
    ];
    expect(identityFrom(facts, {})).toEqual({
      sex: "Female",
      race: "Black",
      dlNumber: "TX 99418823",
      ssn: "000-41-2290",
      address: "123 Main St, Houston, TX 77002",
    });
  });

  it("ignores an unconfirmed fact read from a scan", () => {
    const facts = [{ fact: intake({ field: "ssn", value: "000-41-2290", verification: "needs_confirmation" }), key: "ssn" }];
    expect(identityFrom(facts, {}).ssn).toBeNull();
  });

  it("uses a confirmed scanned fact, with the corrected value when one is given", () => {
    const facts = [{ fact: intake({ field: "ssn", value: "000-41-2290", verification: "needs_confirmation" }), key: "ssn" }];
    expect(identityFrom(facts, { ssn: {} }).ssn).toBe("000-41-2290");
    expect(identityFrom(facts, { ssn: { value: "000-41-2291" } }).ssn).toBe("000-41-2291");
  });

  it("ignores a rejected fact", () => {
    const facts = [
      { fact: intake({ field: "ssn", value: "000-41-2290" }), key: "ssn" },
      { fact: intake({ field: "race", value: "Black", verification: "needs_confirmation" }), key: "race" },
    ];
    expect(identityFrom(facts, { ssn: { reject: true }, race: { reject: true, value: "White" } })).toMatchObject({ ssn: null, race: null });
  });
});
