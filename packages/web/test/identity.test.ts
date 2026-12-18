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
      sid: null,
      aliases: null,
    });
  });

  it("prefers the typed intake sheet to a confirmed scan reading, but the lawyer's correction to both", () => {
    const scan = (over: Partial<Fact> & Pick<Fact, "field" | "value">) => intake({ docType: "booking_sheet", file: "cr-43.pdf", verification: "needs_confirmation", ...over });
    const facts = [
      { fact: scan({ field: "address_at_arrest", value: "507 PECAN CROSSING LAKE JACKSON TX 77566" }), key: "scan-address" },
      { fact: intake({ field: "address_at_arrest", value: "507 Pecan Crossing, Lake Jackson, TX 77566" }), key: "address" },
      { fact: scan({ field: "race", value: "W" }), key: "scan-race" },
      { fact: intake({ field: "race", value: "White" }), key: "race" },
    ];
    expect(identityFrom(facts, { "scan-address": {}, "scan-race": {} })).toMatchObject({ address: "507 Pecan Crossing, Lake Jackson, TX 77566", race: "White" });
    expect(identityFrom(facts, { "scan-address": { value: "12 Elm St, Angleton, TX 77515" } }).address).toBe("12 Elm St, Angleton, TX 77515");
  });

  it("writes a scanned address out with commas and in title case when it can tell the parts apart", () => {
    const scan = intake({ docType: "booking_sheet", file: "cr-43.pdf", verification: "needs_confirmation", field: "address_at_arrest", value: "507 PECAN CROSSING LAKE JACKSON TX 77566" });
    expect(identityFrom([{ fact: scan, key: "a" }], { a: {} }).address).toBe("507 Pecan Crossing, Lake Jackson, TX 77566");
  });

  it("takes identity fields from a trusted booking-sheet fact when there is no intake sheet", () => {
    const booking = (over: Partial<Fact> & Pick<Fact, "field" | "value">) => intake({ docType: "booking_sheet", file: "booking-sheet.pdf", ...over });
    const facts = [
      { fact: booking({ field: "sex", value: "M" }), key: "sex" },
      { fact: booking({ field: "race", value: "White" }), key: "race" },
      { fact: booking({ field: "sid", value: "TX 01234567" }), key: "sid" },
      { fact: booking({ field: "aliases", value: "M. Okafor, Malik K. Okafor" }), key: "aliases" },
    ];
    expect(identityFrom(facts, {})).toMatchObject({
      sex: "Male",
      race: "White",
      sid: "TX 01234567",
      aliases: "M. Okafor, Malik K. Okafor",
    });
  });

  it("lets the intake sheet or a lawyer's confirmation win when documents disagree", () => {
    const booking = intake({ docType: "booking_sheet", file: "booking-sheet.pdf", field: "sex", value: "M" });
    const sheet = intake({ field: "sex", value: "F" });
    const other = intake({ docType: "dps_criminal_history", file: "dps.pdf", field: "race", value: "White" });
    const sheetRace = intake({ field: "race", value: "Black" });
    expect(identityFrom([{ fact: booking, key: "b" }, { fact: sheet, key: "s" }], {})).toMatchObject({ sex: "Female" });
    expect(identityFrom([{ fact: other, key: "o" }, { fact: sheetRace, key: "r" }], {})).toMatchObject({ race: "Black" });
    // A lawyer's confirmation on another document beats an unconfirmed intake sheet.
    expect(identityFrom([{ fact: sheetRace, key: "r" }, { fact: other, key: "o" }], { o: { value: "Hispanic" } })).toMatchObject({ race: "Hispanic" });
  });

  it("ignores an unconfirmed illegible fact and uses a confirmed value", () => {
    const facts = [{ fact: intake({ field: "sid", value: "", verification: "illegible", legibility: "illegible" }), key: "sid" }];
    expect(identityFrom(facts, {}).sid).toBeNull();
    expect(identityFrom(facts, { sid: { value: "TX 01234567" } }).sid).toBe("TX 01234567");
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
