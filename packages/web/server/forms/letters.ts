/**
 * The firm's own letters around a filing, as plain text (packet.ts draws them as PDF pages):
 * - the cover letter to the district clerk that goes with the packet;
 * - after the order is signed, one letter to each office the order names, and one for private
 *   background-check companies (Tex. Gov't Code § 411.0851).
 * Pure: no PDF code, so the API can list the letters without loading pdf-lib.
 */
import type { Day } from "@expunction/judge";
import { agencyKey } from "../directory.ts";
import { formTitle } from "./catalog.ts";
import type { AgencyLine, FilingData, FirmInfo } from "./data.ts";
import { packetForms } from "./forms.ts";

export type LetterKind = "cover" | "agency" | "background";
export type Letter = {
  /** "cover-letter", an agency's category ("dps", "arresting_agency"), or "background-check". */
  key: string;
  kind: LetterKind;
  title: string;
  /** The recipient block, the office's name first. */
  to: string[];
  re: string;
  /** Paragraphs, the salutation first. */
  lines: string[];
  enclosures: string[];
  firm: FirmInfo;
  date: Day;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** The day the order was signed: the first "granted" entry (letters sent later are recorded under the same status). */
export function grantedOn(history: { at: string; status: string; date?: string }[]): Day | null {
  const h = history.find((e) => e.status === "granted");
  return h ? (h.date ?? h.at.slice(0, 10)) : null;
}

/** "2026-12-15" → "December 15, 2026". */
export const longDate = (d: Day) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;

/** An envelope line "Office, 1 Main St, Suite 2, Angleton, TX 77515" as address lines, without the office's own name. */
function addressLines(a: AgencyLine): string[] {
  if (!a.mail) return ["[Mailing address: add it in Firm settings]"];
  // The office's own name can hold commas ("Texas Department of Public Safety, Crime Records Service").
  let rest = a.mail.value;
  if (rest.toLowerCase().startsWith(a.name.toLowerCase())) rest = rest.slice(a.name.length).replace(/^[,\s]+/, "");
  const parts = rest.split(/,\s*/).filter(Boolean);
  if (parts.length && agencyKey(parts[0]!) === agencyKey(a.name)) parts.shift();
  const last = parts.length >= 2 && /^[A-Z]{2}\s+\d{5}/.test(parts.at(-1)!) ? [`${parts.at(-2)}, ${parts.at(-1)}`] : [];
  const body = last.length ? parts.slice(0, -2) : parts;
  return [...(body.length ? [body.join(", ")] : []), ...last];
}

const remedyName = (d: FilingData) => (d.remedy === "expunction" ? "expunction" : "nondisclosure");
const clientName = (d: FilingData) => d.petitioner.name?.value ?? "our client";

const signature = (f: FirmInfo) => ["Sincerely,", `${f.lawyer}\nAttorney for Petitioner\nState Bar No. ${f.barNumber}\n${f.name}\n${f.phone} · ${f.email}`];

/**
 * Where the petition is filed: an expunction with the county's district clerk (art. 55A.253); a
 * nondisclosure with the clerk of the court that placed the client on deferred adjudication.
 */
export function filingClerk(d: FilingData): AgencyLine | null {
  const courtClerk = d.agencies.find((a) => a.category === "clerk") ?? null;
  return d.remedy === "expunction" ? (d.districtClerk ?? courtClerk) : courtClerk;
}

export const coverLetterTitle = (d: FilingData) => `Cover letter to the ${/district clerk/i.test(filingClerk(d)?.name ?? "District Clerk") ? "district clerk" : "clerk"}`;

export function clerkCoverLetter(d: FilingData, opts: { today: Day; exhibits: boolean; causeNumber?: string }): Letter {
  const clerk = filingClerk(d);
  const to = clerk ? [clerk.name, ...addressLines(clerk)] : [`${d.countyName ?? "[County]"} District Clerk`, "[Mailing address: add it in Firm settings]"];
  const seen = new Map<string, number>();
  const enclosures = packetForms(d).map((inst) => {
    const n = (seen.get(inst.formId) ?? 0) + 1;
    seen.set(inst.formId, n);
    return n > 1 ? `${formTitle(inst.formId)} (copy ${n})` : formTitle(inst.formId);
  });
  if (opts.exhibits) enclosures.push("Exhibits: the disposition records from the case file");
  const ask =
    d.remedy === "expunction"
      ? "Please file the petition and set it for hearing no sooner than the 30th day after filing, as Tex. Code Crim. Proc. art. 55A.254 requires. The same article has the court give each official, agency or other governmental entity named in the petition notice of the hearing; the notice of hearing is enclosed for that purpose."
      : "Please file the petition and forward it to the court for its consideration.";
  return {
    key: "cover-letter",
    kind: "cover",
    title: coverLetterTitle(d),
    to,
    re: `Re: Petition for ${d.remedy === "expunction" ? "Expunction of Criminal Records" : "Order of Nondisclosure"} of ${clientName(d)}; Cause No. ${opts.causeNumber ?? "to be assigned"}`,
    lines: [
      "Dear Clerk:",
      "Enclosed for filing through eFileTexas, on behalf of our client, the petitioner, are the documents listed below.",
      ask,
      "Please send our office the cause number and, once it is set, the hearing date. Thank you for your help.",
      ...signature(d.firm),
    ],
    enclosures,
    firm: d.firm,
    date: opts.today,
  };
}

/**
 * The letters after the order is signed: one to each office the order names (for a nondisclosure,
 * DPS, which notifies the rest under § 411.075), apart from the court and the clerk it was filed
 * with, who send the order themselves; and one for private background-check companies.
 */
export function afterOrderLetters(d: FilingData, opts: { today: Day; grantedOn: Day; causeNumber?: string }): Letter[] {
  const cause = opts.causeNumber ?? "[cause number]";
  const signed = longDate(opts.grantedOn);
  const order = `order of ${remedyName(d)}`;
  const filedWith = filingClerk(d);
  const offices = d.agencies.filter((a) => (d.remedy === "expunction" ? a.category !== "court" && !(filedWith && agencyKey(a.name) === agencyKey(filedWith.name)) : a.category === "dps"));
  const toOffice = (a: AgencyLine): Letter => ({
    key: a.category,
    kind: "agency",
    title: `Letter to ${a.name}`,
    to: [a.name, ...addressLines(a)],
    re: `Re: Order of ${d.remedy === "expunction" ? "Expunction" : "Nondisclosure"} for ${clientName(d)}; Cause No. ${cause}, signed ${signed}`,
    lines: [
      "To the records custodian:",
      `On ${signed}, the court signed the enclosed ${order} in Cause No. ${cause} for our client, ${clientName(d)}. The order names your office.`,
      d.remedy === "expunction"
        ? "Under Chapter 55A of the Texas Code of Criminal Procedure and the order itself, please return or destroy the records of this arrest as the order directs, and do not release them."
        : "Under Subchapter E-1 of Chapter 411 of the Texas Government Code and the order itself, please do not disclose the criminal history record information the order covers, except as the law allows.",
      "The clerk sends a certified copy of the order to each office it names. We write as well so you have our details: please let us know in writing once your office has complied, so we can tell our client.",
      ...signature(d.firm),
    ],
    enclosures: [`Copy of the ${order}`],
    firm: d.firm,
    date: opts.today,
  });
  const background: Letter = {
    key: "background-check",
    kind: "background",
    title: "Letter to a background-check company",
    to: ["Compliance Department", "[Company name and mailing address]"],
    re: `Re: Order of ${d.remedy === "expunction" ? "Expunction" : "Nondisclosure"} for ${clientName(d)}; Cause No. ${cause}, signed ${signed}`,
    lines: [
      "To the compliance department:",
      `Our client, ${clientName(d)}, has obtained the enclosed ${order}, signed on ${signed} in Cause No. ${cause}.`,
      "Texas Government Code § 411.0851 requires a business that compiles and disseminates criminal history record information to destroy, and not disseminate, information it holds about a matter once it has notice that an order of expunction or nondisclosure covers it. Please take this letter and the enclosed order as that notice, remove the record from your files, and confirm in writing once you have.",
      ...signature(d.firm),
    ],
    enclosures: [`Copy of the ${order}`],
    firm: d.firm,
    date: opts.today,
  };
  return [...offices.map(toOffice), background];
}
