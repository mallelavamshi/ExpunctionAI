/** The sample cases as the reader returned them (fixtures/cases), so tests never call the AI. */
import type { DocType, Fact, Verification } from "@expunction/reader";

type Row = readonly [field: string, value: string, group?: number];
const SCAN: Verification = "needs_confirmation";

export function doc(file: string, docType: DocType, rows: Row[], verification: Verification = "verified"): Fact[] {
  return rows.map(([field, value, group = 1]) => ({
    field,
    value,
    group,
    file,
    page: 1,
    docType,
    quote: `${field}: ${value}`,
    verification,
    model: "test",
  }));
}

export const okafor = {
  caseId: "okafor-malik",
  facts: [
    ...doc("booking-sheet.pdf", "booking_sheet", [
      ["person_name", "Malik Okafor"],
      ["date_of_birth", "1994-06-09"],
      ["arrest_date", "2021-03-04"],
      ["arresting_agency", "HOUSTON POLICE DEPT"],
      ["booking_number", "TEST-21-0304-118"],
      ["offense", "THEFT PROP >=$100<$750"],
      ["offense_level", "class_b"],
    ], SCAN),
    ...doc("dps-history.pdf", "dps_criminal_history", [
      ["person_name", "Malik Okafor"],
      ["arrest_date", "2021-03-04"],
      ["arresting_agency", "HOUSTON POLICE DEPT"],
      ["offense", "THEFT PROP >=$100<$750"],
      ["offense_level", "class_b"],
      ["disposition", "dismissed"],
      ["disposition_date", "2021-08-12"],
    ], SCAN),
    ...doc("information.pdf", "charging_instrument", [
      ["person_name", "Malik Okafor"],
      ["cause_number", "2389117"],
      ["court", "County Criminal Court at Law No. 9"],
      ["county", "Harris"],
      ["offense", "Theft of Property >= $100 < $750"],
      ["statute", "Texas Penal Code Section 31.03(e)(2)(A)"],
      ["offense_level", "class_b"],
      ["offense_date", "2021-03-04"],
      ["filing_date", "2021-03-05"],
    ]),
    ...doc("order-of-dismissal.pdf", "dismissal_order", [
      ["person_name", "Malik Okafor"],
      ["cause_number", "2389117"],
      ["court", "COUNTY CRIMINAL COURT AT LAW NO. 9"],
      ["county", "Harris"],
      ["offense", "Theft of Property >= $100 < $750"],
      ["disposition", "dismissed"],
      ["disposition_date", "2021-08-12"],
      ["dismissal_reason", "The evidence is insufficient to prove the case beyond a reasonable doubt"],
    ]),
  ],
};

export const ferreira = {
  caseId: "ferreira-sam",
  facts: [
    ...doc("booking-record.pdf", "booking_sheet", [
      ["person_name", "Sam Ferreira"],
      ["date_of_birth", "1990-01-27"],
      ["arrest_date", "2018-08-20"],
      ["arresting_agency", "Conroe Police Department"],
      ["booking_number", "TEST-18-0820-044"],
      ["offense", "POSS MARIJ <2OZ"],
      ["offense_level", "class_b"],
    ]),
    ...doc("order-of-deferred-adjudication.pdf", "deferred_adjudication_order", [
      ["person_name", "Sam Ferreira"],
      ["cause_number", "18-331206"],
      ["court", "County Court at Law No. 4"],
      ["county", "Montgomery"],
      ["offense", "Possession of Marijuana < 2 oz"],
      ["statute", "Health and Safety Code 481.121(b)(1)"],
      ["offense_level", "class_b"],
      ["offense_date", "2018-08-20"],
      ["plea", "Guilty"],
      ["plea_date", "2018-11-02"],
      ["supervision_period", "12 months"],
      ["disposition", "deferred_adjudication"],
      ["disposition_date", "2018-11-02"],
    ]),
    ...doc("order-of-discharge.pdf", "discharge_order", [
      ["person_name", "Sam Ferreira"],
      ["cause_number", "18-331206"],
      ["court", "County Court at Law No. 4"],
      ["county", "Montgomery"],
      ["offense", "Possession of Marijuana < 2 oz"],
      ["disposition", "discharged"],
      ["disposition_date", "2019-11-04"],
    ]),
  ],
};

export const sato = {
  caseId: "sato-hana",
  facts: [
    ...doc("booking-sheet.pdf", "booking_sheet", [
      ["person_name", "Hana Sato"],
      ["date_of_birth", "1988-11-30"],
      ["arrest_date", "2019-10-06"],
      ["arresting_agency", "GALVESTON POLICE DEPT"],
      ["booking_number", "TEST-19-1006-207"],
      ["offense", "DRIVING WHILE INTOXICATED"],
      ["offense_level", "class_b"],
      ["offense", "EVADING ARREST/DETENTION", 2],
      ["offense_level", "class_a", 2],
    ], SCAN),
    ...doc("dismissal-evading.pdf", "dismissal_order", [
      ["person_name", "Hana Sato"],
      ["cause_number", "MD-0413-2019"],
      ["court", "COUNTY COURT AT LAW NO. 2"],
      ["county", "Galveston"],
      ["offense", "Evading Arrest or Detention"],
      ["disposition", "dismissed"],
      ["disposition_date", "2020-02-10"],
      ["dismissal_reason", "Defendant was convicted in another case"],
    ]),
    ...doc("judgment-dwi.pdf", "judgment_of_conviction", [
      ["person_name", "Hana Sato"],
      ["cause_number", "MD-0412-2019"],
      ["court", "County Court at Law No. 2"],
      ["county", "Galveston"],
      ["offense", "Driving While Intoxicated"],
      ["statute", "Penal Code 49.04"],
      ["offense_level", "class_b"],
      ["offense_date", "2019-10-06"],
      ["plea", "Guilty"],
      ["disposition", "convicted"],
      ["disposition_date", "2020-02-10"],
      ["sentence", "3 days county jail, $750 fine"],
    ]),
  ],
};

export const raman = {
  caseId: "raman-priya",
  facts: [
    ...doc("booking-record.pdf", "booking_sheet", [
      ["person_name", "Priya Raman"],
      ["date_of_birth", "1997-04-22"],
      ["arrest_date", "2025-12-18"],
      ["arresting_agency", "SUGAR LAND POLICE DEPT"],
      ["booking_number", "TEST-25-1218-061"],
      ["offense", "CRIMINAL TRESPASS"],
      ["offense_level", "class_b"],
    ], SCAN),
    ...doc("da-decline-letter.pdf", "charge_declined", [
      ["person_name", "Priya Raman"],
      ["arrest_date", "2025-12-18"],
      ["arresting_agency", "Sugar Land Police Department"],
      ["county", "Fort Bend"],
      ["offense", "Criminal Trespass"],
      ["offense_level", "class_b"],
      ["disposition", "not_filed"],
      ["disposition_date", "2026-01-09"],
    ]),
  ],
};
