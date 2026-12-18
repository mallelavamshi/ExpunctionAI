/**
 * Shared fillers for the form maps: the small derivations every Texas expunction and nondisclosure
 * form needs. Each returns a Sourced value (so the app can show where it came from and, for facts,
 * the quote) or null when no trusted source gives it.
 */
import { agencyKey } from "../../directory.ts";
import type { AgencyCategory, AgencyLine, ChargeGround, CourtInfo, CourtKind, Dated, FilingData, Sourced } from "../data.ts";

/** A value the app derives from the facts but no document prints as such (initials, dates in boxes). */
export const derived = (value: string | null): Sourced | null => (value ? { value, origin: "fact" } : null);

/** What the firm itself does or knows (it attaches the exhibits, its own contact block). */
export const firmValue = (value: string | null): Sourced | null => (value ? { value, origin: "firm" } : null);

/**
 * The petitioner's contact lines, through counsel: the forms are written for people filing for
 * themselves, so the firm's office stands in for the client's mail, phone and e-mail.
 */
export const contact = (d: FilingData, what: "mail" | "street" | "cityStateZip" | "phone" | "email"): Sourced | null => {
  const [street, ...rest] = d.firm.address.split(/,\s*(?=[^,]+,\s*TX\b)/);
  const values = {
    mail: `c/o ${d.firm.name}, ${d.firm.address}`,
    street: `c/o ${d.firm.name}, ${street}`,
    cityStateZip: rest.join(", "),
    phone: d.firm.phone,
    email: d.firm.email,
  };
  return firmValue(values[what] || null);
};

/** One part of a date the forms print in separate boxes. */
export const part = (d: Dated | null, which: "month" | "day" | "year"): Sourced | null => derived(d?.parts[which] ?? null);

/** A date the form prints as one blank, m/d/y. */
export const mdy = (d: Dated | null): Sourced | null => (d ? { value: `${d.parts.month}/${d.parts.day}/${d.parts.year}`, origin: "fact", quote: d.fact?.quote } : null);

/** The charge in the i-th offense slot (0-based); null when the arrest had no such charge. */
export const chargeAt = (d: FilingData, i: number) => d.charges[i] ?? null;

/** The n-th additional arrest the exhibit form copy describes (copy 1 = the first additional arrest). */
export const exhibitArrest = (d: FilingData, copy = 1) => d.arrests[copy] ?? null;

/** The charge in the i-th offense slot of the exhibit form's arrest. */
export const exhibitCharge = (d: FilingData, copy: number, i: number) => exhibitArrest(d, copy)?.charges[i] ?? null;

/** One part of a charge's court, when the charge was in that kind of court: its number, county or city. */
export const courtPart = (court: CourtInfo | null | undefined, kind: CourtKind, what: "number" | "county" | "city"): Sourced | null => {
  if (!court || court.kind !== kind) return null;
  if (what === "number") return derived(court.number);
  if (what === "city") return derived(court.city);
  // The forms print "County, Texas" after this blank.
  return court.county ? { ...court.county, value: court.county.value.replace(/\s+county$/i, "") } : null;
};

/** Whether the i-th charge's ground is the one a printed box stands for. */
export const groundIs = (d: FilingData, i: number, ground: ChargeGround) => chargeAt(d, i)?.ground === ground;

/** Whether the printed d(1)-d(4) wait box applies to a not-filed charge, read from the rule's cite. */
export const waitBox = (d: FilingData, i: number, n: 1 | 2 | 3 | 4) => {
  const c = chargeAt(d, i);
  if (!c) return false;
  if (n === 4) return /55A\.054\b/.test(d.cite) || (c.ground === "limitations_passed" && /55A\.054/.test(d.cite));
  const m = /55A\.052\(a\)\((\d)\)/.exec(d.cite);
  return !!m && Number(m[1]) === n;
};

/** The office to serve in one of the form's categories. */
export const office = (d: FilingData, category: AgencyCategory) => d.agencies.find((a) => a.category === category) ?? null;

/** An office's name, sourced from the directory when it knows the office. */
export const officeName = (d: FilingData, category: AgencyCategory): Sourced | null => {
  const a = office(d, category);
  return a ? { value: a.name, origin: a.mail ? "directory" : "fact" } : null;
};

/** An office's envelope address; the directory's mail line already starts with the office's own name. */
export const officeMail = (d: FilingData, category: AgencyCategory): Sourced | null => office(d, category)?.mail ?? null;

/** An office's e-mail, or "N/A" (the form's instruction) when the directory knows the office but it publishes none. */
export const officeEmail = (d: FilingData, category: AgencyCategory): Sourced | null => office(d, category)?.email ?? null;

/**
 * The address for the forms' separate name and address blanks: the envelope line without its first
 * part when that part is just the office's name ("Harris County Clerk, P.O. Box 1525, …"). A first
 * part that adds a unit ("… Open Records Unit") stays: it's part of where the mail goes.
 */
export const mailWithoutName = (d: FilingData, category: AgencyCategory): Sourced | null => addressOf(office(d, category));

/** An office's envelope address without its leading name (see mailWithoutName). */
export const addressOf = (a: AgencyLine | null): Sourced | null => {
  if (!a?.mail) return null;
  const [first, ...rest] = a.mail.value.split(/,\s*/);
  const sameOffice = rest.length > 0 && agencyKey(first!) === agencyKey(a.name);
  return { value: sameOffice ? rest.join(", ") : a.mail.value, origin: "directory" };
};

/** The clerk's title, from the court's kind ("District Clerk" / "County Clerk"). */
export const clerkTitle = (d: FilingData): Sourced | null => derived(d.court?.kind === "district" ? "District Clerk" : d.court ? "County Clerk" : null);

/** The aliases, split as the forms' several blanks want them. */
export const aliasAt = (d: FilingData, i: number): Sourced | null => {
  const list = d.petitioner.aliases?.value.split(/[,;]\s*/).filter(Boolean) ?? [];
  return list[i] ? { value: list[i]!, origin: "fact", quote: d.petitioner.aliases?.quote } : null;
};

/** "Lake Jackson, Brazoria County", or just the county when the arrest had no city. */
export const arrestPlace = (d: FilingData): Sourced | null => {
  const a = d.arrests[0]!;
  if (a.city && d.countyName) return { value: `${a.city}, ${d.countyName}`, origin: "fact" };
  return d.county ? { value: d.countyName ?? d.county.value, origin: "fact" } : null;
};


/** A checkbox that is never ticked by guess: the "I do not have a …" boxes stay for the lawyer. */
export const never = () => false;

/**
 * Whether a statute is in the Penal Code chapters that wait longer for nondisclosure (20, 21, 22,
 * 25, 42, 43, 46; and 71 for the 411.072 bar), read from the statute as the documents wrote it.
 * False when the statute is unknown: the box is then left for the lawyer rather than ticked.
 */
export function slowChapter(statute: string | null, with71: boolean): boolean {
  const m = statute ? /(?:penal code|p\.?c\.?)[^\d]*(\d+)\.\d+/i.exec(statute) : null;
  if (!m) return false;
  const chapters = [20, 21, 22, 25, 42, 43, 46, ...(with71 ? [71] : [])];
  return chapters.includes(Number(m[1]));
}

/** "400" → "400th", "1" → "1st", "12" → "12th": a court's number as the forms' sentences read it. */
export function ordinal(n: string): string {
  const v = Number(n);
  if (!Number.isInteger(v)) return n;
  const teen = v % 100 >= 11 && v % 100 <= 13;
  return `${v}${teen ? "th" : ["th", "st", "nd", "rd"][v % 10] ?? "th"}`;
}
