/** OCA's petition for an order of nondisclosure under 411.073 (conviction, community supervision completed). */
import type { FormMap } from "../maps.ts";
import { chargeAt, contact, firmValue, mdy, slowChapter } from "./helpers.ts";

const CAPTION = "Caption";
const CASE = "1. The underlying order and completion of community supervision";
const WAIT = "2. The wait before filing";
const SIGN = "Signature";

export default {
  fields: {
    "Cause Number Caption": { label: "Cause No. (the case's own until filed)", section: CAPTION, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null, blank: "cause" },
    Name1: { label: "In the Matter of", section: CAPTION, fill: (d) => d.petitioner.name },
    Court: { label: "In the ___ (court)", section: CAPTION, fill: (d) => d.court?.name ?? null },
    County: { label: "___ County, Texas", section: CAPTION, fill: (d) => d.county },
    Name2: { label: "___ (Petitioner)", section: CASE, fill: (d) => d.petitioner.name },
    Offense: { label: "Convicted of the misdemeanor offense of", section: CASE, fill: (d) => chargeAt(d, 0)?.offense ?? null },
    "Cause No": { label: "In Criminal Cause No.", section: CASE, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null },
    Date1_af_date: { label: "In this court on", section: CASE, fill: (d) => mdy(chargeAt(d, 0)?.dispositionDate ?? null) },
    Date2_af_date: { label: "Placed on community supervision on", section: CASE, fill: (d) => mdy(d.nondisclosure?.supervisionStart ?? null) },
    Date3_af_date: { label: "Completed community supervision on", section: CASE, fill: () => null },
    Dropdown4: { label: "The order showing Petitioner was placed on community supervision", section: CASE, fill: (d) => firmValue(d.charges[0]?.exhibit ? "is" : "is not") },
    Dropdown5: { label: "The order showing Petitioner completed community supervision", section: CASE, fill: (d) => firmValue(d.charges[0]?.exhibit ? "is" : "is not") },
    "Check Box6": { label: "Filed on or after the second anniversary of completing supervision (Penal Code ch. 20, 21, 22, 25, 42, 43 or 46)", section: WAIT, check: (d) => slowChapter(chargeAt(d, 0)?.statute?.value ?? null, false) },
    "Check Box7": { label: "Filed on or after completing supervision (any other misdemeanor)", section: WAIT, check: (d) => !!chargeAt(d, 0)?.statute && !slowChapter(chargeAt(d, 0)!.statute!.value, false) },
    "Printed Name": { label: "Petitioner's printed name", section: SIGN, fill: (d) => d.petitioner.name },
    Address: { label: "Address (through counsel)", section: SIGN, fill: (d) => contact(d, "street") },
    "City State Zip": { label: "City, state, ZIP (through counsel)", section: SIGN, fill: (d) => contact(d, "cityStateZip") },
    "Telephone Number": { label: "Telephone (through counsel)", section: SIGN, fill: (d) => contact(d, "phone") },
  },
  unmapped: {
    Group8: "the lawyer picks: filing fees paid, or a statement of inability to afford them",
    Signature: "the client signs",
  },
} satisfies FormMap;
