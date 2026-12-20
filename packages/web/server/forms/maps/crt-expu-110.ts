/** CRT-Expu-110: Notice of Expunction Hearing. The hearing date and time are set after filing. */
import type { FormMap } from "../maps.ts";
import { derived, ordinal } from "./helpers.ts";

const CAPTION = "Caption";
const HEARING = "The hearing";

export default {
  fields: {
    Text1: { label: "Cause Number (the clerk's)", section: CAPTION, fill: () => null, blank: "cause" },
    Text2: { label: "Court Number (the clerk's)", section: CAPTION, fill: () => null, blank: "court" },
    Text3: { label: "Petitioner's initials", section: CAPTION, fill: (d) => derived(d.petitioner.initials) },
    Text4: { label: "County", section: CAPTION, fill: (d) => d.county },
    "Check Box2": { label: "District Court", section: CAPTION, check: (d) => d.court?.kind === "district" },
    "Check Box3": { label: "Municipal Court", section: CAPTION, check: (d) => d.court?.kind === "municipal" },
    "Check Box4": { label: "Justice Court", section: CAPTION, check: (d) => d.court?.kind === "justice" },
    Text5: { label: "Hearing before the ___ District Court (number)", section: HEARING, fill: (d) => derived(d.court?.kind === "district" && d.court.number ? ordinal(d.court.number) : null), blank: "none" },
    Text6: { label: "Hearing before the ___ Justice Court (precinct and place)", section: HEARING, fill: (d) => derived(d.court?.kind === "justice" ? d.court.number : null), blank: "none" },
    Text7: { label: "Hearing before the ___ Municipal Court (name)", section: HEARING, fill: (d) => (d.court?.kind === "municipal" ? d.court.name : null), blank: "none" },
    Text8: { label: "The court is located in ___ County", section: HEARING, fill: (d) => d.county },
  },
  unmapped: {
    Text9: "the hearing time, set when the court sets the hearing",
    "Check Box5": "a.m. or p.m., set when the court sets the hearing",
    "Check Box6": "a.m. or p.m., set when the court sets the hearing",
    Text10: "the hearing date's month, set when the court sets the hearing",
    Text11: "the hearing date's day, set when the court sets the hearing",
    Text12: "the hearing date's year, set when the court sets the hearing",
  },
} satisfies FormMap;
