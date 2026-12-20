import { describe, expect, it } from "vitest";
import { FIELDS_BY_TYPE } from "../src/fields.ts";

describe("fields asked for each document", () => {
  it("asks a dismissal order for the facts limitations are counted from", () => {
    // Art. 55A.054 counts limitations from the offense date and leaves out the time the charge was pending
    // (art. 12.05(b)); dismissal orders often give the degree, offense date and filing date.
    expect(FIELDS_BY_TYPE.dismissal_order).toEqual(expect.arrayContaining(["statute", "offense_level", "offense_date", "filing_date"]));
  });
});
