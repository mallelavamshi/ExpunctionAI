/** OCA's shared order for 411.0725, 411.073 and 411.0735 (one form, three sections; the box says which). */
import type { FormMap } from "../maps.ts";
import { chargeAt, derived } from "./helpers.ts";

const CAPTION = "Caption";
const ORDERS = "Orders";

export default {
  fields: {
    "Cause No": { label: "Cause No. (the case's own until filed)", section: CAPTION, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null, blank: "cause" },
    Defendant: { label: "In the Matter of", section: CAPTION, fill: (d) => d.petitioner.name },
    Court: { label: "In the ___ (court)", section: CAPTION, fill: (d) => d.court?.name ?? null },
    County: { label: "___ County, Texas", section: CAPTION, fill: (d) => d.county },
    "Check Box7": { label: "Texas Government Code Section 411.0725", section: ORDERS, check: (d) => /411\.0725\b/.test(d.cite) },
    "Check Box8": { label: "Texas Government Code Section 411.073", section: ORDERS, check: (d) => /411\.073\b(?!5)/.test(d.cite) },
    "Check Box9": { label: "Texas Government Code Section 411.0735", section: ORDERS, check: (d) => /411\.0735\b/.test(d.cite) },
    "Offense(s)": { label: "The offense(s) of", section: ORDERS, fill: (d) => chargeAt(d, 0)?.offense ?? null },
    "Criminal Cause No": { label: "In Criminal Cause No.", section: ORDERS, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null },
    County2: { label: "___ County, Texas", section: ORDERS, fill: (d) => derived(d.countyName) },
  },
  unmapped: {
    Date5_af_date: "the date the court considered the petition",
    "Check Box1": "the State's request for a hearing, made after the petition is filed",
    "Check Box2": "the State's request for a hearing, made after the petition is filed",
    "Check Box3": "whether the court conducted a hearing",
    "Check Box4": "whether the court conducted a hearing",
    Date6_af_date: "the hearing date, set by the court",
    Date10_af_date: "the judge dates the order when signing",
    "Judge Presiding": "the judge signs",
    CourtCounty: "the judge's court and county",
  },
} satisfies FormMap;
