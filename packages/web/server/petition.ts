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
import type { ArrestSummary, CaseJudgment, ChargeSummary, Finding } from "@expunction/judge";
import { monthDayYear } from "./checks.ts";
import { FIRM } from "./ai.ts";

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
const titleCase = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bDept\b/, "Department");
const county = (c: string | null) => (c ? `${titleCase(c.replace(/\s+county$/i, ""))} County` : ASK("county of arrest"));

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

export function draftPetition({ judgment, arrest, charge, finding }: PetitionInput): string {
  return finding.remedy === "expunction" ? expunction(judgment, arrest, charge, finding) : nondisclosure(judgment, charge, finding);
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
  else if (c.ended === "dismissed") out.push(`The charge was dismissed${on(c.endedOn)}.${reason ? ` The order of dismissal states the reason: "${reason}"` : ""}`);
  else if (c.ended === "no_billed") out.push(`The grand jury declined to indict Petitioner for the offense (no-bill)${on(c.endedOn)}.`);
  else if (c.ended === "not_filed") out.push("No indictment or information was filed for the offense arising from this arrest.");
  else out.push(`Disposition: ${ENDED[c.ended]}${on(c.endedOn)}.`);
  if (["dismissed", "no_billed", "not_filed"].includes(c.ended))
    out.push("Petitioner has been released, and the charge did not result in a final conviction, is no longer pending, and did not result in court-ordered community supervision.");
  if (f.eligibleOn && /55A\.054\b/.test(f.rule.cite))
    out.push(`The limitations period for the offense has expired. It ran from the date of the offense, the time the charge was pending is not counted in it (Tex. Code Crim. Proc. art. 12.05(b)), and a new prosecution has been barred since ${monthDayYear(f.eligibleOn)}.`);
  else if (f.eligibleOn) out.push(`Petitioner became entitled to expunction under ${f.rule.cite} on ${monthDayYear(f.eligibleOn)}.`);
  return numbered(out);
}

function nondisclosureGrounds(c: ChargeSummary, f: Finding, who: string): string[] {
  const out: string[] = [];
  if (c.ended === "deferred")
    out.push(`${who} was placed on deferred adjudication community supervision for this offense, and the court discharged ${who} and dismissed the proceedings${on(c.endedOn)}.`);
  else if (c.ended === "convicted") out.push(`${who} was convicted of this offense${on(c.endedOn)}.`);
  else out.push(`Disposition: ${ENDED[c.ended]}${on(c.endedOn)}.`);
  if (f.eligibleOn) out.push(`${who} became entitled to this order under ${f.rule.cite} on ${monthDayYear(f.eligibleOn)}.`);
  return numbered(out);
}

function expunction(j: CaseJudgment, a: ArrestSummary, c: ChargeSummary, f: Finding): string {
  const { name, upper } = people(j);
  const where = county(c.county);
  const agency = a.agency ? titleCase(a.agency) : ASK("arresting agency");
  const offense = c.offense ? `${c.offense}${c.level ? ` (${LEVEL[c.level] ?? c.level})` : ""}` : ASK("offense charged");
  const offenseDate = factValue(f, "offense_date");
  const lines = [
    "DRAFT - FOR ATTORNEY REVIEW - FICTIONAL DEMO DATA",
    "",
    `CAUSE NO. ${ASK("assigned by the district clerk")}`,
    "",
    pad("EX PARTE", "IN THE DISTRICT COURT OF"),
    pad("", `${where.toUpperCase()}, TEXAS`),
    pad(upper, `${ASK("number")} JUDICIAL DISTRICT`),
    "",
    "VERIFIED PETITION FOR EXPUNCTION OF CRIMINAL RECORDS",
    "",
    "TO THE HONORABLE JUDGE OF THE COURT:",
    "",
    `Petitioner, ${name}, files this verified ex parte petition for expunction under Chapter 55A of the Texas Code of Criminal Procedure and shows the Court the following.`,
    "",
    "I. PETITIONER (art. 55A.253(a)(1))",
    `   Full name: ${name}`,
    `   Sex: ${ASK("client to provide")}`,
    `   Race: ${ASK("client to provide")}`,
    `   Date of birth: ${day(j.person.dateOfBirth, "date of birth")}`,
    `   Driver's license number: ${ASK("client to provide")}`,
    `   Social security number: ${ASK("client to provide")}`,
    `   Address at the time of the arrest: ${ASK("client to provide")}`,
    "",
    "II. THE ARREST AND CHARGE (art. 55A.253(a)(2)-(7))",
    `   Offense charged: ${offense}`,
    `   Date the offense was alleged to have been committed: ${day(offenseDate, "offense date")}`,
    `   Date of arrest: ${day(a.arrestDate, "arrest date")}`,
    `   County of arrest: ${where}; municipality: ${ASK("city of arrest, if any")}`,
    `   Arresting agency: ${agency}`,
    `   Case number and court: ${c.causeNumber ? `Cause No. ${c.causeNumber}` : "No case was filed"}${c.court ? `, ${c.court}` : ""}${c.causeNumber || c.court ? `, ${where}` : ""}`,
    "",
    `III. GROUNDS (${f.rule.cite})`,
    `   Petitioner is entitled to expunction of all records and files relating to this arrest under ${f.rule.cite}, because:`,
    ...expunctionGrounds(c, f),
    "",
    "IV. AGENCIES BELIEVED TO HOLD RECORDS (art. 55A.253(a)(8))",
    `   1. Texas Department of Public Safety, Crime Records Service, ${ASK("mailing and e-mail address")}`,
    `   2. ${agency}, ${ASK("mailing and e-mail address")}`,
    `   3. ${where} Sheriff's Office, ${ASK("mailing and e-mail address")}`,
    `   4. ${where} District Attorney's Office, ${ASK("mailing and e-mail address")}`,
    `   5. ${where} ${c.court && /district/i.test(c.court) ? "District Clerk" : "Clerk"}, ${ASK("mailing and e-mail address")}`,
    `   6. Federal Bureau of Investigation, Criminal Justice Information Services Division, ${ASK("mailing and e-mail address")}`,
    `   7. ${ASK("any other agency or private entity the client has reason to believe holds records")}`,
    "",
    "PRAYER",
    "   Petitioner asks the Court to set this petition for hearing, give notice to each agency listed above as the law requires, and, after the hearing, order all records and files relating to this arrest expunged.",
    "",
    "Respectfully submitted,",
    "",
    `${FIRM.lawyer}`,
    `State Bar No. ${ASK("bar number")}`,
    `${FIRM.name} (fictional)`,
    "Attorney for Petitioner",
    "",
    "VERIFICATION",
    `   STATE OF TEXAS     §`,
    `   COUNTY OF ${ASK("county")}  §`,
    `   Before me, the undersigned notary, appeared ${name}, who swore that the facts stated in this petition are true and correct.`,
    "",
    `   ______________________________          ______________________________`,
    `   ${name.padEnd(36)}Notary Public, State of Texas`,
  ];
  return lines.join("\n");
}

function nondisclosure(j: CaseJudgment, c: ChargeSummary, f: Finding): string {
  const { name, upper } = people(j);
  const where = county(c.county);
  const automatic = /411\.072\b/.test(f.rule.cite);
  const who = automatic ? "Defendant" : "Petitioner";
  const offense = c.offense ? `${c.offense}${c.level ? ` (${LEVEL[c.level] ?? c.level})` : ""}` : ASK("offense");
  const title = automatic
    ? `REQUEST FOR ORDER OF NONDISCLOSURE UNDER SECTION 411.072, GOVERNMENT CODE`
    : `PETITION FOR ORDER OF NONDISCLOSURE OF CRIMINAL HISTORY RECORD INFORMATION (${f.rule.cite})`;
  const lines = [
    "DRAFT - FOR ATTORNEY REVIEW - FICTIONAL DEMO DATA",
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
    `   Driver's license number: ${ASK("client to provide")}`,
    `   Social security number: ${ASK("client to provide")}`,
    "",
    "II. THE OFFENSE",
    `   Offense: ${offense}`,
    `   Cause No. ${c.causeNumber ?? ASK("cause number")}, ${c.court ?? ASK("court")}, ${where}`,
    `   Disposition: ${ENDED[c.ended]}${c.endedOn ? `, ${monthDayYear(c.endedOn)}` : ""}`,
    "",
    `III. GROUNDS (${f.rule.cite})`,
    ...nondisclosureGrounds(c, f, who),
    `   ${who} has not been convicted of or placed on deferred adjudication for any other offense that would bar this order under Section 411.074, Government Code, except fine-only traffic offenses. ${ASK("lawyer to confirm against the client's full criminal history")}`,
    "",
    "PRAYER",
    `   ${who} asks the Court to issue an order prohibiting criminal justice agencies from disclosing to the public criminal history record information related to this offense.`,
    "",
    "Respectfully submitted,",
    "",
    `${FIRM.lawyer}`,
    `State Bar No. ${ASK("bar number")}`,
    `${FIRM.name} (fictional)`,
    `Attorney for ${who}`,
  ];
  return lines.join("\n");
}
