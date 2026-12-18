import { describe, expect, it } from "vitest";
import { dayOf } from "../src/lib.ts";

describe("dayOf", () => {
  it("gives a timestamp's day in Houston, not in UTC", () => {
    // 6:12 pm on Dec 17 in Houston is already Dec 18 in UTC.
    expect(dayOf("2026-12-18T00:12:00.000Z")).toBe("2026-12-17");
    expect(dayOf("2026-12-18T07:00:00.000Z")).toBe("2026-12-18");
    // daylight saving time: 11:30 pm on Jul 4 in Houston
    expect(dayOf("2026-07-05T04:30:00.000Z")).toBe("2026-07-04");
  });
});
