/** OCA's petition for an order of nondisclosure under 411.0736 (Class B DWI conviction, sentence completed). */
import type { FormMap } from "../maps.ts";
import { chargeAt, contact, firmValue, mdy } from "./helpers.ts";

const CAPTION = "Caption";
const CASE = "1. The underlying order and completion of the sentence";
const SIGN = "Signature";

export default {
  fields: {
    "Cause Number Caption": { label: "Cause No. (the case's own until filed)", section: CAPTION, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null, blank: "cause" },
    Name1: { label: "In the Matter of", section: CAPTION, fill: (d) => d.petitioner.name },
    Court: { label: "In the ___ (court)", section: CAPTION, fill: (d) => d.court?.name ?? null },
    County: { label: "___ County, Texas", section: CAPTION, fill: (d) => d.county },
    Name2: { label: "___ (Petitioner)", section: CASE, fill: (d) => d.petitioner.name },
    "Cause No": { label: "Convicted of a Class B DWI in Criminal Cause No.", section: CASE, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null },
    Date1_af_date: { label: "In this court on", section: CASE, fill: (d) => mdy(chargeAt(d, 0)?.dispositionDate ?? null) },
    Date2_af_date: { label: "Petitioner completed the sentence on", section: CASE, fill: () => null },
    Dropdown3: { label: "Evidence of completing the sentence", section: CASE, fill: (d) => firmValue(d.charges[0]?.exhibit ? "is" : "is not") },
    "Printed Name": { label: "Petitioner's printed name", section: SIGN, fill: (d) => d.petitioner.name },
    Address: { label: "Address (through counsel)", section: SIGN, fill: (d) => contact(d, "street") },
    "City State Zip": { label: "City, state, ZIP (through counsel)", section: SIGN, fill: (d) => contact(d, "cityStateZip") },
    "Telephone Number": { label: "Telephone (through counsel)", section: SIGN, fill: (d) => contact(d, "phone") },
  },
  unmapped: {
    Group4: "the lawyer picks: three years (ignition interlock six months or more) or five years after completing the sentence",
    Group5: "the lawyer picks: filing fees paid, or a statement of inability to afford them",
    Signature: "the client signs",
  },
} satisfies FormMap;
