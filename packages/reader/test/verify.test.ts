import { describe, expect, it } from "vitest";
import { datesIn, findQuote, normalizeText, valueSupported, verifyFact } from "../src/verify.ts";
import type { PageInput } from "../src/types.ts";

const dismissalPage = `CAUSE NO. 2389117

THE STATE OF TEXAS
§
IN THE COUNTY CRIMINAL COURT AT LAW NO. 9
§
MALIK OKAFOR
§
HARRIS COUNTY, TEXAS

MALIK OKAFOR, charged with Theft of Property >= $100 < $750, for the following
reason: The evidence is insufficient to prove the case beyond a reasonable doubt.

ORDER
On this the 12th day of August, 2021, the State's motion to dismiss is GRANTED, and
the above entitled and numbered cause is hereby DISMISSED.`;

const textPage: PageInput = { file: "order.pdf", page: 1, text: dismissalPage, hasTextLayer: true };
const scanPage: PageInput = { file: "booking.pdf", page: 1, text: "", hasTextLayer: false };

describe("normalizeText", () => {
  it("decodes HTML entities a model may add", () => {
    expect(normalizeText("THEFT PROP &gt;=$100&lt;$750")).toBe("theft prop >=$100<$750");
  });
  it("collapses spacing and unifies dashes and quotes", () => {
    expect(normalizeText("ARREST DATE   \n 03/04/2021 — State’s")).toBe("arrest date 03/04/2021 - state's");
  });
});

describe("findQuote", () => {
  it("finds a quote that wraps across lines", () => {
    expect(findQuote("charged with Theft of Property >= $100 < $750, for the following reason", dismissalPage)).toBe("exact");
  });
  it("finds a caption quote whose parts are on separate lines", () => {
    expect(findQuote("IN THE COUNTY CRIMINAL COURT AT LAW NO. 9   §   HARRIS COUNTY, TEXAS", dismissalPage)).toBe("parts");
  });
  it("finds a quote with entities and extra spaces", () => {
    expect(findQuote("Theft of Property &gt;= $100 &lt;    $750", dismissalPage)).toBe("exact");
  });
  it("rejects words that are not on the page", () => {
    expect(findQuote("dismissed on August 13, 2021", dismissalPage)).toBe("none");
  });
});

describe("datesIn", () => {
  it("reads the common court and form formats", () => {
    expect(datesIn("ARREST DATE 03/04/2021")).toEqual(["2021-03-04"]);
    expect(datesIn("on or about March 4, 2021")).toEqual(["2021-03-04"]);
    expect(datesIn("On this the 12th day of August, 2021")).toEqual(["2021-08-12"]);
    expect(datesIn("entered 2 Nov 2018")).toEqual(["2018-11-02"]);
    expect(datesIn("DOB 6-9-94")).toEqual(["1994-06-09"]);
    expect(datesIn("2019-11-04")).toEqual(["2019-11-04"]);
  });
  it("ignores impossible dates", () => {
    expect(datesIn("13/45/2021")).toEqual([]);
  });
});

describe("valueSupported", () => {
  it("matches dates in any written format", () => {
    expect(valueSupported("disposition_date", "2021-08-12", "On this the 12th day of August, 2021")).toBe(true);
    expect(valueSupported("disposition_date", "2021-08-13", "On this the 12th day of August, 2021")).toBe(false);
  });
  it("matches level and outcome codes to their wording", () => {
    expect(valueSupported("offense_level", "class_b", "Degree of Offense: Class B Misdemeanor")).toBe(true);
    expect(valueSupported("offense_level", "class_b", "LEVEL MB")).toBe(true);
    expect(valueSupported("offense_level", "class_a", "Class B Misdemeanor")).toBe(false);
    expect(valueSupported("disposition", "dismissed", "the above cause is hereby DISMISSED")).toBe(true);
    expect(valueSupported("disposition", "convicted", "the above cause is hereby DISMISSED")).toBe(false);
    expect(valueSupported("disposition", "not_filed", "this office has declined to file charges")).toBe(true);
    expect(valueSupported("disposition", "not_filed", "DISPOSITION REFUSED BY PROSECUTOR")).toBe(true);
  });
  it("reads 'no complaint will be filed' in a decline letter as not filed", () => {
    expect(valueSupported("disposition", "not_filed", "No complaint will be filed in municipal court based on this arrest.")).toBe(true);
    expect(valueSupported("disposition", "not_filed", "No charges will be filed.")).toBe(true);
    expect(valueSupported("disposition", "not_filed", "A complaint was filed on March 3, 2026.")).toBe(false);
  });
  it("matches names in either order", () => {
    expect(valueSupported("person_name", "Malik Okafor", "NAME OKAFOR, MALIK")).toBe(true);
    expect(valueSupported("person_name", "Malik Okafor", "NAME OKAFOR, MARCUS")).toBe(false);
  });
  it("matches free text by its words", () => {
    expect(valueSupported("arresting_agency", "Houston Police Department", "Houston Police Department")).toBe(true);
    expect(valueSupported("cause_number", "2389117", "CAUSE NO. 2389117")).toBe(true);
    expect(valueSupported("cause_number", "2389118", "CAUSE NO. 2389117")).toBe(false);
  });
  it("matches sex codes and words, but never female for M", () => {
    expect(valueSupported("sex", "female", "Sex: F")).toBe(true);
    expect(valueSupported("sex", "female", "Sex: Female")).toBe(true);
    expect(valueSupported("sex", "female", "Sex: FEMALE")).toBe(true);
    expect(valueSupported("sex", "male", "Sex: M")).toBe(true);
    expect(valueSupported("sex", "male", "Sex: Male")).toBe(true);
    expect(valueSupported("sex", "male", "Sex: F")).toBe(false);
    expect(valueSupported("sex", "female", "Sex: M")).toBe(false);
  });
  it("matches SSN and driver's license by their digits", () => {
    expect(valueSupported("ssn", "000-41-2290", "SSN: 000-41-2290")).toBe(true);
    expect(valueSupported("ssn", "000412290", "SSN: 000-41-2290")).toBe(true);
    expect(valueSupported("ssn", "000-41-2291", "SSN: 000-41-2290")).toBe(false);
    expect(valueSupported("dl_number", "99418823", "Driver's license: TX 99418823")).toBe(true);
    expect(valueSupported("dl_number", "TX 99418823", "Driver's license: TX 99418823")).toBe(true);
    expect(valueSupported("dl_number", "99418824", "Driver's license: TX 99418823")).toBe(false);
  });
  it("matches the address at arrest by normalized text", () => {
    expect(valueSupported("address_at_arrest", "123 Main St, Houston, TX 77002", "Address at the time of the arrest: 123 Main St., Houston, TX 77002")).toBe(true);
    expect(valueSupported("address_at_arrest", "999 Oak Ave, Dallas, TX", "Address at the time of the arrest: 123 Main St., Houston, TX 77002")).toBe(false);
  });
});

describe("verifyFact", () => {
  const letter = "After review, this office has declined to file charges against Dev Mehta for the offense referred above.";
  const letterPage: PageInput = { file: "letter.pdf", page: 1, text: letter, hasTextLayer: true };
  it("takes the outcome the quote shows when the model picked a code the quote rules out", () => {
    const r = verifyFact({ field: "disposition", value: "no_billed", quote: "this office has declined to file charges against Dev Mehta" }, letterPage);
    expect(r).toEqual({ verification: "verified", value: "not_filed", note: "read as no_billed; the quote says not_filed" });
  });
  it("asks the lawyer to confirm a correction that changes what kind of outcome it is", () => {
    const quote = "Defendant refused the breath test at the scene.";
    const r = verifyFact({ field: "disposition", value: "convicted", quote }, { file: "j.pdf", page: 1, text: quote, hasTextLayer: true });
    expect(r).toEqual({ verification: "needs_confirmation", value: "not_filed", note: "read as convicted; the quote says not_filed; confirm against the page" });
  });
  it("still asks the lawyer to confirm a corrected outcome read from a scan", () => {
    const r = verifyFact({ field: "disposition", value: "no_billed", quote: "this office has declined to file charges" }, scanPage);
    expect(r).toEqual({ verification: "needs_confirmation", value: "not_filed", note: "read from a scan as no_billed; the quote says not_filed; confirm against the page" });
  });
  it("leaves an outcome unverified when the quote fits more than one code", () => {
    const quote = "is hereby discharged, and the proceedings against the Defendant are DISMISSED";
    const r = verifyFact({ field: "disposition", value: "acquitted", quote }, { file: "o.pdf", page: 1, text: quote, hasTextLayer: true });
    expect(r.verification).toBe("value_mismatch");
    expect(r.value).toBeUndefined();
  });
  it("verifies a fact whose quote is on the text layer and backs the value", () => {
    const r = verifyFact({ field: "disposition_date", value: "2021-08-12", quote: "On this the 12th day of August, 2021" }, textPage);
    expect(r.verification).toBe("verified");
  });
  it("flags a quote the page does not contain", () => {
    const r = verifyFact({ field: "disposition_date", value: "2021-08-12", quote: "Signed August 12, 2021" }, textPage);
    expect(r.verification).toBe("quote_not_found");
  });
  it("flags a real quote that does not back the value", () => {
    const r = verifyFact({ field: "disposition_date", value: "2021-09-12", quote: "On this the 12th day of August, 2021" }, textPage);
    expect(r.verification).toBe("value_mismatch");
  });
  it("never verifies an illegible fact and keeps it as illegible", () => {
    const r = verifyFact({ field: "person_name", value: "", quote: "", legibility: "illegible" }, textPage);
    expect(r.verification).toBe("illegible");
  });
  it("does not verify a partly legible (unsure) fact on a text page", () => {
    const r = verifyFact({ field: "disposition_date", value: "2021-08-12", quote: "On this the 12th day of August, 2021", legibility: "unsure" }, textPage);
    expect(r.verification).toBe("needs_confirmation");
  });
  it("sends facts from scans to the lawyer", () => {
    const r = verifyFact({ field: "date_of_birth", value: "1994-06-09", quote: "DOB 06/09/1994" }, scanPage);
    expect(r.verification).toBe("needs_confirmation");
  });
  it("flags a fact from a scan whose own quote does not back the value", () => {
    const r = verifyFact({ field: "disposition", value: "no_billed", quote: "Re: Skyler Brennan, arrested June 30, 2025" }, scanPage);
    expect(r.verification).toBe("value_mismatch");
  });
  it("follows the quote on Brennan's scanned refusal notice, and the lawyer still confirms it", () => {
    // The model's quote says the charges were refused, but it answered no_billed.
    const quote = "this office has REFUSED charges against Skyler Brennan for the offense referred above";
    expect(verifyFact({ field: "disposition", value: "no_billed", quote }, scanPage)).toMatchObject({ verification: "needs_confirmation", value: "not_filed" });
    expect(verifyFact({ field: "disposition", value: "not_filed", quote }, scanPage).verification).toBe("needs_confirmation");
  });
});

describe("numbers and names with a known shape", () => {
  it("takes a TRN only as a 10-digit number, so a State ID beside it isn't read as the TRN", () => {
    expect(valueSupported("trn", "9775985192", "INCIDENT NO./TRN: 9775985192")).toBe(true);
    expect(valueSupported("trn", "9775985192A001", "TRN 9775985192A001")).toBe(true);
    expect(valueSupported("trn", "55137388", "STATE ID NO.: TX55137388")).toBe(false);
    expect(valueSupported("trn", "TX96949052", "ID NO. TX96949052")).toBe(false);
  });

  it("takes a SID only as 8 digits, with or without TX", () => {
    expect(valueSupported("sid", "TX55137388", "STATE ID NO.: TX55137388")).toBe(true);
    expect(valueSupported("sid", "55137388", "SID 55137388")).toBe(true);
    expect(valueSupported("sid", "TX9775985192", "TRN: 9775985192")).toBe(false);
  });

  it("takes a judge's name only from a quote that shows them as the judge", () => {
    expect(valueSupported("judge", "Irving Whitcombe", "HON. IRVING WHITCOMBE")).toBe(true);
    expect(valueSupported("judge", "Irving Whitcombe", "Irving Whitcombe, Judge Presiding")).toBe(true);
    expect(valueSupported("judge", "Dolores Valdivia", "Clerk: Dolores Valdivia")).toBe(false);
  });

  it("marks such a value a mismatch even when its quote is on the page", () => {
    const page = { file: "order.pdf", page: 1, text: "INCIDENT NO./TRN: 9775985192   STATE ID NO.: TX55137388", hasTextLayer: true };
    expect(verifyFact({ field: "trn", value: "55137388", quote: "STATE ID NO.: TX55137388" }, page).verification).toBe("value_mismatch");
    expect(verifyFact({ field: "trn", value: "9775985192", quote: "INCIDENT NO./TRN: 9775985192" }, page).verification).toBe("verified");
  });
});

describe("the formats court and police forms use", () => {
  it("reads a CR-43 date written YYYYMMDD", () => {
    expect(valueSupported("arrest_date", "2023-03-05", "DATE OF ARREST (DOA) 20230305")).toBe(true);
    expect(valueSupported("date_of_birth", "1988-08-21", "DATE OF BIRTH (DOB) 19880821")).toBe(true);
    expect(valueSupported("arrest_date", "2023-03-06", "DATE OF ARREST (DOA) 20230305")).toBe(false);
  });

  it("reads a year typed into the blank after a printed A.D. 20", () => {
    expect(valueSupported("disposition_date", "2017-11-30", "this the 30th day of November , A.D. 20 17")).toBe(true);
    expect(valueSupported("disposition_date", "2020-01-23", "23rd day of January, A.D. 2020")).toBe(true);
    expect(valueSupported("disposition_date", "2017-11-30", "this the 30th day of November , A.D. 20")).toBe(false);
  });

  it("reads the level letter written after a CR-43's printed choices", () => {
    expect(valueSupported("offense_level", "class_b", "MISDEMEANOR (A, B or C) B")).toBe(true);
    expect(valueSupported("offense_level", "class_a", "LEVEL FELONY (X,1,2,3 or S) MISDEMEANOR (A, B or C) A")).toBe(true);
    expect(valueSupported("offense_level", "state_jail", "LEVEL & DEGREE FELONY (X,1,2,3 or S) S")).toBe(true);
    expect(valueSupported("offense_level", "felony_2", "LEVEL & DEGREE FELONY (X,1,2,3 or S) 2")).toBe(true);
    expect(valueSupported("offense_level", "class_b", "LEVEL & DEGREE FELONY (X,1,2,3 or S) MISDEMEANOR (A, B or C)")).toBe(false);
    expect(valueSupported("offense_level", "class_b", "a misdemeanor.")).toBe(false);
  });

  it("takes a judge's name beside Judicial Officer", () => {
    expect(valueSupported("judge", "Vera Hensley", "Judicial Officer: Vera Hensley")).toBe(true);
  });

  it("finds a caption quote across the section marks between its columns", () => {
    const caption = "THE STATE OF TEXAS  §  IN THE COUNTY CRIMINAL COURT\n§  AT LAW NO. 6 OF\nV.  §  HARRIS COUNTY, TEXAS";
    expect(findQuote("IN THE COUNTY CRIMINAL COURT AT LAW NO. 6 OF", caption)).toBe("exact");
  });
});

describe("a typed page that also carries handwriting, signatures or stamps", () => {
  const text = "ORDER\nThe foregoing motion having been presented to me on this the 30th day of November\nJudge of the County Court at Law No. 1";
  const mixed: PageInput = { file: "order.pdf", page: 1, text, hasTextLayer: true, imageContent: true };

  it("verifies what its text layer shows", () => {
    expect(verifyFact({ field: "disposition_date", value: "2017-11-30", quote: "this the 30th day of November" }, mixed).verification).not.toBe("verified");
    expect(verifyFact({ field: "court", value: "County Court at Law No. 1", quote: "Judge of the County Court at Law No. 1" }, mixed).verification).toBe("verified");
  });

  it("asks the lawyer to confirm what was read from its image, like a scan", () => {
    const r = verifyFact({ field: "judge", value: "K. Crowder", quote: "K. Crowder, Judge of the County Court at Law No. 1" }, mixed);
    expect(r.verification).toBe("needs_confirmation");
    expect(r.note).toMatch(/image|handwrit|signature/i);
  });

  it("still marks a value its quote doesn't show", () => {
    expect(verifyFact({ field: "disposition_date", value: "2017-12-01", quote: "signed November 30, 2017" }, mixed).verification).toBe("value_mismatch");
  });

  it("leaves a quote missing from a page with no image content unfound", () => {
    expect(verifyFact({ field: "judge", value: "K. Crowder", quote: "K. Crowder, Judge" }, { ...mixed, imageContent: undefined }).verification).toBe("quote_not_found");
  });
});

describe("a word broken across lines with a soft hyphen", () => {
  const page = "The Court FURTHER ORDERS that the De\u00ad\nfendant\u2019s plea be withdrawn and the verdict be set aside.";

  it("finds the quote that stops at the break, with a plain hyphen", () => {
    expect(findQuote("Defendant discharged from probation. The Court FURTHER ORDERS that the De-", `Defendant discharged from probation. ${page}`)).toBe("exact");
  });

  it("finds the quote that joins the word back together", () => {
    expect(findQuote("ORDERS that the Defendant's plea be withdrawn", page)).toBe("exact");
  });
});
