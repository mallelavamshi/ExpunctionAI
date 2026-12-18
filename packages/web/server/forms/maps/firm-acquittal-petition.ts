/**
 * The firm's own acquittal petition (no statewide form exists for expunction after an acquittal;
 * scripts/forms.ts writes it). Fields are the firm's own descriptive names, in the same sections
 * as CRT-ACR-101.
 */
import type { FormMap } from "../maps.ts";
import { chargeAt, contact, derived, firmValue, mailWithoutName, officeEmail, officeName, part } from "./helpers.ts";

const CAPTION = "Caption";
const PETITIONER = "1. Information About Petitioner";
const ARREST = "2. Information About Petitioner's Arrest";
const CHARGE = "3. Information About the Charge";
const OTHER = "4. Other Arrests";
const AGENCIES = "6. Agencies Believed to Hold Records";
const SIGN = "8. Signature";
const DECL = "9. Declaration Under Penalty of Perjury";

export default {
  fields: {
    "Cause Number": { label: "CAUSE NO. (the clerk's)", section: CAPTION, fill: () => null, blank: "cause" },
    "Ex Parte Initials": { label: "EX PARTE: petitioner's initials", section: CAPTION, fill: (d) => derived(d.petitioner.initials) },
    "Court Number": { label: "IN THE ___ (court number, the clerk's)", section: CAPTION, fill: () => null, blank: "court" },
    County: { label: "___ COUNTY, TEXAS", section: CAPTION, fill: (d) => d.county },

    "Full Legal Name": { label: "My full legal name is", section: PETITIONER, fill: (d) => d.petitioner.name },
    Initials: { label: "My initials are", section: PETITIONER, fill: (d) => derived(d.petitioner.initials) },
    Aliases: { label: "I have also been known by", section: PETITIONER, fill: (d) => d.petitioner.aliases, blank: "none" },
    Sex: { label: "My gender is", section: PETITIONER, fill: (d) => derived(d.petitioner.sex) },
    Race: { label: "My race is", section: PETITIONER, fill: (d) => d.petitioner.race },
    "DOB Month": { label: "Date of birth: month", section: PETITIONER, fill: (d) => part(d.petitioner.dob, "month") },
    "DOB Day": { label: "Date of birth: day", section: PETITIONER, fill: (d) => part(d.petitioner.dob, "day") },
    "DOB Year": { label: "Date of birth: year", section: PETITIONER, fill: (d) => part(d.petitioner.dob, "year") },
    "DL Number": { label: "Driver's license number", section: PETITIONER, fill: (d) => d.petitioner.dl.number },
    "DL State": { label: "Driver's license issued by", section: PETITIONER, fill: (d) => derived(d.petitioner.dl.state) },
    "SID Number": { label: "State identification (SID) number", section: PETITIONER, fill: (d) => d.petitioner.sid },
    "SID State": { label: "SID issued by", section: PETITIONER, fill: (d) => derived(d.petitioner.sid ? "TX" : null), blank: "none" },
    SSN: { label: "Social security number", section: PETITIONER, fill: (d) => d.petitioner.ssn },

    "Arrest Month": { label: "Arrested on: month", section: ARREST, fill: (d) => part(d.arrests[0]?.date ?? null, "month") },
    "Arrest Day": { label: "Arrested on: day", section: ARREST, fill: (d) => part(d.arrests[0]?.date ?? null, "day") },
    "Arrest Year": { label: "Arrested on: year", section: ARREST, fill: (d) => part(d.arrests[0]?.date ?? null, "year") },
    "Arresting Agency": { label: "Arresting law enforcement agency", section: ARREST, fill: (d) => d.arrests[0]?.agency ?? null },
    "City of Arrest": { label: "City of arrest", section: ARREST, fill: (d) => derived(d.arrests[0]?.city ?? null) },
    "County of Arrest": { label: "County of arrest", section: ARREST, fill: (d) => d.county },
    Street: { label: "Address at the time of the arrest: street", section: ARREST, fill: (d) => derived(d.arrests[0]?.address.parsed?.street ?? null), blank: "none" },
    City: { label: "Address at the time of the arrest: city", section: ARREST, fill: (d) => derived(d.arrests[0]?.address.parsed?.city ?? null), blank: "none" },
    State: { label: "Address at the time of the arrest: state", section: ARREST, fill: (d) => derived(d.arrests[0]?.address.parsed?.state ?? null), blank: "none" },
    Zip: { label: "Address at the time of the arrest: ZIP", section: ARREST, fill: (d) => derived(d.arrests[0]?.address.parsed?.zip ?? null), blank: "none" },
    TRN: { label: "DPS tracking incident number (TRN)", section: ARREST, fill: (d) => d.arrests[0]?.trn ?? null },

    Offense: { label: "The offense charged was", section: CHARGE, fill: (d) => chargeAt(d, 0)?.offense ?? null },
    "Cause No of Charge": { label: "In cause number", section: CHARGE, fill: (d) => chargeAt(d, 0)?.causeNumber ?? null },
    "Court of Charge": { label: "In the court", section: CHARGE, fill: (d) => chargeAt(d, 0)?.court?.name ?? null },
    "Offense Month": { label: "The offense was alleged to have been committed on: month", section: CHARGE, fill: (d) => part(chargeAt(d, 0)?.offenseDate ?? null, "month") },
    "Offense Day": { label: "The offense was alleged to have been committed on: day", section: CHARGE, fill: (d) => part(chargeAt(d, 0)?.offenseDate ?? null, "day") },
    "Offense Year": { label: "The offense was alleged to have been committed on: year", section: CHARGE, fill: (d) => part(chargeAt(d, 0)?.offenseDate ?? null, "year") },
    "Acquittal Month": { label: "I was tried and acquitted on: month", section: CHARGE, fill: (d) => part(chargeAt(d, 0)?.dispositionDate ?? null, "month") },
    "Acquittal Day": { label: "I was tried and acquitted on: day", section: CHARGE, fill: (d) => part(chargeAt(d, 0)?.dispositionDate ?? null, "day") },
    "Acquittal Year": { label: "I was tried and acquitted on: year", section: CHARGE, fill: (d) => part(chargeAt(d, 0)?.dispositionDate ?? null, "year") },
    "Ground Acquitted": { label: "I was tried for the offense charged and acquitted (Tex. Code Crim. Proc. art. 55A.002)", section: CHARGE, check: (d) => chargeAt(d, 0)?.ground === "acquitted" },

    "Other Arrests Count": { label: "Other arrests in the attached exhibit", section: OTHER, fill: (d) => derived(String(d.arrests.length - 1)), blank: "none" },

    "Arresting Agency Name": { label: "Arresting agency", section: AGENCIES, fill: (d) => officeName(d, "arresting_agency") },
    "Arresting Agency Mail": { label: "Arresting agency's address", section: AGENCIES, fill: (d) => mailWithoutName(d, "arresting_agency") },
    "Arresting Agency Email": { label: "Arresting agency's e-mail", section: AGENCIES, fill: (d) => officeEmail(d, "arresting_agency") },
    "Jail Name": { label: "Jail", section: AGENCIES, fill: (d) => officeName(d, "jail") },
    "Jail Mail": { label: "Jail's address", section: AGENCIES, fill: (d) => mailWithoutName(d, "jail") },
    "Jail Email": { label: "Jail's e-mail", section: AGENCIES, fill: (d) => officeEmail(d, "jail") },
    "Prosecutor Name": { label: "Prosecutor's office", section: AGENCIES, fill: (d) => officeName(d, "prosecutor") },
    "Prosecutor Mail": { label: "Prosecutor's office's address", section: AGENCIES, fill: (d) => mailWithoutName(d, "prosecutor") },
    "Prosecutor Email": { label: "Prosecutor's office's e-mail", section: AGENCIES, fill: (d) => officeEmail(d, "prosecutor") },
    "Court Name": { label: "Court", section: AGENCIES, fill: (d) => officeName(d, "court") },
    "Court Mail": { label: "Court's address", section: AGENCIES, fill: (d) => mailWithoutName(d, "court") },
    "Court Email": { label: "Court's e-mail", section: AGENCIES, fill: (d) => officeEmail(d, "court") },
    "Clerk Name": { label: "Court clerk", section: AGENCIES, fill: (d) => officeName(d, "clerk") },
    "Clerk Mail": { label: "Court clerk's address", section: AGENCIES, fill: (d) => mailWithoutName(d, "clerk") },
    "Clerk Email": { label: "Court clerk's e-mail", section: AGENCIES, fill: (d) => officeEmail(d, "clerk") },
    "County IT Name": { label: "County IT department", section: AGENCIES, fill: (d) => officeName(d, "county_it") },
    "County IT Mail": { label: "County IT department's address", section: AGENCIES, fill: (d) => mailWithoutName(d, "county_it") },
    "County IT Email": { label: "County IT department's e-mail", section: AGENCIES, fill: (d) => officeEmail(d, "county_it") },
    "Treasurer Name": { label: "County treasurer", section: AGENCIES, fill: (d) => officeName(d, "county_treasurer") },
    "Treasurer Mail": { label: "County treasurer's address", section: AGENCIES, fill: (d) => mailWithoutName(d, "county_treasurer") },
    "Treasurer Email": { label: "County treasurer's e-mail", section: AGENCIES, fill: (d) => officeEmail(d, "county_treasurer") },

    "Printed Name": { label: "Petitioner's printed name", section: SIGN, fill: (d) => d.petitioner.name },
    Phone: { label: "Phone (through counsel)", section: SIGN, fill: (d) => contact(d, "phone") },
    "Mailing Address": { label: "Mailing address (through counsel)", section: SIGN, fill: (d) => contact(d, "mail") },
    "Attorney Name": { label: "Attorney for Petitioner", section: SIGN, fill: (d) => firmValue(d.firm.lawyer) },
    "Attorney Bar Number": { label: "State Bar No.", section: SIGN, fill: (d) => (d.firm.barNumber ? { value: d.firm.barNumber, origin: "directory" } : null) },
    "Attorney Firm": { label: "Firm", section: SIGN, fill: (d) => firmValue(d.firm.name) },
    "Attorney Address": { label: "Firm's address", section: SIGN, fill: (d) => firmValue(d.firm.address) },
    "Attorney Phone": { label: "Firm's phone", section: SIGN, fill: (d) => firmValue(d.firm.phone) },
    "Attorney Email": { label: "Firm's e-mail", section: SIGN, fill: (d) => firmValue(d.firm.email) },

    "Declaration Name": { label: "Declaration: my name is", section: DECL, fill: (d) => d.petitioner.name },
    "Declaration DOB Month": { label: "Declaration: date of birth, month", section: DECL, fill: (d) => part(d.petitioner.dob, "month") },
    "Declaration DOB Day": { label: "Declaration: date of birth, day", section: DECL, fill: (d) => part(d.petitioner.dob, "day") },
    "Declaration DOB Year": { label: "Declaration: date of birth, year", section: DECL, fill: (d) => part(d.petitioner.dob, "year") },
  },
  unmapped: {
    "Declaration County": "the county the client is in when signing, written at signing",
    "Petitioner Signature": "the client signs",
    "Signature Date": "dated when the client signs",
    "Declaration Date Month": "dated when the client signs",
    "Declaration Date Day": "dated when the client signs",
    "Declaration Date Year": "dated when the client signs",
    "Declaration Signature": "the client signs",
  },
} satisfies FormMap;
