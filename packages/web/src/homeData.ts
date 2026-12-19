import type { CaseView } from "./api.ts";
import { addDays, daysBetween, type Bucket, type Day } from "./lib.ts";

export type Upcoming = { name: string; eligibleOn: Day; review: boolean };
export type Step = { day: number; value: number; who: Upcoming[] };
export type Standing = Record<Bucket, number> & { total: number; pctNow: number };

/** Eligible count over the next `days` days: one step per date, same-day clients share it. The as-of day is already in startCount. */
export function stepSeries(asOf: Day, startCount: number, upcoming: Upcoming[], days = 90): Step[] {
  const byDay = new Map<number, Upcoming[]>();
  for (const u of upcoming) {
    const day = daysBetween(asOf, u.eligibleOn);
    if (day <= 0 || day > days) continue;
    byDay.set(day, [...(byDay.get(day) ?? []), u]);
  }
  const steps: Step[] = [{ day: 0, value: startCount, who: [] }];
  let value = startCount;
  for (const day of [...byDay.keys()].sort((a, b) => a - b)) {
    const who = byDay.get(day)!;
    value += who.length;
    steps.push({ day, value, who });
  }
  return steps;
}

export function standing(buckets: Bucket[]): Standing {
  const st: Standing = { now: 0, later: 0, needs: 0, missing: 0, no: 0, total: buckets.length, pctNow: 0 };
  for (const b of buckets) st[b]++;
  st.pctNow = st.total ? Math.round((st.now / st.total) * 100) : 0;
  return st;
}

/** For each of the last `months` month-ends up to asOf (the last point is asOf itself), how many dates fall on or before it. */
export function countSeries(dates: Day[], asOf: Day, months = 12): number[] {
  const [y, m] = asOf.split("-").map(Number) as [number, number];
  const points: Day[] = [];
  for (let k = months - 1; k >= 1; k--) {
    // Day 0 of the following month is the last day of month m - k.
    points.push(addDays(new Date(Date.UTC(y, m - k, 1)).toISOString().slice(0, 10), -1));
  }
  points.push(asOf);
  return points.map((p) => dates.filter((d) => d <= p).length);
}

export const STAGE_LABEL: Record<CaseView["lead"]["stage"], string> = {
  new: "Ready to contact",
  drafted: "Email drafted",
  contacted: "Email sent",
  opened: "Email opened",
  verified: "Identity confirmed",
  said_yes: "Said yes",
  paid: "Paid",
  drafting: "Drafting the petition",
  filed: "Filed",
  hearing_set: "Hearing set",
  granted: "Granted",
  denied: "Denied",
};
