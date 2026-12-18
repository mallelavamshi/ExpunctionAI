import type { DocType } from "./types.ts";

export type FieldKind = "date" | "name" | "level" | "disposition" | "text";

export const OFFENSE_LEVELS = [
  "capital",
  "felony_1",
  "felony_2",
  "felony_3",
  "state_jail",
  "class_a",
  "class_b",
  "class_c",
] as const;

export const DISPOSITIONS = [
  "dismissed",
  "acquitted",
  "convicted",
  "deferred_adjudication",
  "discharged",
  "no_billed",
  "not_filed",
  "pending",
  "other",
] as const;

export const FIELDS = {
  person_name: { kind: "name", hint: "full name of the person charged, as First Last" },
  date_of_birth: { kind: "date", hint: "date of birth" },
  arrest_date: { kind: "date", hint: "date of arrest" },
  arresting_agency: { kind: "text", hint: "agency that made the arrest" },
  booking_number: { kind: "text", hint: "jail booking number" },
  cause_number: { kind: "text", hint: "court cause or case number; not a police agency case number (OCA) or booking number" },
  court: { kind: "text", hint: "name of the court" },
  county: { kind: "text", hint: "county name without the word County" },
  offense: { kind: "text", hint: "offense charged, as written" },
  statute: { kind: "text", hint: "statute or code section" },
  offense_level: { kind: "level", hint: "offense level code" },
  offense_date: { kind: "date", hint: "date the offense happened" },
  filing_date: { kind: "date", hint: "date the charge (complaint, information or indictment) was filed; not a FILED stamp on a motion, order or judgment" },
  plea: { kind: "text", hint: "plea entered" },
  plea_date: { kind: "date", hint: "date of the plea or order placing on supervision" },
  supervision_period: { kind: "text", hint: "length of community supervision" },
  disposition: { kind: "disposition", hint: "outcome code" },
  disposition_date: { kind: "date", hint: "date of the outcome (order signed, judgment entered, discharge)" },
  dismissal_reason: { kind: "text", hint: "reason given for dismissal" },
  sentence: { kind: "text", hint: "punishment assessed" },
  sex: { kind: "text", hint: "sex of the person, as female or male" },
  race: { kind: "text", hint: "race of the person, as written" },
  dl_number: { kind: "text", hint: "driver's license number, as printed" },
  ssn: { kind: "text", hint: "Social Security number, as printed" },
  address_at_arrest: { kind: "text", hint: "address at the time of the arrest, as written" },
  sid: { kind: "text", hint: "state identification number (SID)" },
  trn: { kind: "text", hint: "DPS tracking incident number (TRN)" },
  aliases: { kind: "text", hint: "other names the person is known by, comma-separated" },
  judge: { kind: "name", hint: "name of the judge who signed the order or judgment, as First Last, without Hon." },
} as const satisfies Record<string, { kind: FieldKind; hint: string }>;

export type FieldName = keyof typeof FIELDS;

const CASE: FieldName[] = ["person_name", "cause_number", "court", "county"];

export const FIELDS_BY_TYPE: Record<DocType, FieldName[]> = {
  booking_sheet: ["person_name", "date_of_birth", "sex", "race", "sid", "aliases", "arrest_date", "arresting_agency", "booking_number", "offense", "offense_level"],
  charging_instrument: [...CASE, "offense", "statute", "offense_level", "offense_date", "filing_date"],
  // Limitations (art. 55A.054) run from the offense date, minus the time the charge was pending (art. 12.05(b)).
  dismissal_order: [...CASE, "offense", "statute", "offense_level", "offense_date", "filing_date", "disposition", "disposition_date", "dismissal_reason", "judge"],
  acquittal_judgment: [...CASE, "offense", "disposition", "disposition_date", "judge"],
  judgment_of_conviction: [...CASE, "offense", "statute", "offense_level", "offense_date", "plea", "disposition", "disposition_date", "sentence", "judge"],
  deferred_adjudication_order: [...CASE, "offense", "statute", "offense_level", "offense_date", "plea", "plea_date", "supervision_period", "disposition", "disposition_date", "judge"],
  discharge_order: [...CASE, "offense", "disposition", "disposition_date", "judge"],
  charge_declined: ["person_name", "arrest_date", "arresting_agency", "county", "offense", "offense_level", "disposition", "disposition_date"],
  dps_criminal_history: ["person_name", "date_of_birth", "sid", "aliases", "arrest_date", "arresting_agency", "offense", "offense_level", "disposition", "disposition_date"],
  docket_sheet: [...CASE, "offense", "offense_level", "disposition", "disposition_date"],
  // Identity only: none of these fields starts an arrest or a charge in the judge.
  intake_sheet: ["sex", "race", "dl_number", "ssn", "address_at_arrest"],
  other: [],
};

export function fieldKind(field: string): FieldKind {
  return (FIELDS as Record<string, { kind: FieldKind }>)[field]?.kind ?? "text";
}
