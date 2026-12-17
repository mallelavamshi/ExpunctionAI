/**
 * The time a request runs at. Real time, except that a seeding script (SEED_MODE) may set it with
 * the x-seed-clock header so the sample firm's history lands on the days it should.
 * The firm is in Houston and a Worker's local time is UTC, so "today" is the day in America/Chicago.
 */
import type { Day } from "@expunction/judge";

export type Clock = { now(): string; today(): Day };

const CHICAGO = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });

/** The calendar day of an instant in America/Chicago, as YYYY-MM-DD. */
export const chicagoDay = (iso: string): Day => CHICAGO.format(new Date(iso)) as Day;

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

export function clockFrom(header: string | undefined, seedMode: boolean): Clock {
  const fixed = seedMode && header && ISO_INSTANT.test(header) && !Number.isNaN(Date.parse(header)) ? new Date(header).toISOString() : null;
  const now = () => fixed ?? new Date().toISOString();
  return { now, today: () => chicagoDay(now()) };
}

export const realClock: Clock = clockFrom(undefined, false);
