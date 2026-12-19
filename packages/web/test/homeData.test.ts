import { describe, expect, it } from "vitest";
import type { CaseView } from "../src/api.ts";
import { countSeries, funnelCounts, stageGroups, standing, stepSeries } from "../src/homeData.ts";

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

const lead = (stage: string, canContact = true) => ({ caseId: stage, lead: { stage, canContact, petitions: [] } }) as unknown as CaseView;

describe("the funnel Home and Leads share", () => {
  const cases = [lead("new", false), lead("new"), lead("contacted"), lead("opened"), lead("verified"), lead("said_yes"), lead("paid"), lead("drafting"), lead("filed"), lead("hearing_set"), lead("granted"), lead("denied")];

  it("counts everyone who reached each step, so the numbers only fall", () => {
    const f = funnelCounts(cases);
    expect(f.map((s) => [s.label, s.n])).toEqual([
      ["Screened", 12],
      ["Have a result to offer", 11],
      ["Emailed", 10],
      ["Opened their link", 9],
      ["Confirmed identity", 8],
      ["Said yes", 7],
      ["Paid", 6],
      ["Filed in court", 4],
      ["Granted", 1],
    ]);
    for (let i = 1; i < f.length; i++) expect(f[i]!.n).toBeLessThanOrEqual(f[i - 1]!.n);
  });

  it("counts a client whose petition is being drafted under Paid", () => {
    expect(funnelCounts([lead("drafting")]).find((s) => s.label === "Paid")!.n).toBe(1);
  });

  it("splits clients by where they stand now, each in one group", () => {
    const g = stageGroups(cases);
    expect(g.map((x) => [x.label, x.cases.length])).toEqual([
      ["Emailed", 1],
      ["Opened", 1],
      ["Saw result", 1],
      ["Said yes", 1],
      ["Paid", 1],
      ["Drafting", 1],
      ["Filed", 2],
      ["Decided", 2],
    ]);
  });
});
