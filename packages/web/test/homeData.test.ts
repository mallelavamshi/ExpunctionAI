import { describe, expect, it } from "vitest";
import { countSeries, standing, stepSeries } from "../src/homeData.ts";

const up = (name: string, eligibleOn: string, review = false) => ({ name, eligibleOn, review });

describe("home numbers", () => {
  it("steps climb one per date inside 90 days", () => {
    const s = stepSeries("2026-12-15", 10, [up("Priya", "2026-12-18"), up("Kofi", "2027-01-06"), up("Late", "2027-04-01")]);
    expect(s.map((p) => [p.day, p.value])).toEqual([[0, 10], [3, 11], [22, 12]]);
  });

  it("clients on the same day share one step", () => {
    const s = stepSeries("2026-12-15", 0, [up("A", "2027-01-06"), up("B", "2027-01-06")]);
    expect(s[1]).toEqual({ day: 22, value: 2, who: [up("A", "2027-01-06"), up("B", "2027-01-06")] });
  });

  it("day 90 is inside the window and the as-of day is not a step", () => {
    const s = stepSeries("2026-12-15", 1, [up("Edge", "2027-03-15"), up("Today", "2026-12-15")]);
    expect(s.map((p) => p.day)).toEqual([0, 90]);
  });

  it("no clients gives a flat line", () => {
    expect(stepSeries("2026-12-15", 0, [])).toEqual([{ day: 0, value: 0, who: [] }]);
  });

  it("standing counts buckets and the eligible share", () => {
    const st = standing(["now", "now", "later", "no"]);
    expect([st.now, st.later, st.needs, st.missing, st.no, st.total, st.pctNow]).toEqual([2, 1, 0, 0, 1, 4, 50]);
    expect(standing([]).pctNow).toBe(0);
  });

  it("countSeries counts dates up to each month end", () => {
    expect(countSeries(["2026-01-10", "2026-11-02", "2026-12-14"], "2026-12-15", 3)).toEqual([1, 2, 3]);
  });
});
