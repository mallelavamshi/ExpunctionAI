/**
 * When a client who was emailed is due a reminder. Shared by the Outreach page's "Follow-up due" list
 * and the server: no imports beyond the clock, so the page bundles it.
 */
import { chicagoDay } from "./clock.ts";

/** At most this many reminders after the first email. */
export const MAX_REMINDERS = 2;
/** Days after the last email when a client who never opened their link is due a reminder. */
export const UNOPENED_DAYS = 5;
/** Days after they opened it (or the last email, if later) when a client with no yes is due one. */
export const NO_YES_DAYS = 7;

export type FollowUpLead = {
  outreach?: { sentAt?: string; reminders?: { at: string }[] };
  portal?: { openedAt?: string; saidYesAt?: string };
  /** The firm has a payment for the client (a check, cash or waiver counts): no reminders then. */
  paid?: boolean;
};

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const latest = (xs: (string | undefined)[]) => xs.filter((x): x is string => !!x).sort().at(-1);

export function followUpDue(lead: FollowUpLead, today: string): boolean {
  const sentAt = lead.outreach?.sentAt;
  const reminders = lead.outreach?.reminders ?? [];
  if (!sentAt || lead.paid || lead.portal?.saidYesAt || reminders.length >= MAX_REMINDERS) return false;
  const lastEmail = latest([sentAt, ...reminders.map((r) => r.at)])!;
  const opened = lead.portal?.openedAt;
  if (!opened) return daysBetween(chicagoDay(lastEmail), today) >= UNOPENED_DAYS;
  return daysBetween(chicagoDay(latest([opened, lastEmail])!), today) >= NO_YES_DAYS;
}
