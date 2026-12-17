/**
 * Petition drafts, filled from the judged facts only. No AI writes the petition: Nexus Auto only
 * proofreads it afterwards (server/ai.ts). Anything the documents don't give is left as a
 * [bracketed placeholder] for the lawyer, never guessed.
 *
 * Expunction content follows Tex. Code Crim. Proc. art. 55A.253(a): the person's name, sex, race,
 * date of birth, driver's license and social security numbers and address at arrest; the offense;
 * the offense date; the arrest date; county (and city) of arrest; arresting agency; case number and
 * court; and every agency believed to hold records, with addresses.
 */
import { daysBetween, type ArrestSummary, type CaseJudgment, type ChargeSummary, type Finding } from "@expunction/judge";
import { monthDayYear } from "./checks.ts";
import { FIRM } from "./ai.ts";
import { agencyAddress, withoutOri, type Directory } from "./directory.ts";
import type { Identity } from "./identity.ts";

const LEVEL: Record<string, string> = {
  capital: "capital felony",
  felony_1: "first-degree felony",
  felony_2: "second-degree felony",
  felony_3: "third-degree felony",
  state_jail: "state jail felony",
  class_a: "Class A misdemeanor",
  class_b: "Class B misdemeanor",
  class_c: "Class C misdemeanor",
};

const ENDED: Record<ChargeSummary["ended"], string> = {
  not_filed: "no charge filed",
  no_billed: "no-billed by the grand jury",
  dismissed: "dismissed",
  acquitted: "acquitted",
  deferred: "deferred adjudication",
  convicted: "convicted",
  pending: "pending",
  unknown: "[disposition]",
};

const ASK = (what: string) => `[${what}]`;
const day = (d: string | null | undefined, what: string) => (d ? monthDayYear(d) : ASK(`${what}: not in the documents`));
/** "DEVON MCALLISTER" → "Devon McAllister", "SEAN O'BRIEN" → "Sean O'Brien"; a possessive stays lower case ("Sheriff's"). */
export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|[^a-z'])([a-z])/g, (_, pre: string, ch: string) => pre + ch.toUpperCase())
    .replace(/\b([OD])'([a-z])/g, (_, o: string, ch: string) => `${o}'${ch.toUpperCase()}`)
    .replace(/\bMc([a-z])/g, (_, ch: string) => `Mc${ch.toUpperCase()}`)
    .replace(/\bDept\b/, "Department");
}

/** How the day a case ended reads after "on <date>, the day of …". */
const ENDED_DAY: Partial<Record<ChargeSummary["ended"], string>> = {
  acquitted: "the acquittal",
  dismissed: "the dismissal",
  no_billed: "the no-bill",
  deferred: "the discharge and dismissal",
};
const entitledOn = (c: ChargeSummary, d: string) => `${monthDayYear(d)}${d === c.endedOn && ENDED_DAY[c.ended] ? `, the day of ${ENDED_DAY[c.ended]}` : ""}`;
/** A quotation closes the sentence: add the period unless the quoted words end in one. */
const quoted = (q: string) => `"${q}"${/[.!?]$/.test(q) ? "" : "."}`;
const county = (c: string | null) => (c ? `${titleCase(c.replace(/\s+county$/i, ""))} County` : ASK("county of arrest"));

/** The clerk assigns these when the petition is filed; they never block "ready". */
export const CLERK_BLANKS = ["[assigned by the district clerk]", "[court number, assigned at filing]"];

/** Every [blank] left in a petition that the lawyer must fill before it is ready, ignoring clerk blanks. */
export function blanksBlockingReady(text: string): string[] {
  return (text.match(/\[[^\]\n]{2,120}\]/g) ?? []).filter((b) => !CLERK_BLANKS.includes(b));
}

export const ATTEST_BLANK = "[lawyer to confirm against the client's full criminal history]";
export const ATTESTATION = "Counsel has reviewed Petitioner's criminal history as reported by the Texas Department of Public Safety.";

/** The attestation route's text change: the lawyer's criminal-history check replaces its blank. */
export function withAttestation(text: string): string {
  return text.replace(ATTEST_BLANK, ATTESTATION);
}

/** Puts the cause number the clerk assigns at filing into the petition caption. */
export function withCauseNumber(text: string, causeNumber: string): string {
  return text.replace("[assigned by the district clerk]", causeNumber);
}

/** The city of arrest when a city's own police department made it ("Houston Police Dept" → "Houston"). */
export function cityOfArrest(agency: string | null): string | null {
  const m = agency ? /^(.+?)\s+police\s+(department|dept\.?)$/i.exec(withoutOri(agency)) : null;
  if (!m || /universit|college|\bisd\b|school|airport|transit|metro|county|state/i.test(m[1]!)) return null;
  return titleCase(m[1]!);
}

const provided = (v: string | null | undefined) => (v && v.trim() ? v.trim() : ASK("client to provide"));
const barNumber = (dir: Directory) => (dir.barNumber.trim() ? dir.barNumber.trim() : ASK("bar number"));

/** One agency as the petition lists it: the directory's envelope address (it starts with the office's own name), or the name and a blank. */
function agencyEntry(dir: Directory, name: string, alt?: string): string {
  const addr = agencyAddress(dir, name) ?? (alt ? agencyAddress(dir, alt) : null);
  if (!addr) return `${name}, ${ASK("mailing and e-mail address")}`;
  // Many agencies publish no e-mail address; the mailing address alone is then what the law needs.
  return addr.email ? `${addr.mail}; ${addr.email}` : addr.mail;
}

function factValue(f: Finding, field: string): string | null {
  return f.facts.find((x) => x.field === field)?.value ?? null;
}

function pad(left: string, right: string, width = 46) {
  return `${left.padEnd(width)}§  ${right}`;
}

export type PetitionInput = { judgment: CaseJudgment; arrest: ArrestSummary; charge: ChargeSummary; finding: Finding };

export function findCharge(j: CaseJudgment, chargeId: string): { arrest: ArrestSummary; charge: ChargeSummary } | null {
  for (const arrest of j.arrests) for (const charge of arrest.charges) if (charge.id === chargeId) return { arrest, charge };
  return null;
}

export function draftPetition({ judgment, arrest, charge, finding, identity, directory }: PetitionInput & { identity: Identity; directory: Directory }): string {
  return finding.remedy === "expunction"
    ? expunction(judgment, arrest, charge, finding, identity, directory)
    : nondisclosure(judgment, charge, finding, identity, directory);
}

function people(j: CaseJudgment) {
  const name = j.person.name ? titleCase(j.person.name) : ASK("client's full name");
  return { name, upper: name.toUpperCase() };
}

const numbered = (lines: string[]) => lines.map((w, i) => `   ${i + 1}. ${w}`);
const on = (d: string | null) => (d ? ` on ${monthDayYear(d)}` : "");

/**
 * Formal grounds, built from the facts. (The judge's `why` lines are written for the lawyer's
 * screen, shortened and informal, so they never go into a court paper.)
 */
function expunctionGrounds(c: ChargeSummary, f: Finding): string[] {
  const reason = factValue(f, "dismissal_reason")?.replace(/\s+/g, " ").trim();
  const out: string[] = [];
  if (c.ended === "acquitted") out.push(`Petitioner was tried for the offense charged and acquitted${on(c.endedOn)}.`);
  else if (c.ended === "dismissed") out.push(`The charge was dismissed${on(c.endedOn)}.${reason ? ` The order of dismissal states the reason: ${quoted(reason)}` : ""}`);
  else if (c.ended === "no_billed") out.push(`The grand jury declined to indict Petitioner for the offense (no-bill)${on(c.endedOn)}.`);
  else if (c.ended === "not_filed") out.push("No indictment or information was filed for the offense arising from this arrest.");
  else out.push(`Disposition: ${ENDED[c.ended]}${on(c.endedOn)}.`);
  if (["dismissed", "no_billed", "not_filed"].includes(c.ended))
    out.push("Petitioner has been released from custody on this arrest. The charge did not result in a final conviction, is no longer pending, and did not result in court-ordered community supervision.");
  if (f.eligibleOn && /55A\.054\b/.test(f.rule.cite)) {
    const offenseOn = factValue(f, "offense_date");
    const filedOn = factValue(f, "filing_date");
    const pending = filedOn && c.endedOn ? `, from its filing on ${monthDayYear(filedOn)} to its ${c.ended === "dismissed" ? "dismissal" : "end"} on ${monthDayYear(c.endedOn)}` : "";
    out.push(
      `The limitations period for the offense has expired. The period ran from the date of the offense${offenseOn ? `, ${monthDayYear(offenseOn)},` : ","} not counting ${filedOn && c.endedOn ? `the ${daysBetween(filedOn, c.endedOn)} days` : "the time"} the charge was pending${pending} (Tex. Code Crim. Proc. art. 12.05(b)). A new prosecution has been barred since ${monthDayYear(f.eligibleOn)}.`,
    );
  }
  else if (f.eligibleOn) out.push(`Petitioner became entitled to expunction under ${f.rule.cite} on ${entitledOn(c, f.eligibleOn)}.`);
  return numbered(out);
}

function nondisclosureGrounds(c: ChargeSummary, f: Finding, who: string): string[] {
  const out: string[] = [];
  if (c.ended === "deferred")
    out.push(`${who} was placed on deferred adjudication community supervision for this offense, and the court discharged ${who} and dismissed the proceedings${on(c.endedOn)}.`);
  else if (c.ended === "convicted") out.push(`${who} was convicted of this offense${on(c.endedOn)}.`);
  else out.push(`Disposition: ${ENDED[c.ended]}${on(c.endedOn)}.`);
  if (f.eligibleOn) out.push(`${who} became entitled to this order under ${f.rule.cite} on ${entitledOn(c, f.eligibleOn)}.`);
  out.push(`${who} has not been convicted of or placed on deferred adjudication for any other offense that would bar this order under Section 411.074, Government Code, except fine-only traffic offenses. ${ATTEST_BLANK}`);
  return numbered(out);
}

function expunction(j: CaseJudgment, a: ArrestSummary, c: ChargeSummary, f: Finding, identity: Identity, directory: Directory): string {
  const { name, upper } = people(j);
  const where = county(c.county);
  const agency = a.agency ? titleCase(withoutOri(a.agency)) : ASK("arresting agency");
  const offense = c.offense ? `${c.offense}${c.level ? ` (${LEVEL[c.level] ?? c.level})` : ""}` : ASK("offense charged");
  // The finding lists only the facts its rule used; an acquittal doesn't need the offense date.
  const offenseDate = factValue(f, "offense_date") ?? c.offenseDate;
  const clerk = `${where} ${c.court && /district/i.test(c.court) ? "District Clerk" : "Clerk"}`;
  const verificationCounty = c.county ? titleCase(c.county.replace(/\s+county$/i, "")).toUpperCase() : ASK("county");
  const lines = [
    "DRAFT - FOR ATTORNEY REVIEW - FICTIONAL TEST DATA",
    "",
    `CAUSE NO. ${ASK("assigned by the district clerk")}`,
    "",
    pad("EX PARTE", "IN THE DISTRICT COURT OF"),
    pad("", `${where.toUpperCase()}, TEXAS`),
    pad(upper, ASK("court number, assigned at filing")),
    "",
    "VERIFIED PETITION FOR EXPUNCTION OF CRIMINAL RECORDS",
    "",
    "TO THE HONORABLE JUDGE OF THE COURT:",
    "",
    `Petitioner, ${name}, files this verified ex parte petition for expunction under Chapter 55A of the Texas Code of Criminal Procedure and shows the Court the following.`,
    "",
    "I. PETITIONER (art. 55A.253(a)(1))",
    `   Full name: ${name}`,
    `   Sex: ${provided(identity.sex)}`,
    `   Race: ${provided(identity.race)}`,
    `   Date of birth: ${day(j.person.dateOfBirth, "date of birth")}`,
    `   Driver's license number: ${provided(identity.dlNumber)}`,
    `   Social security number: ${provided(identity.ssn)}`,
    `   Address at the time of the arrest: ${provided(identity.address)}`,
    "",
    "II. THE ARREST AND CHARGE (art. 55A.253(a)(2)-(7))",
    `   Offense charged: ${offense}`,
    `   Date the offense was alleged to have been committed: ${day(offenseDate, "offense date")}`,
    `   Date of arrest: ${day(a.arrestDate, "arrest date")}`,
    `   County of arrest: ${where}; municipality: ${cityOfArrest(a.agency) ?? ASK("city of arrest, if any")}`,
    `   Arresting agency: ${agency}`,
    `   Case number and court: ${c.causeNumber ? `Cause No. ${c.causeNumber}` : "No case was filed"}${c.court ? `, ${c.court}` : ""}${c.causeNumber || c.court ? `, ${where}` : ""}`,
    "",
    `III. GROUNDS (${f.rule.cite})`,
    `   Petitioner is entitled to expunction of all records and files relating to this arrest under ${f.rule.cite}, because:`,
    ...expunctionGrounds(c, f),
    "",
    "IV. AGENCIES BELIEVED TO HOLD RECORDS (art. 55A.253(a)(8))",
    `   1. ${agencyEntry(directory, "Texas Department of Public Safety, Crime Records Service", "Texas Department of Public Safety")}`,
    `   2. ${agencyEntry(directory, agency)}`,
    `   3. ${agencyEntry(directory, `${where} Sheriff's Office`)}`,
    `   4. ${agencyEntry(directory, `${where} District Attorney's Office`)}`,
    `   5. ${agencyEntry(directory, clerk)}`,
    `   6. ${agencyEntry(directory, "Federal Bureau of Investigation, Criminal Justice Information Services Division")}`,
    "   7. Any other agency or private entity that holds records relating to this arrest.",
    "",
    "PRAYER",
    "   Petitioner asks the Court to set this petition for hearing, give notice to each agency listed above as the law requires, and, after the hearing, order all records and files relating to this arrest expunged.",
    "",
    "Respectfully submitted,",
    "",
    `${FIRM.lawyer}`,
    `State Bar No. ${barNumber(directory)}`,
    `${FIRM.name} (fictional)`,
    "Attorney for Petitioner",
    "",
    "VERIFICATION",
    `   STATE OF TEXAS     §`,
    `   COUNTY OF ${verificationCounty}  §`,
    `   Before me, the undersigned notary, appeared ${name}, who swore that the facts stated in this petition are true and correct.`,
    "",
    `   ______________________________          ______________________________`,
    `   ${name.padEnd(36)}Notary Public, State of Texas`,
    "",
    "   Sworn to and subscribed before me on ____________________.",
    "   My commission expires: ____________",
  ];
  return lines.join("\n");
}

function nondisclosure(j: CaseJudgment, c: ChargeSummary, f: Finding, identity: Identity, directory: Directory): string {
  const { name, upper } = people(j);
  const where = county(c.county);
  const automatic = /411\.072\b/.test(f.rule.cite);
  const who = automatic ? "Defendant" : "Petitioner";
  const offense = c.offense ? `${c.offense}${c.level ? ` (${LEVEL[c.level] ?? c.level})` : ""}` : ASK("offense");
  const title = automatic
    ? `REQUEST FOR ORDER OF NONDISCLOSURE UNDER SECTION 411.072, GOVERNMENT CODE`
    : `PETITION FOR ORDER OF NONDISCLOSURE OF CRIMINAL HISTORY RECORD INFORMATION (${f.rule.cite})`;
  const lines = [
    "DRAFT - FOR ATTORNEY REVIEW - FICTIONAL TEST DATA",
    "",
    `CAUSE NO. ${c.causeNumber ?? ASK("original cause number")}`,
    "",
    pad("THE STATE OF TEXAS", `IN THE ${(c.court ?? ASK("court that heard the case")).toUpperCase()}`),
    pad("V.", "OF"),
    pad(upper, `${where.toUpperCase()}, TEXAS`),
    "",
    title,
    "",
    "TO THE HONORABLE JUDGE OF THE COURT:",
    "",
    `${who}, ${name}, asks the Court for an order of nondisclosure of criminal history record information under Subchapter E-1, Chapter 411 of the Texas Government Code, and shows the following.`,
    "",
    "I. PERSON",
    `   Full name: ${name}`,
    `   Date of birth: ${day(j.person.dateOfBirth, "date of birth")}`,
    `   Driver's license number: ${provided(identity.dlNumber)}`,
    `   Social security number: ${provided(identity.ssn)}`,
    "",
    "II. THE OFFENSE",
    `   Offense: ${offense}`,
    `   Cause No. ${c.causeNumber ?? ASK("cause number")}, ${c.court ?? ASK("court")}, ${where}`,
    c.ended === "deferred"
      ? `   Disposition: deferred adjudication community supervision; discharged and the proceedings dismissed${on(c.endedOn)}`
      : `   Disposition: ${ENDED[c.ended]}${c.endedOn ? `, ${monthDayYear(c.endedOn)}` : ""}`,
    "",
    `III. GROUNDS (${f.rule.cite})`,
    ...nondisclosureGrounds(c, f, who),
    "",
    "PRAYER",
    `   ${who} asks the Court to issue an order prohibiting criminal justice agencies from disclosing to the public criminal history record information related to this offense.`,
    "",
    "Respectfully submitted,",
    "",
    `${FIRM.lawyer}`,
    `State Bar No. ${barNumber(directory)}`,
    `${FIRM.name} (fictional)`,
    `Attorney for ${who}`,
  ];
  return lines.join("\n");
}
