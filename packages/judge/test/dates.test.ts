import { describe, expect, it } from "vitest";
import { addDays, addMonths, addPeriod, addYears, daysBetween, isDay } from "../src/dates.ts";

describe("dates", () => {
  it("adds days across months and years", () => {
    expect(addDays("2021-10-06", 128)).toBe("2022-02-11");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("keeps the day of the month, clamping short months", () => {
    expect(addYears("2025-12-18", 1)).toBe("2026-12-18");
    expect(addYears("2024-02-29", 1)).toBe("2025-02-28");
    expect(addYears("2024-02-29", 4)).toBe("2028-02-29");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
  });

  it("counts days between", () => {
    expect(daysBetween("2021-03-05", "2021-08-12")).toBe(160);
    expect(daysBetween("2026-12-14", "2026-12-18")).toBe(4);
  });

  it("reads supervision periods", () => {
    expect(addPeriod("2018-11-02", "12 months")).toBe("2019-11-02");
    expect(addPeriod("2020-01-01", "2 years")).toBe("2022-01-01");
    expect(addPeriod("2020-01-01", "180 days")).toBe("2020-06-29");
    expect(addPeriod("2020-01-01", "until further order")).toBeNull();
  });

  it("accepts only real days", () => {
    expect(isDay("2026-12-18")).toBe(true);
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("12/18/2026")).toBe(false);
  });
});
