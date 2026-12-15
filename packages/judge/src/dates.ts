/** A calendar day, "YYYY-MM-DD". Math runs in UTC so a time zone never moves a day. */
export type Day = string;

const DAY_MS = 86_400_000;
const pad = (n: number, width = 2) => String(n).padStart(width, "0");
const toMs = (d: Day) => Date.parse(`${d}T00:00:00Z`);
const fromMs = (ms: number): Day => new Date(ms).toISOString().slice(0, 10);

/** True for a real calendar day written as YYYY-MM-DD (rejects 2026-02-30). */
export function isDay(s: unknown): s is Day {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = toMs(s);
  return !Number.isNaN(ms) && fromMs(ms) === s;
}

export const addDays = (d: Day, n: number): Day => fromMs(toMs(d) + n * DAY_MS);

/**
 * The same day of the month n months later, or that month's last day when it is shorter,
 * so a year after Feb 29 is Feb 28 (Tex. Gov't Code § 311.014(c)).
 */
export function addMonths(d: Day, n: number): Day {
  const [y, m, day] = d.split("-").map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) + n;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${pad(year, 4)}-${pad(month)}-${pad(Math.min(day, last))}`;
}

export const addYears = (d: Day, n: number): Day => addMonths(d, 12 * n);

/** Whole days from a to b (positive when b is later). */
export const daysBetween = (a: Day, b: Day): number => Math.round((toMs(b) - toMs(a)) / DAY_MS);

export const laterOf = (a: Day, b: Day): Day => (a > b ? a : b);

/** Today on this machine's calendar. */
export function today(): Day {
  const now = new Date();
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The day a period such as "12 months", "2 years" or "180 days" ends, or null if it can't be read. */
export function addPeriod(d: Day, text: string): Day | null {
  const m = text.match(/(\d+)\s*(day|month|year)/i);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2]!.toLowerCase();
  return unit === "day" ? addDays(d, n) : unit === "month" ? addMonths(d, n) : addYears(d, n);
}
