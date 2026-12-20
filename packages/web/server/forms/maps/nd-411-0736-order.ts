/** OCA's 411.0736 order (DWI conviction). The judge signs; the hearing boxes are the court's. */
import type { FormMap } from "../maps.ts";
import { chargeAt } from "./helpers.ts";

const CAPTION = "Caption";

export default {
  fields: {
    "Cause No1": { label: "Cause No. (the case's own until filed)", section: CAPTION, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null, blank: "cause" },
    Defendant: { label: "In the Matter of", section: CAPTION, fill: (d) => d.petitioner.name },
    Court: { label: "In the ___ (court)", section: CAPTION, fill: (d) => d.court?.name ?? null },
    County1: { label: "___ County, Texas", section: CAPTION, fill: (d) => d.county },
    "Cause No2": { label: "The DWI offense in this court", section: "Orders", fill: (d) => chargeAt(d, 0)?.causeNumber ?? null },
  },
  unmapped: {
    Date1_af_date: "the date the court considered the petition",
    "Check Box2": "the State's request for a hearing, made after the petition is filed",
    "Check Box3": "the State's request for a hearing, made after the petition is filed",
    "Check Box4": "whether the court conducted a hearing",
    "Check Box5": "whether the court conducted a hearing",
    Date6_af_date: "the hearing date, set by the court",
    Date8_af_date: "the judge dates the order when signing",
    "Judge Presiding": "the judge signs",
    CourtCounty: "the judge's court and county",
  },
} satisfies FormMap;
