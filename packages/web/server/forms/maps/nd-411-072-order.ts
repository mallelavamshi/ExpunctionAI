/** OCA's 411.072 order (fields added by scripts/forms.ts; the original has none). The judge signs. */
import type { FormMap } from "../maps.ts";
import { chargeAt, mdy } from "./helpers.ts";

const CAPTION = "Caption";
const FINDINGS = "The Court finds";
const SIGN = "Signature";

export default {
  fields: {
    "Cause Number": { label: "Cause No. (the case's own until filed)", section: CAPTION, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null, blank: "cause" },
    "Petitioner Name": { label: "In the Matter of", section: CAPTION, fill: (d) => d.petitioner.name },
    Court: { label: "In the ___ (court)", section: CAPTION, fill: (d) => d.court?.name ?? null },
    County: { label: "___ County, Texas", section: CAPTION, fill: (d) => d.county },
    "Date Deferred": { label: "On or about ___ Petitioner was placed on deferred adjudication", section: FINDINGS, fill: (d) => mdy(d.nondisclosure?.supervisionStart ?? null) },
    Offense: { label: "For the misdemeanor offense of", section: FINDINGS, fill: (d) => chargeAt(d, 0)?.offense ?? null },
    "Criminal Cause No": { label: "In Criminal Cause No.", section: FINDINGS, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null },
    "Date Discharged": { label: "The Court entered a discharge and dismissal on", section: FINDINGS, fill: (d) => mdy(d.nondisclosure?.discharge ?? null) },
  },
  unmapped: {
    "Date Reviewed": "the judge dates the review when signing",
    "Date Signed": "the judge dates the order when signing",
    "Judge Presiding": "the judge signs",
    "Court County": "the judge's court and county",
  },
} satisfies FormMap;
