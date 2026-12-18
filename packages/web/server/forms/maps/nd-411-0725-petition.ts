/** OCA's petition for an order of nondisclosure under 411.0725 (deferred adjudication; not eligible for the automatic 411.072 order). */
import type { FormMap } from "../maps.ts";
import { chargeAt, contact, derived, firmValue, mdy, slowChapter } from "./helpers.ts";

const CAPTION = "Caption";
const CASE = "1. The underlying order and discharge";
const WHY = "2. Why 411.072 doesn't apply";
const WAIT = "2. The wait before filing";
const SIGN = "Signature";

export default {
  fields: {
    "Cause Number Caption": { label: "Cause No. (the case's own until filed)", section: CAPTION, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null, blank: "cause" },
    Name: { label: "In the Matter of", section: CAPTION, fill: (d) => d.petitioner.name },
    Court: { label: "In the ___ (court)", section: CAPTION, fill: (d) => d.court?.name ?? null },
    County: { label: "___ County, Texas", section: CAPTION, fill: (d) => d.county },

    Name2: { label: "___ (Petitioner)", section: CASE, fill: (d) => d.petitioner.name },
    Offense: { label: "Pled guilty or nolo contendere to the offense of", section: CASE, fill: (d) => chargeAt(d, 0)?.offense ?? null },
    "Type of Offense": { label: "A ___ (misdemeanor or felony)", section: CASE, fill: (d) => derived(/felony|capital/i.test(chargeAt(d, 0)?.levelLabel ?? "") ? "felony" : chargeAt(d, 0)?.levelLabel ? "misdemeanor" : null) },
    "Cause No": { label: "In Criminal Cause No.", section: CASE, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null },
    "Date of Plea_af_date": { label: "In this court on", section: CASE, fill: (d) => mdy(d.nondisclosure?.pleaDate ?? null) },
    "Start Date_af_date": { label: "The period of deferred adjudication started on", section: CASE, fill: (d) => mdy(d.nondisclosure?.supervisionStart ?? null) },
    "End Date_af_date": { label: "And ended on", section: CASE, fill: (d) => mdy(d.nondisclosure?.discharge ?? null) },
    Attachment1: { label: "A copy of the deferred-adjudication order", section: CASE, fill: (d) => firmValue(d.charges[0]?.exhibit ? "is" : "is not") },
    Attachment2: { label: "A copy of the discharge and dismissal", section: CASE, fill: (d) => firmValue(d.charges[0]?.exhibit ? "is" : "is not") },
    "Discharge Date_af_date": { label: "The discharge and dismissal occurred on", section: CASE, fill: (d) => mdy(d.nondisclosure?.discharge ?? null) },

    "Check Box8": { label: "A. A disqualifying misdemeanor (Penal Code ch. 20, 21, 22, 25, 42, 43, 46 or 71)", section: WHY, check: (d) => slowChapter(chargeAt(d, 0)?.statute?.value ?? null, true) && !/felony|capital/i.test(chargeAt(d, 0)?.levelLabel ?? "") },
    "Check Box10": { label: "C. The offense is a felony", section: WHY, check: (d) => /felony|capital/i.test(chargeAt(d, 0)?.levelLabel ?? "") },
    Attachment3: { label: "A list of previous convictions and deferred adjudications", section: WHY, fill: (d) => firmValue(d.charges[0]?.exhibit ? "is" : "is not") },

    Group14: {
      label: "The wait before filing: 5 years (felony), 2 years (ch. 20-46 misdemeanor) or none (other misdemeanor)",
      section: WAIT,
      radio: (d) => {
        const c = chargeAt(d, 0);
        if (!c) return null;
        if (/felony|capital/i.test(c.levelLabel ?? "")) return 0;
        // A misdemeanor's wait turns on its Penal Code chapter: with no statute in the file, the lawyer picks.
        if (!c.statute) return null;
        return slowChapter(c.statute.value, false) ? 1 : 2;
      },
    },
    "Printed Name": { label: "Petitioner's printed name", section: SIGN, fill: (d) => d.petitioner.name },
    Address: { label: "Address (through counsel)", section: SIGN, fill: (d) => contact(d, "street") },
    "City State Zip": { label: "City, state, ZIP (through counsel)", section: SIGN, fill: (d) => contact(d, "cityStateZip") },
    "Telephone Number": { label: "Telephone (through counsel)", section: SIGN, fill: (d) => contact(d, "phone") },
  },
  unmapped: {
    "Check Box9": "the court's affirmative finding that an automatic order wasn't in the interest of justice",
    "Check Box11": "a previous conviction or deferred adjudication, which would make this petition impossible; nothing like that is in the file",
    "Check Box13": "a discharge and dismissal before September 1, 2017",
    Group1: "the lawyer picks: filing fees paid, or a statement of inability to afford them",
    Signature: "the client signs",
  },
} satisfies FormMap;
