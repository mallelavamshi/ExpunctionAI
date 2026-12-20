import type { CaseView, Stage } from "./api.ts";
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

/** Lead stages in pipeline order; "denied" sits after "granted" so it still counts as filed. */
export const STAGE_ORDER: Stage[] = ["new", "drafted", "contacted", "opened", "verified", "said_yes", "paid", "drafting", "filed", "hearing_set", "granted", "denied"];
const rank = (s: Stage) => STAGE_ORDER.indexOf(s);

export type FunnelStep = { label: string; n: number; href: string };

/**
 * How many clients reached each step, counting everyone at or past it, so each number is at most the
 * one above. Home's "From file to order" and the top of Leads both show exactly these.
 */
export function funnelCounts(cases: CaseView[]): FunnelStep[] {
  const reached = (from: Stage) => cases.filter((c) => rank(c.lead.stage) >= rank(from)).length;
  return [
    { label: "Screened", n: cases.length, href: "#/library" },
    { label: "Have a result to offer", n: cases.filter((c) => c.lead.canContact || rank(c.lead.stage) >= rank("contacted")).length, href: "#/outreach" },
    { label: "Emailed", n: reached("contacted"), href: "#/outreach?tab=sent" },
    { label: "Opened their link", n: reached("opened"), href: "#/leads?stage=opened" },
    { label: "Confirmed identity", n: reached("verified"), href: "#/leads?stage=verified" },
    { label: "Said yes", n: reached("said_yes"), href: "#/leads?stage=said_yes" },
    { label: "Paid", n: reached("paid"), href: "#/payments" },
    { label: "Filed in court", n: reached("filed"), href: "#/court" },
    { label: "Granted", n: cases.filter((c) => c.lead.stage === "granted").length, href: "#/court" },
  ];
}

export type StageGroup = { id: Stage; label: string; next: string; cases: CaseView[] };

const GROUPS: { id: Stage; label: string; stages: Stage[]; next: string }[] = [
  { id: "contacted", label: "Emailed", stages: ["contacted"], next: "Waiting for them to open the link" },
  { id: "opened", label: "Opened", stages: ["opened"], next: "Waiting for them to confirm who they are" },
  { id: "verified", label: "Saw result", stages: ["verified"], next: "Waiting for a yes" },
  { id: "said_yes", label: "Said yes", stages: ["said_yes"], next: "Waiting for payment" },
  { id: "paid", label: "Paid", stages: ["paid"], next: "Start the petition" },
  { id: "drafting", label: "Drafting", stages: ["drafting"], next: "Petition in progress or approved" },
  { id: "filed", label: "Filed", stages: ["filed", "hearing_set"], next: "With the court" },
  { id: "granted", label: "Decided", stages: ["granted", "denied"], next: "The judge ruled" },
];

/** Where clients stand now, one group per stage tile on Leads; each client is in exactly one group (or none, before the first email). */
export function stageGroups(cases: CaseView[]): StageGroup[] {
  return GROUPS.map(({ stages, ...g }) => ({ ...g, cases: cases.filter((c) => stages.includes(c.lead.stage)) }));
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
