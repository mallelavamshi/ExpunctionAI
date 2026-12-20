/** OCA's 411.0726 order (DWI deferred adjudication). The judge signs; the hearing boxes are the court's. */
import type { FormMap } from "../maps.ts";
import { chargeAt } from "./helpers.ts";

const CAPTION = "Caption";

export default {
  fields: {
    "Cause No": { label: "Cause No. (the case's own until filed)", section: CAPTION, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null, blank: "cause" },
    Defendant: { label: "In the Matter of", section: CAPTION, fill: (d) => d.petitioner.name },
    Court: { label: "In the ___ (court)", section: CAPTION, fill: (d) => d.court?.name ?? null },
    County: { label: "___ County, Texas", section: CAPTION, fill: (d) => d.county },
    "Cause No2": { label: "The DWI offense in Criminal Cause No.", section: "Orders", fill: (d) => chargeAt(d, 0)?.causeNumber ?? null },
  },
  unmapped: {
    Date32_af_date: "the date the court considered the petition",
    "Check Box20": "the State's request for a hearing, made after the petition is filed",
    "Check Box21": "the State's request for a hearing, made after the petition is filed",
    "Check Box22": "whether the court conducted a hearing",
    "Check Box23": "whether the court conducted a hearing",
    Date_af_date: "the hearing date, set by the court",
    Date31_af_date: "the judge dates the order when signing",
    "Judge Presiding": "the judge signs",
    CourtCounty: "the judge's court and county",
  },
} satisfies FormMap;
