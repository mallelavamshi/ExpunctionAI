/** The firm's own acquittal order (same sections as CRT-ACR-202). The judge signs; the clerk's cause number goes in at filing. */
import type { FormMap } from "../maps.ts";
import { chargeAt, derived, mdy } from "./helpers.ts";

const CAPTION = "Caption";
const FINDINGS = "The Court finds";
const ORDERS = "Orders";

export default {
  fields: {
    "Cause Number": { label: "CAUSE NO. (the clerk's)", section: CAPTION, fill: () => null, blank: "cause" },
    "Ex Parte Initials": { label: "EX PARTE: petitioner's initials", section: CAPTION, fill: (d) => derived(d.petitioner.initials) },
    "Court Number": { label: "IN THE ___ (court number, the clerk's)", section: CAPTION, fill: () => null, blank: "court" },
    County: { label: "___ COUNTY, TEXAS", section: CAPTION, fill: (d) => d.county },

    "Date Considered": { label: "On ___ the Court considered the petition", section: FINDINGS, fill: () => null, blank: "none" },
    "Arrest Date": { label: "Petitioner was arrested on", section: FINDINGS, fill: (d) => mdy(d.arrests[0]?.date ?? null) },
    "Arresting Agency": { label: "Petitioner was arrested by", section: FINDINGS, fill: (d) => d.arrests[0]?.agency ?? null },
    Offense: { label: "Petitioner was arrested for", section: FINDINGS, fill: (d) => chargeAt(d, 0)?.offense ?? null },
    Court: { label: "Petitioner was tried and acquitted in", section: FINDINGS, fill: (d) => chargeAt(d, 0)?.court?.name ?? null },
    "Criminal Cause No": { label: "Cause number of the acquitted charge", section: FINDINGS, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null },
    "Acquittal Date": { label: "Petitioner was acquitted on", section: FINDINGS, fill: (d) => mdy(chargeAt(d, 0)?.dispositionDate ?? null) },
  },
  unmapped: {
    "Date Signed": "the judge dates the order when signing",
    "Judge Presiding": "the judge signs",
    "Court County": "the judge's court and county",
  },
} satisfies FormMap;
