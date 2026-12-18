import type { ChargeSummary, Finding, Remedy, Status, Track } from "@expunction/judge";
import type { CaseView } from "../server/api.ts";
import { maskId } from "../server/identity.ts";

export type Day = string;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_MS = 86_400_000;

const parts = (d: Day) => d.split("-").map(Number) as [number, number, number];
const utc = (d: Day) => {
  const [y, m, dd] = parts(d);
  return Date.UTC(y, m - 1, dd);
};
const isIso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const daysBetween = (a: Day, b: Day) => Math.round((utc(b) - utc(a)) / DAY_MS);
export const addDays = (d: Day, n: number): Day => new Date(utc(d) + n * DAY_MS).toISOString().slice(0, 10);

/** True when asOf is a day after today. Any day other than today (before or after) pauses actions. */
export const lookingAhead = (asOf: Day, today: Day): boolean => daysBetween(today, asOf) > 0;

const HOUSTON = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });

/** A timestamp's day where the firm is (America/Chicago), as YYYY-MM-DD. */
export const dayOf = (at: string): Day => HOUSTON.format(new Date(at));

export function fmtDay(d: Day | null | undefined): string {
  if (!d) return "—";
  const [y, m, dd] = parts(d);
  return `${MONTHS[m - 1]} ${dd}, ${y}`;
}

/** "Dec 18", with the year only when it differs from asOf's. */
export function fmtShort(d: Day, asOf?: Day): string {
  const [y, m, dd] = parts(d);
  return asOf && parts(asOf)[0] === y ? `${MONTHS[m - 1]} ${dd}` : `${MONTHS[m - 1]} ${dd}, ${y}`;
}

/** "January 21, 2027" */
export function fmtFull(d: Day | null | undefined): string {
  if (!d) return "a date to be set";
  const [y, m, dd] = parts(d);
  return `${MONTHS_LONG[m - 1]} ${dd}, ${y}`;
}

export function fmtLong(d: Day): string {
  const [, m, dd] = parts(d);
  return `${WEEKDAYS[new Date(utc(d)).getUTCDay()]}, ${MONTHS_LONG[m - 1]} ${dd}`;
}

export const monthDay = (d: Day) => ({ month: MONTHS[parts(d)[1] - 1]!, day: parts(d)[2] });

export function relative(asOf: Day, d: Day): string {
  const n = daysBetween(asOf, d);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  const abs = Math.abs(n);
  const span = abs < 60 ? plural(abs, "day") : abs < 730 ? plural(Math.round(abs / 30.44), "month") : plural(Math.floor(abs / 365.25), "year");
  return n > 0 ? `in ${span}` : `${span} ago`;
}

export const REMEDY: Record<Remedy, string> = { expunction: "Expunction", nondisclosure: "Nondisclosure" };

export const TRACK: Record<Track, string> = {
  not_filed: "No charge filed",
  no_billed: "No-billed",
  dismissed: "Dismissed",
  acquitted: "Acquitted",
  deferred: "Deferred adjudication",
  convicted: "Convicted",
  pending: "Still pending",
  unknown: "Outcome not found",
};

export const LEVEL: Record<string, string> = {
  capital: "Capital felony",
  felony_1: "First-degree felony",
  felony_2: "Second-degree felony",
  felony_3: "Third-degree felony",
  state_jail: "State jail felony",
  class_a: "Class A",
  class_b: "Class B",
  class_c: "Class C",
};

export const DOC: Record<string, string> = {
  booking_sheet: "an arrest record",
  charging_instrument: "charging instrument",
  dismissal_order: "dismissal order",
  acquittal_judgment: "judgment of acquittal",
  judgment_of_conviction: "judgment of conviction",
  deferred_adjudication_order: "deferred adjudication order",
  discharge_order: "order of discharge",
  charge_declined: "charge refusal",
  dps_criminal_history: "criminal history",
  docket_sheet: "docket sheet",
  intake_sheet: "intake sheet",
  other: "other document",
};

export const FIELD: Record<string, string> = {
  person_name: "Name",
  date_of_birth: "Date of birth",
  arrest_date: "Arrest date",
  arresting_agency: "Arresting agency",
  booking_number: "Booking number",
  cause_number: "Cause number",
  court: "Court",
  county: "County",
  offense: "Offense",
  statute: "Statute",
  offense_level: "Offense level",
  offense_date: "Offense date",
  filing_date: "Filing date",
  plea: "Plea",
  plea_date: "Plea date",
  supervision_period: "Supervision",
  disposition: "Outcome",
  disposition_date: "Outcome date",
  dismissal_reason: "Dismissal reason",
  sentence: "Sentence",
  sex: "Sex",
  race: "Race",
  dl_number: "Driver's license",
  ssn: "Social Security number",
  address_at_arrest: "Address at arrest",
  sid: "State ID (SID)",
  trn: "DPS tracking number (TRN)",
  aliases: "Other names",
  judge: "Judge",
};

const DISPOSITION: Record<string, string> = {
  dismissed: "Dismissed",
  acquitted: "Acquitted",
  convicted: "Convicted",
  deferred_adjudication: "Deferred adjudication",
  discharged: "Discharged",
  no_billed: "No-billed",
  not_filed: "Not filed",
  pending: "Pending",
  other: "Other",
};

const ACRONYMS = new Set(["DWI", "BWI", "DPS", "PD", "DA", "TX", "ID", "II", "III"]);

/** "CRIMINAL TRESPASS" → "Criminal trespass"; leaves mixed-case text alone. */
export function sentence(s: string | null | undefined): string {
  if (!s) return "";
  if (s !== s.toUpperCase()) return s;
  const words = s.toLowerCase().split(/(\s+|\/|-)/);
  const out = words.map((w) => (ACRONYMS.has(w.toUpperCase()) ? w.toUpperCase() : w)).join("");
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** Facts whose value is an ID number: screens show only the last four digits. */
export const isIdField = (field: string) => field === "ssn" || field === "dl_number";

export function fieldValue(field: string, value: string): string {
  if (isIdField(field)) return maskId(value);
  if ((field.endsWith("_date") || field === "date_of_birth") && isIso(value)) return fmtDay(value);
  if (field === "offense_level") return LEVEL[value] ?? value;
  if (field === "disposition") return DISPOSITION[value] ?? value;
  if (field === "offense" || field === "arresting_agency" || field === "court") return sentence(value);
  return value;
}

/** A fact's quote with an ID number's digits masked the same way as its value. */
export function maskQuote(field: string, value: string, quote: string): string {
  if (!isIdField(field)) return quote;
  if (value && quote.includes(value)) return quote.replaceAll(value, maskId(value));
  return quote.replace(/\d[\d\s-]{3,}\d/g, (run) => maskId(run));
}

export function initials(name: string | null | undefined): string {
  const w = (name ?? "?").split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w.length > 1 ? (w.at(-1)?.[0] ?? "") : "")).toUpperCase();
}

/** Models that are not open-weight models served on Fireworks. */
export const isClosedModel = (m: string) => /^(claude|gpt-|o[1-9]-|anthropic|openai)/i.test(m);
export const modelName = (m: string) => m.replace(/-\d{4}(?=-|$)/, "");

export type Tone = "green" | "violet" | "blue" | "amber" | "pink" | "grey";

export function statusPill(status: Status, eligibleOn: Day | null, asOf: Day, unconfirmed = 0): { tone: Tone; text: string } {
  switch (status) {
    case "eligible":
      return { tone: "green", text: eligibleOn === asOf ? "Eligible today" : "Eligible now" };
    case "waiting":
      return { tone: "blue", text: eligibleOn ? `Eligible ${fmtShort(eligibleOn, asOf)}` : "Waiting" };
    case "confirm_facts":
      return { tone: "amber", text: `Confirm ${plural(unconfirmed, "fact")}` };
    case "needs_review":
      return { tone: "amber", text: "Needs review" };
    case "missing_facts":
      return { tone: "pink", text: "Missing facts" };
    case "not_eligible":
      return { tone: "grey", text: "Not eligible" };
  }
}

/** One line on when a finding opens, e.g. "Eligible on Dec 18, 2026 · in 3 days". */
export function whenText(f: Finding, asOf: Day): string {
  const on = f.eligibleOn;
  const opens = !on ? "" : on <= asOf ? (on === asOf ? "eligible today" : `eligible since ${fmtDay(on)}`) : `eligible on ${fmtDay(on)} · ${relative(asOf, on)}`;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  switch (f.status) {
    case "eligible":
    case "waiting":
      return cap(opens);
    case "not_eligible":
      return "Not eligible";
    case "confirm_facts":
      return f.outcome === "not_eligible" ? "If the facts hold: not eligible" : opens ? `If the facts hold: ${opens}` : "Confirm the facts to decide";
    case "needs_review":
      return opens ? `The rules say ${opens}, but this needs your judgment` : "This needs your judgment";
    case "missing_facts":
      return `Can't decide yet: no document gave the ${f.missing.join(", ")}`;
  }
}

export const RANK: Record<Status, number> = { eligible: 0, waiting: 1, confirm_facts: 2, needs_review: 3, missing_facts: 4, not_eligible: 5 };

export type Bucket = "now" | "later" | "needs" | "missing" | "no";

export function bucketOf(status: Status | undefined): Bucket {
  if (!status) return "missing";
  return ({ eligible: "now", waiting: "later", confirm_facts: "needs", needs_review: "needs", missing_facts: "missing", not_eligible: "no" } as const)[status];
}

export const chargesOf = (c: CaseView) => c.judgment.arrests.flatMap((a) => a.charges);
export const nameOf = (c: CaseView) => c.judgment.person.name ?? c.caseId;

/** The finding behind the case's best result. */
export function bestOf(c: CaseView): { charge: ChargeSummary; finding: Finding } | null {
  const best = c.judgment.best;
  if (!best) return null;
  const charge = chargesOf(c).find((ch) => ch.id === best.chargeId);
  const finding = charge?.findings.find((f) => f.remedy === best.remedy);
  return charge && finding ? { charge, finding } : null;
}

/** The most useful finding for one charge, ranked the way the judge ranks a case's best. */
export function topFinding(charge: ChargeSummary): Finding | null {
  return [...charge.findings].sort((a, b) => RANK[a.status] - RANK[b.status] || (a.remedy === "expunction" ? -1 : 1))[0] ?? null;
}

export function offenseLabel(ch: ChargeSummary): string {
  const name = sentence(ch.offense) || "Unknown offense";
  return ch.level && LEVEL[ch.level] ? `${name}, ${LEVEL[ch.level]}` : name;
}

/** Library row text: what the case was and how it ended. */
export function caseLine(c: CaseView): { title: string; sub: string } {
  const charges = chargesOf(c);
  const first = charges[0];
  if (!first) return { title: "No charges found", sub: "The reader found no charge in these documents" };
  if (charges.length === 1) {
    return { title: offenseLabel(first), sub: `${TRACK[first.ended]}${first.endedOn ? ` ${first.endedOn.slice(0, 4)}` : ""}` };
  }
  const names = [...new Set(charges.map((ch) => sentence(ch.offense) || "Unknown offense"))];
  const title = names.length === 2 ? `${names[0]} and ${names[1]!.toLowerCase()}` : `${names[0]} and ${plural(names.length - 1, "more charge")}`;
  const arrests = c.judgment.arrests.length;
  return { title, sub: arrests === 1 ? `${plural(charges.length, "charge")}, one arrest` : `${plural(charges.length, "charge")}, ${plural(arrests, "arrest")}` };
}

export function countyOf(c: CaseView): string {
  const county = chargesOf(c).find((ch) => ch.county)?.county ?? null;
  return county ? sentence(county).replace(/\s+county$/i, "") : "—";
}

/** Dates inside the rules' reasons, "2020-02-10" → "Feb 10, 2020". */
export const prettyDates = (s: string) => s.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (d) => fmtDay(d));

/** Library tabs by best result, except "needs" and "missing", which hold any client with such an open item. */
export function inLibraryTab(c: CaseView, id: Bucket | "all"): boolean {
  if (id === "all") return true;
  const open = openItems(c);
  if (id === "needs") return open.some((o) => o.finding.status !== "missing_facts");
  if (id === "missing") return !c.judgment.best || open.some((o) => o.finding.status === "missing_facts");
  return bucketOf(c.judgment.best?.status) === id;
}

/** Charges whose best finding waits on the lawyer: facts to confirm, a question of law, or a missing fact. */
export function openItems(c: CaseView): { charge: ChargeSummary; finding: Finding }[] {
  return chargesOf(c).flatMap((charge) => {
    const finding = topFinding(charge);
    return finding && (finding.status === "confirm_facts" || finding.status === "needs_review" || finding.status === "missing_facts") ? [{ charge, finding }] : [];
  });
}

/** A private portal link inside a sent email, whatever site address it was stored with. */
const PORTAL_LINK = /https?:\/\/\S*?\/app\/#\/portal\/([a-z0-9_]+)/g;

/**
 * An email body split into text and its private portal links, each pointing at this site
 * (`origin`), so a link stored by another host (the seed's) still reads and opens correctly.
 */
export function withPortalLinks(body: string, origin: string): (string | { token: string; url: string })[] {
  const out: (string | { token: string; url: string })[] = [];
  let at = 0;
  for (const m of body.matchAll(PORTAL_LINK)) {
    if (m.index > at) out.push(body.slice(at, m.index));
    out.push({ token: m[1]!, url: `${origin}/app/#/portal/${m[1]}` });
    at = m.index + m[0].length;
  }
  if (at < body.length) out.push(body.slice(at));
  return out;
}
