/**
 * The OCA model letter asking for an order of nondisclosure under 411.072 (the letter's own pages,
 * taken out of the instructions PDF, with fields added by scripts/forms.ts at its numbered blanks).
 * The letter is the 411.072 "petition": no filing fee, submitted to the court that placed the
 * person on deferred adjudication. The five numbered statements (16) have printed lines, not
 * fields: the client marks them when signing.
 */
import type { FormMap } from "../maps.ts";
import { chargeAt, contact, firmValue, mailWithoutName, mdy } from "./helpers.ts";

const LETTER = "The letter";
const SIGN = "Signature";

export default {
  fields: {
    "Judge Name": { label: "(2) The judge who placed you on deferred adjudication", section: LETTER, fill: (d) => d.nondisclosure?.judge ?? null },
    "Court Name": { label: "(3) The court that placed you on deferred adjudication", section: LETTER, fill: (d) => d.court?.name ?? null },
    "Court Address": { label: "(4)-(5) The court's address", section: LETTER, fill: (d) => mailWithoutName(d, "court") },
    "Criminal Cause No": { label: "(6) Re: Criminal Cause No.", section: LETTER, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null },
    "Name On Order": { label: "(7) Your name as shown on the deferred-adjudication order", section: LETTER, fill: (d) => d.petitioner.name },
    "Current Name": { label: "(8) Your current legal name", section: LETTER, fill: (d) => d.petitioner.name },
    Plea: { label: "(9) Your plea", section: LETTER, fill: (d) => d.nondisclosure?.plea ?? null },
    Offense: { label: "(10) The offense", section: LETTER, fill: (d) => chargeAt(d, 0)?.offense ?? null },
    "Deferred Start Date": { label: "(11) Your deferred adjudication began on", section: LETTER, fill: (d) => mdy(d.nondisclosure?.supervisionStart ?? null) },
    "Deferred End Date": { label: "(12) Your deferred adjudication ended on", section: LETTER, fill: (d) => mdy(d.nondisclosure?.discharge ?? null) },
    "Attached Order": { label: "(13) I have / have not attached the deferred-adjudication order", section: LETTER, fill: (d) => firmValue(d.charges[0]?.exhibit ? "have" : "have not") },
    "Discharge Date": { label: "(14) I received a discharge and dismissal on", section: LETTER, fill: (d) => mdy(d.nondisclosure?.discharge ?? null) },
    "Attached Discharge": { label: "(15) I have / have not attached the discharge and dismissal", section: LETTER, fill: (d) => firmValue(d.charges[0]?.exhibit ? "have" : "have not") },
    "Printed Name": { label: "(18) Your printed name", section: SIGN, fill: (d) => d.petitioner.name },
    Address: { label: "(19) Mailing address (through counsel)", section: SIGN, fill: (d) => contact(d, "street") },
    "City State Zip": { label: "(20) City, state, ZIP (through counsel)", section: SIGN, fill: (d) => contact(d, "cityStateZip") },
    "Telephone Number": { label: "(21) Telephone (through counsel)", section: SIGN, fill: (d) => contact(d, "phone") },
  },
  unmapped: {
    "Letter Date": "(1) the date the letter goes to the court, written when it is sent",
    "Court City State Zip": "(5) already part of the court's address line in (4), which the directory gives whole",
    Signature: "(17) the client signs",
  },
} satisfies FormMap;
