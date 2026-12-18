/** OCA's petition for an order of nondisclosure under 411.0726 (DWI or BWI deferred adjudication). */
import type { FormMap } from "../maps.ts";
import { chargeAt, contact, firmValue, mdy } from "./helpers.ts";

const CAPTION = "Caption";
const CASE = "The underlying deferred adjudication";
const SIGN = "Signature";

export default {
  fields: {
    "Cause Number Caption": { label: "Cause No. (the case's own until filed)", section: CAPTION, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null, blank: "cause" },
    Name: { label: "In the Matter of", section: CAPTION, fill: (d) => d.petitioner.name },
    Court: { label: "In the ___ (court)", section: CAPTION, fill: (d) => d.court?.name ?? null },
    County: { label: "___ County, Texas", section: CAPTION, fill: (d) => d.county },
    Name2: { label: "___ (Petitioner)", section: CASE, fill: (d) => d.petitioner.name },
    "Cause No": { label: "In Criminal Cause No.", section: CASE, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null },
    Date1_af_date: { label: "Petitioner was placed on deferred adjudication on", section: CASE, fill: (d) => mdy(d.nondisclosure?.supervisionStart ?? null) },
    Dropdown2: { label: "Evidence of the deferred adjudication", section: CASE, fill: (d) => firmValue(d.charges[0]?.exhibit ? "is" : "is not") },
    Date3_af_date: { label: "The court entered a dismissal and discharge on", section: CASE, fill: (d) => mdy(d.nondisclosure?.discharge ?? null) },
    Dropdown4: { label: "Evidence of the discharge under art. 42A.111", section: CASE, fill: (d) => firmValue(d.charges[0]?.exhibit ? "is" : "is not") },
    "Printed Name": { label: "Petitioner's printed name", section: SIGN, fill: (d) => d.petitioner.name },
    Address: { label: "Address (through counsel)", section: SIGN, fill: (d) => contact(d, "street") },
    "City State Zip": { label: "City, state, ZIP (through counsel)", section: SIGN, fill: (d) => contact(d, "cityStateZip") },
    "Telephone Number": { label: "Telephone (through counsel)", section: SIGN, fill: (d) => contact(d, "phone") },
  },
  unmapped: {
    Group5: "the lawyer picks: filing fees paid, or a statement of inability to afford them",
    Signature: "the client signs",
  },
} satisfies FormMap;
