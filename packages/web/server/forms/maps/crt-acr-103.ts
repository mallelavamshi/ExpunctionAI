/** CRT-ACR-103: Additional Arrest Exhibit (No charges filed). One copy per additional arrest. */
import type { FilingData } from "../data.ts";
import type { FormMap } from "../maps.ts";
import { derived, exhibitArrest, exhibitCharge, part, never } from "./helpers.ts";

const ARREST = "1. Information about Petitioner's Arrest";
const CHARGES = "2. Charges (not filed)";

/** One charge slot: offense, cause number, court, offense date and the printed d(1)-d(4) wait boxes. */
function slot(i: number, fields: { offense: string; cause: string; court: string; month: string; day: string; year: string; waits: [string, string, string, string] }) {
  return {
    [fields.offense]: { label: `${i + 1}${["st", "nd", "rd", "th", "th"][i]} offense charged`, section: CHARGES, fill: (d: FilingData, n = 1) => exhibitCharge(d, n, i)?.offense ?? null, blank: i === 0 ? "lawyer" : "none" },
    [fields.cause]: { label: `${i + 1}${["st", "nd", "rd", "th", "th"][i]} offense: cause number`, section: CHARGES, fill: (d: FilingData, n = 1) => exhibitCharge(d, n, i)?.causeNumber ?? null, blank: "none" },
    [fields.court]: { label: `${i + 1}${["st", "nd", "rd", "th", "th"][i]} offense: court`, section: CHARGES, fill: (d: FilingData, n = 1) => exhibitCharge(d, n, i)?.court?.name ?? null, blank: "none" },
    [fields.month]: { label: `${i + 1}${["st", "nd", "rd", "th", "th"][i]} offense: date alleged, month`, section: CHARGES, fill: (d: FilingData, n = 1) => part(exhibitCharge(d, n, i)?.offenseDate ?? null, "month") },
    [fields.day]: { label: `${i + 1}${["st", "nd", "rd", "th", "th"][i]} offense: date alleged, day`, section: CHARGES, fill: (d: FilingData, n = 1) => part(exhibitCharge(d, n, i)?.offenseDate ?? null, "day") },
    [fields.year]: { label: `${i + 1}${["st", "nd", "rd", "th", "th"][i]} offense: date alleged, year`, section: CHARGES, fill: (d: FilingData, n = 1) => part(exhibitCharge(d, n, i)?.offenseDate ?? null, "year") },
    [fields.waits[0]]: { label: `${i + 1}${["st", "nd", "rd", "th", "th"][i]} offense: d(1) Class C, 180 days`, section: CHARGES, check: (d: FilingData, n = 1) => waitBoxExhibit(d, n, i, 1) },
    [fields.waits[1]]: { label: `${i + 1}${["st", "nd", "rd", "th", "th"][i]} offense: d(2) Class A or B, one year`, section: CHARGES, check: (d: FilingData, n = 1) => waitBoxExhibit(d, n, i, 2) },
    [fields.waits[2]]: { label: `${i + 1}${["st", "nd", "rd", "th", "th"][i]} offense: d(3) felony, three years`, section: CHARGES, check: (d: FilingData, n = 1) => waitBoxExhibit(d, n, i, 3) },
    [fields.waits[3]]: { label: `${i + 1}${["st", "nd", "rd", "th", "th"][i]} offense: d(4) the statute of limitation for this offense has passed before the filing of this petition`, section: CHARGES, check: (d: FilingData, n = 1) => waitBoxExhibit(d, n, i, 4) },
  };
}

/** The exhibit's charges are not the judge's chosen finding, so the wait is read from the charge itself. */
const waitBoxExhibit = (d: import("../data.ts").FilingData, copy: number, i: number, n: 1 | 2 | 3 | 4) => {
  const c = exhibitCharge(d, copy, i);
  if (!c) return false;
  if (n === 4) return c.ground === "limitations_passed";
  const level = c.levelLabel ?? "";
  if (n === 1) return level.includes("Class C");
  if (n === 2) return level.includes("Class A") || level.includes("Class B");
  return /felony|capital/i.test(level);
};

export default {
  fields: {
    Text21: { label: "Arrested on: month", section: ARREST, fill: (d, n = 1) => part(exhibitArrest(d, n)?.date ?? null, "month") },
    Text22: { label: "Arrested on: day", section: ARREST, fill: (d, n = 1) => part(exhibitArrest(d, n)?.date ?? null, "day") },
    Text23: { label: "Arrested on: year", section: ARREST, fill: (d, n = 1) => part(exhibitArrest(d, n)?.date ?? null, "year") },
    Text24: { label: "Arresting law enforcement agency", section: ARREST, fill: (d, n = 1) => exhibitArrest(d, n)?.agency ?? null },
    Text25: { label: "City of arrest", section: ARREST, fill: (d, n = 1) => derived(exhibitArrest(d, n)?.city ?? null) },
    Text26: { label: "County of arrest", section: ARREST, fill: (d) => d.county },
    Text27: { label: "Address at the time of this arrest", section: ARREST, fill: (d, n = 1) => exhibitArrest(d, n)?.address.fact ?? null },
    Text28: { label: "DPS tracking incident number (TRN)", section: ARREST, fill: (d, n = 1) => exhibitArrest(d, n)?.trn ?? null },
    "Check Box10": { label: "No TRN assigned", section: ARREST, check: never },
    ...slot(0, { offense: "Text29", cause: "Text30", court: "Text Court1", month: "Text31", day: "Text32", year: "Text33", waits: ["Check Box11", "Check Box12", "Check Box13", "Check Box14"] }),
    ...slot(1, { offense: "Text35", cause: "Text36", court: "Text Court2", month: "Text37", day: "Text38", year: "Text39", waits: ["Check Box15", "Check Box16", "Check Box17", "Check Box18"] }),
    ...slot(2, { offense: "Text41", cause: "Text42", court: "Text Court3", month: "Text43", day: "Text44", year: "Text45", waits: ["Check Box19", "Check Box20", "Check Box21", "Check Box22"] }),
    ...slot(3, { offense: "Text46", cause: "Text47", court: "Text Court4", month: "Text48", day: "Text49", year: "Text50", waits: ["Check Box23", "Check Box24", "Check Box25", "Check Box26"] }),
    ...slot(4, { offense: "Text460", cause: "Text470", court: "Text Court40", month: "Text480", day: "Text490", year: "Text500", waits: ["Check Box230", "Check Box240", "Check Box250", "Check Box260"] }),
  },
  unmapped: {},
} satisfies FormMap;
