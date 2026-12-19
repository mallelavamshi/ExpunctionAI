import { describe, expect, it } from "vitest";
import {
  allOk,
  checkExplanation,
  checkOutreach,
  checkReviewIssues,
  screenReviewIssues,
  forbiddenFromFacts,
  monthDayYear,
} from "../server/checks.ts";
import type { Check } from "../server/checks.ts";

const byId = (checks: Check[], id: string): Check => {
  const found = checks.find((c) => c.id === id);
  if (!found) throw new Error(`missing check "${id}"`);
  return found;
};

const filler = (n: number): string => Array.from({ length: n }, (_, i) => `filler${i}`).join(" ");

describe("allOk", () => {
  it("is true only when every check passes", () => {
    expect(allOk([{ id: "a", ok: true, detail: "" }, { id: "b", ok: true, detail: "" }])).toBe(true);
    expect(allOk([{ id: "a", ok: true, detail: "" }, { id: "b", ok: false, detail: "" }])).toBe(false);
    expect(allOk([])).toBe(true);
  });
});

describe("monthDayYear", () => {
  it("formats a date without a leading zero on the day", () => {
    expect(monthDayYear("2027-01-21")).toBe("January 21, 2027");
  });

  it("formats two-digit days", () => {
    expect(monthDayYear("2026-07-25")).toBe("July 25, 2026");
  });

  it("handles May", () => {
    expect(monthDayYear("2026-05-03")).toBe("May 3, 2026");
  });

  it("returns unparseable input trimmed", () => {
    expect(monthDayYear("  next spring ")).toBe("next spring");
  });
});

describe("forbiddenFromFacts", () => {
  it("includes identifier fields exactly as written (trimmed)", () => {
    const list = forbiddenFromFacts([
      { field: "cause_number", value: " 24-CR-5821 " },
      { field: "booking_number", value: "BK-771204" },
      { field: "court", value: "County Criminal Court at Law No. 3" },
      { field: "arresting_agency", value: "Houston Police Department" },
      { field: "statute", value: "Texas Penal Code 30.02" },
    ]);
    expect(list).toContain("24-CR-5821");
    expect(list).toContain("BK-771204");
    expect(list).toContain("County Criminal Court at Law No. 3");
    expect(list).toContain("Houston Police Department");
    expect(list).toContain("Texas Penal Code 30.02");
  });

  it("adds both county variants", () => {
    const list = forbiddenFromFacts([{ field: "county", value: "Harris" }]);
    expect(list).toEqual(["Harris", "Harris County"]);
  });

  it("keeps a very short county value's ' County' form", () => {
    expect(forbiddenFromFacts([{ field: "county", value: "K" }])).toEqual(["K County"]);
  });

  it("adds every common spelling of each date field", () => {
    const list = forbiddenFromFacts([{ field: "arrest_date", value: "2026-07-25" }]);
    for (const spelling of ["2026-07-25", "7/25/2026", "07/25/2026", "July 25, 2026", "Jul 25, 2026"]) {
      expect(list).toContain(spelling);
    }
  });

  it("does every date field the same way", () => {
    const list = forbiddenFromFacts([
      { field: "offense_date", value: "2026-07-24" },
      { field: "filing_date", value: "2026-08-02" },
      { field: "plea_date", value: "2026-09-14" },
      { field: "disposition_date", value: "2026-11-10" },
    ]);
    expect(list).toContain("July 24, 2026");
    expect(list).toContain("8/2/2026");
    expect(list).toContain("Sep 14, 2026");
    expect(list).toContain("11/10/2026");
  });

  it("does not duplicate May, whose short and long month names are identical", () => {
    const list = forbiddenFromFacts([{ field: "filing_date", value: "2027-05-03" }]);
    expect(list.filter((s) => s === "May 3, 2027")).toHaveLength(1);
  });

  it("adds 5+ letter offense words but skips the generic ones", () => {
    const list = forbiddenFromFacts([{ field: "offense", value: "Theft of Property Under $2,500" }]);
    expect(list).toContain("Theft of Property Under $2,500");
    expect(list).toContain("theft");
    const lower = list.map((s) => s.toLowerCase());
    expect(lower).not.toContain("property");
    expect(lower).not.toContain("under");
  });

  it("skips every listed generic offense word", () => {
    const list = forbiddenFromFacts([
      { field: "offense", value: "Other First Second Third Degree Class Property Under" },
    ]);
    expect(list).toEqual(["Other First Second Third Degree Class Property Under"]);
  });

  it("splits hyphenated offense words", () => {
    const list = forbiddenFromFacts([{ field: "offense", value: "Assault-Bodily Injury" }]);
    expect(list).toContain("assault");
    expect(list).toContain("bodily");
    expect(list).toContain("injury");
  });

  it("ignores fields that cannot identify the case", () => {
    const list = forbiddenFromFacts([
      { field: "name", value: "Rosa Delgado" },
      { field: "date_of_birth", value: "1990-03-02" },
      { field: "level", value: "State Jail Felony" },
      { field: "disposition", value: "Dismissed" },
      { field: "plea", value: "Guilty" },
      { field: "sentence", value: "180 days" },
    ]);
    expect(list).toEqual([]);
  });

  it("drops empty and very short values", () => {
    const list = forbiddenFromFacts([
      { field: "booking_number", value: "X2" },
      { field: "plea_date", value: "" },
      { field: "statute", value: "30" },
    ]);
    expect(list).toEqual([]);
  });

  it("de-duplicates case-insensitively, keeping the first spelling", () => {
    const list = forbiddenFromFacts([
      { field: "offense", value: "Burglary" },
      { field: "county", value: "Harris" },
      { field: "county", value: "HARRIS" },
      { field: "court", value: "harris" },
    ]);
    expect(list.filter((s) => s.toLowerCase() === "burglary")).toEqual(["Burglary"]);
    expect(list.filter((s) => s.toLowerCase() === "harris")).toEqual(["Harris"]);
    expect(list.filter((s) => s.toLowerCase() === "harris county")).toEqual(["Harris County"]);
  });
});

describe("checkOutreach", () => {
  const forbidden = forbiddenFromFacts([
    { field: "cause_number", value: "24-CR-5821" },
    { field: "booking_number", value: "BK-771204" },
    { field: "court", value: "County Criminal Court at Law No. 3" },
    { field: "arresting_agency", value: "Houston Police Department" },
    { field: "statute", value: "Texas Penal Code 30.02" },
    { field: "county", value: "Harris" },
    { field: "offense", value: "Burglary of a Habitation" },
    { field: "arrest_date", value: "2026-07-25" },
    { field: "disposition_date", value: "2026-11-10" },
    { field: "name", value: "Rosa Delgado" },
    { field: "date_of_birth", value: "1990-03-02" },
    { field: "level", value: "State Jail Felony" },
  ]);

  const ctx = {
    firstName: "Rosa",
    firmName: "Quintavalle Defense Law",
    lawyerName: "Ana Quintavalle",
    forbidden,
  };

  const good = {
    subject: "A note from Quintavalle Defense Law",
    body: "Hi Rosa,\n\nIt's Ana Quintavalle from Quintavalle Defense Law. We have an update that may help you, and checking it is free. For your privacy, please confirm it's you before we share anything: {{portal_link}}\n\nIf you'd rather not hear from us, reply STOP.\n\nAna Quintavalle\nQuintavalle Defense Law",
  };

  it("passes every check for a good draft", () => {
    const checks = checkOutreach(good, ctx);
    expect(checks.map((c) => c.id)).toEqual([
      "greets_by_name",
      "no_case_details",
      "portal_link",
      "opt_out",
      "signed",
      "no_promises",
      "length",
      "no_links",
      "plain_text",
    ]);
    for (const c of checks) expect(c.ok, `${c.id}: ${c.detail}`).toBe(true);
  });

  it("fails greets_by_name when the first name is missing", () => {
    const draft = { ...good, body: good.body.replace("Hi Rosa,", "Hi there,") };
    const result = byId(checkOutreach(draft, ctx), "greets_by_name");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("Rosa");
  });

  it("fails greets_by_name when the first name only appears inside another word", () => {
    const draft = { ...good, body: good.body.replace("Hi Rosa,", "Hi Rosalie,") };
    expect(byId(checkOutreach(draft, ctx), "greets_by_name").ok).toBe(false);
  });

  it("fails no_case_details when the body leaks a forbidden fact", () => {
    const draft = { ...good, body: `${good.body}\n\nThis concerns Harris County.` };
    const result = byId(checkOutreach(draft, ctx), "no_case_details");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("Harris");
  });

  it("fails no_case_details when the subject leaks a forbidden fact", () => {
    const draft = { ...good, subject: "Your burglary matter" };
    const result = byId(checkOutreach(draft, ctx), "no_case_details");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("subject");
    expect(result.detail).toContain("burglary");
  });

  it("fails no_case_details when the body leaks a date in another format", () => {
    const draft = { ...good, body: `${good.body}\n\nThis is about July 25, 2026.` };
    const result = byId(checkOutreach(draft, ctx), "no_case_details");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("July 25, 2026");
  });

  it("fails no_case_details on a sensitive legal term as a whole word", () => {
    const draft = {
      ...good,
      body: good.body.replace("We have an update that may help you", "We have news about your arrest that may help you"),
    };
    const result = byId(checkOutreach(draft, ctx), "no_case_details");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("arrest");
  });

  it("fails no_case_details on a sensitive acronym", () => {
    const draft = { ...good, body: `${good.body}\n\nYour DWI case may qualify.` };
    expect(byId(checkOutreach(draft, ctx), "no_case_details").ok).toBe(false);
  });

  it("fails portal_link when the placeholder is missing", () => {
    const draft = { ...good, body: good.body.replace("{{portal_link}}", "our secure portal") };
    const result = byId(checkOutreach(draft, ctx), "portal_link");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("no {{portal_link}} placeholder");
  });

  it("fails portal_link when the placeholder appears twice", () => {
    const draft = {
      ...good,
      body: good.body.replace("anything: {{portal_link}}", "anything: {{portal_link}} or {{portal_link}}"),
    };
    const result = byId(checkOutreach(draft, ctx), "portal_link");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("2");
  });

  it("fails opt_out when the body does not explain how to stop", () => {
    const draft = { ...good, body: good.body.replace("If you'd rather not hear from us, reply STOP.\n\n", "") };
    const result = byId(checkOutreach(draft, ctx), "opt_out");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("stop");
  });

  it("passes opt_out for other wording", () => {
    const draft = { ...good, body: good.body.replace("reply STOP", "reply to this email to unsubscribe") };
    expect(byId(checkOutreach(draft, ctx), "opt_out").ok).toBe(true);
  });

  it("fails signed when the lawyer's name is missing", () => {
    const draft = { ...good, body: good.body.replaceAll("Ana Quintavalle", "A. R.") };
    const result = byId(checkOutreach(draft, ctx), "signed");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("Ana Quintavalle");
  });

  it("fails no_promises when the body promises an outcome", () => {
    const draft = { ...good, body: `${good.body}\n\nWe guarantee results.` };
    const result = byId(checkOutreach(draft, ctx), "no_promises");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("guarantee");
  });

  it("fails no_promises when the subject promises an outcome", () => {
    const draft = { ...good, subject: "Your record will be cleared" };
    expect(byId(checkOutreach(draft, ctx), "no_promises").ok).toBe(false);
  });

  it("fails length when the subject is too short", () => {
    const draft = { ...good, subject: "Hi" };
    const result = byId(checkOutreach(draft, ctx), "length");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("subject");
  });

  it("fails length when the subject is too long", () => {
    const draft = { ...good, subject: "A".repeat(71) };
    expect(byId(checkOutreach(draft, ctx), "length").ok).toBe(false);
  });

  it("passes length at exactly 130 body words and fails at 131", () => {
    expect(byId(checkOutreach({ ...good, body: filler(130) }, ctx), "length").ok).toBe(true);
    const result = byId(checkOutreach({ ...good, body: filler(131) }, ctx), "length");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("131");
  });

  it("fails no_links when a real link appears", () => {
    const draft = { ...good, body: `${good.body}\n\nDetails: https://example.com/portal.` };
    const result = byId(checkOutreach(draft, ctx), "no_links");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("https://example.com/portal");
  });

  it("fails no_links for a bare www link", () => {
    const draft = { ...good, body: `${good.body}\n\nVisit www.reyeslaw.example.` };
    expect(byId(checkOutreach(draft, ctx), "no_links").ok).toBe(false);
  });

  it("fails plain_text on bold markers", () => {
    const draft = { ...good, body: `${good.body}\n\n**Important:** please reply soon.` };
    expect(byId(checkOutreach(draft, ctx), "plain_text").ok).toBe(false);
  });

  it("fails plain_text on underline markers", () => {
    const draft = { ...good, body: `${good.body}\n\n__Act now.__` };
    expect(byId(checkOutreach(draft, ctx), "plain_text").ok).toBe(false);
  });

  it("fails plain_text on a heading line", () => {
    const draft = { ...good, body: `${good.body}\n\n# Update on your file` };
    expect(byId(checkOutreach(draft, ctx), "plain_text").ok).toBe(false);
  });

  it("fails plain_text on a markdown link", () => {
    const draft = { ...good, body: `${good.body}\n\n[Check here](https://example.com)` };
    const result = byId(checkOutreach(draft, ctx), "plain_text");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("[Check here]");
  });

  it("ignores empty entries in the forbidden list", () => {
    const result = checkOutreach(good, { ...ctx, forbidden: [...forbidden, "", "  "] });
    expect(allOk(result)).toBe(true);
  });
});

describe("checkExplanation", () => {
  const eligibleExpunction = { remedy: "expunction" as const, status: "eligible" as const, eligibleOn: null };
  const waitingExpunction = { remedy: "expunction" as const, status: "waiting" as const, eligibleOn: "2027-01-21" };
  const eligibleNondisclosure = {
    remedy: "nondisclosure" as const,
    status: "eligible" as const,
    eligibleOn: null,
  };

  const eligibleExpunctionText =
    "Good news, Rosa. Based on the records we reviewed, you appear eligible for an expunction of your case in Texas. An expunction can clear the arrest record from public view once a judge grants it. A lawyer from Quintavalle Defense Law will review this determination before anything is filed, and an attorney will go over the details with you.";

  const waitingExpunctionText =
    "Rosa, based on the records we reviewed, your case looks like a good fit for an expunction, but the waiting period is still running. You should be eligible on January 21, 2027. A lawyer from Quintavalle Defense Law will review your file, and an attorney can answer questions before then.";

  const eligibleNondisclosureText =
    "Rosa, good news: after reviewing your records, you appear eligible to ask a court for an order of nondisclosure. That order seals the case from most public searches, so employers and landlords will not see it. A lawyer at Quintavalle Defense Law will review the filing, and an attorney will walk you through each step.";

  it("passes a good eligible expunction explanation", () => {
    const checks = checkExplanation(eligibleExpunctionText, eligibleExpunction);
    expect(checks.map((c) => c.id)).toEqual([
      "names_remedy",
      "right_date",
      "no_promises",
      "lawyer_reviews",
      "length",
      "plain_text",
    ]);
    for (const c of checks) expect(c.ok, `${c.id}: ${c.detail}`).toBe(true);
  });

  it("passes a good waiting expunction explanation", () => {
    expect(allOk(checkExplanation(waitingExpunctionText, waitingExpunction))).toBe(true);
  });

  it("passes a good nondisclosure explanation", () => {
    expect(allOk(checkExplanation(eligibleNondisclosureText, eligibleNondisclosure))).toBe(true);
  });

  it("fails names_remedy when the expunction text never mentions expunction", () => {
    const result = byId(checkExplanation(eligibleNondisclosureText, eligibleExpunction), "names_remedy");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("expunction");
  });

  it("fails names_remedy when the nondisclosure text never mentions sealing", () => {
    const text = eligibleNondisclosureText.replace(
      "an order of nondisclosure. That order seals the case",
      "an order. That order hides the case",
    );
    const result = byId(checkExplanation(text, eligibleNondisclosure), "names_remedy");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("nondisclosure");
  });

  it("fails right_date when a waiting explanation gives the wrong date", () => {
    const text = waitingExpunctionText.replace("January 21, 2027", "February 1, 2027");
    const result = byId(checkExplanation(text, waitingExpunction), "right_date");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("January 21, 2027");
  });

  it("fails right_date when an eligible explanation says 'not yet'", () => {
    const text = eligibleExpunctionText.replace("you appear eligible", "you are not yet eligible");
    const result = byId(checkExplanation(text, eligibleExpunction), "right_date");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("not yet");
  });

  it("fails right_date when an eligible explanation says 'wait until'", () => {
    const text = eligibleExpunctionText.replace(
      "you appear eligible for an expunction",
      "you must wait until next year for an expunction",
    );
    expect(byId(checkExplanation(text, eligibleExpunction), "right_date").ok).toBe(false);
  });

  it("passes right_date for a waiting explanation with no known date", () => {
    const ctx = { remedy: "expunction" as const, status: "waiting" as const, eligibleOn: null };
    expect(byId(checkExplanation(waitingExpunctionText, ctx), "right_date").ok).toBe(true);
  });

  it("fails no_promises when the explanation promises an outcome", () => {
    const text = eligibleExpunctionText.replace("once a judge grants it", "and it will definitely be erased");
    const result = byId(checkExplanation(text, eligibleExpunction), "no_promises");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("definitely");
  });

  it("fails lawyer_reviews when no lawyer or attorney is mentioned", () => {
    const text = eligibleExpunctionText.replace(
      "A lawyer from Quintavalle Defense Law will review this determination before anything is filed, and an attorney will go over the details with you.",
      "Our team will review this determination before anything is filed.",
    );
    const result = byId(checkExplanation(text, eligibleExpunction), "lawyer_reviews");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("lawyer");
  });

  it("fails length when the explanation is too short", () => {
    const result = byId(checkExplanation("You qualify today.", eligibleExpunction), "length");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("3 words");
  });

  it("fails length when the explanation is too long", () => {
    expect(byId(checkExplanation(filler(161), eligibleExpunction), "length").ok).toBe(false);
  });

  it("passes length at both word limits", () => {
    expect(byId(checkExplanation(filler(30), eligibleExpunction), "length").ok).toBe(true);
    expect(byId(checkExplanation(filler(160), eligibleExpunction), "length").ok).toBe(true);
  });

  it("fails plain_text on markdown", () => {
    const text = `${eligibleExpunctionText}\n\n**Note:** this is a summary, not the filing.`;
    const result = byId(checkExplanation(text, eligibleExpunction), "plain_text");
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("**");
  });
});

describe("checkReviewIssues", () => {
  const petitionDraft = "The Defendant, Rosa Delgado, was charged in Harris County on July 25, 2026.";

  it("keeps issues whose quotes appear in the draft", () => {
    const { kept, dropped } = checkReviewIssues(
      [{ quote: "the Defendant", problem: "Wrong party label" }],
      petitionDraft,
    );
    expect(kept).toHaveLength(1);
    expect(dropped).toHaveLength(0);
  });

  it("drops issues whose quotes are not in the draft", () => {
    const { kept, dropped } = checkReviewIssues(
      [{ quote: "the court erred in denying bail", problem: "Unsupported claim" }],
      petitionDraft,
    );
    expect(kept).toHaveLength(0);
    expect(dropped).toHaveLength(1);
  });

  it("drops quotes that are too short to be meaningful", () => {
    const { kept, dropped } = checkReviewIssues([{ quote: "was", problem: "Passive voice" }], petitionDraft);
    expect(kept).toHaveLength(0);
    expect(dropped).toHaveLength(1);
  });

  it("keeps quotes that differ only in case and whitespace", () => {
    const { kept } = checkReviewIssues(
      [{ quote: "  Charged   in HARRIS county ", problem: "County name" }],
      petitionDraft,
    );
    expect(kept).toHaveLength(1);
  });

  it("splits a mixed list into kept and dropped, preserving order", () => {
    const issues = [
      { quote: "Rosa Delgado", problem: "a" },
      { quote: "made up text", problem: "b" },
      { quote: "on", problem: "c" },
    ];
    const { kept, dropped } = checkReviewIssues(issues, petitionDraft);
    expect(kept.map((i) => i.problem)).toEqual(["a"]);
    expect(dropped.map((i) => i.problem)).toEqual(["b", "c"]);
  });
});

describe("screenReviewIssues", () => {
  const draft = [
    "Petitioner files this petition under Chapter 55A of the Texas Code of Criminal Procedure.",
    "I. PETITIONER (art. 55A.253(a)(1))",
    "   Sex: [client to provide]",
    '   1. The order of dismissal states the reason: "The evidence is insufficent."',
  ].join("\n");
  const issue = (quote: string, problem: string, suggestion = "") => ({ quote, problem, suggestion });

  it("drops issues that push the repealed Chapter 55, wherever they say it", () => {
    const r = screenReviewIssues(
      [
        issue("under Chapter 55A of the Texas", "Should be Chapter 55, not 55A.", "Cite Chapter 55."),
        issue("I. PETITIONER (art. 55A.253(a)(1))", "Wrong article.", "Use art. 55.02(a)."),
        issue("I. PETITIONER (art. 55A.253(a)(1))", "Wrong article.", "Use article 55.01(a)(2)(A)."),
      ],
      draft,
    );
    expect(r.outdatedLaw).toHaveLength(3);
    expect(r.kept).toHaveLength(0);
  });

  it("sets aside an issue the proofreader itself says needs no change", () => {
    const r = screenReviewIssues(
      [
        issue("The evidence is insufficent.", "The limitations period has indeed passed, so both are consistent. No issue.", "No change needed."),
        issue("The evidence is insufficent.", "The two dates agree.", "No correction is required."),
      ],
      draft,
    );
    expect(r.cleared).toHaveLength(2);
    expect(r.kept).toHaveLength(0);
  });

  describe("flags whose own fix changes nothing", () => {
    const packet = [
      "In the County Criminal Court at Law No. 1",
      "1st offense: County Court number: 7",
      "1st offense: court: County Criminal Court at Law No. 7",
      "2nd offense: date dismissed, month: 6",
      "2nd offense: date dismissed, day: 2",
      "2nd offense: date dismissed, year: 2021",
      "The wait before filing: 5 years (felony)",
      "The evidence is insufficent.",
    ].join("\n");

    it("sets aside a fix that asks for the wording the line already has", () => {
      const r = screenReviewIssues(
        [
          issue(
            "In the County Criminal Court at Law No. 1",
            "The caption names the court as \"County Criminal Court at Law No. 1,\" which is not a real court name.",
            "Use the same court name throughout, e.g., \"County Criminal Court at Law No. 1\" as given in the letter.",
          ),
          issue(
            "2nd offense: date dismissed, month: 6\n2nd offense: date dismissed, day: 2\n2nd offense: date dismissed, year: 2021",
            "The second offense's dismissal date is cut off mid-field: the month line ends at \"6\" with no value.",
            "Complete the month field (e.g., \"2nd offense: date dismissed, month: 6\") so it matches the first offense.",
          ),
        ],
        packet,
      );
      expect(r.cleared).toHaveLength(2);
      expect(r.kept).toHaveLength(0);
    });

    it("keeps a fix that asks for new wording, or to delete what the line says", () => {
      const r = screenReviewIssues(
        [
          issue("The evidence is insufficent.", "Misspelled.", "Spell it \"insufficient\"."),
          issue("The evidence is insufficent.", "A stray word.", "Delete \"insufficent\"."),
        ],
        packet,
      );
      expect(r.kept).toHaveLength(2);
    });

    it("sets aside a court named once by the form's label and once in full, when kind and number agree", () => {
      const r = screenReviewIssues(
        [
          issue(
            "1st offense: County Court number: 7",
            "The petition gives the charge's court only as \"County Court number: 7\", which does not identify the court the way the order does (\"County Criminal Court at Law No. 7\").",
            "State the court consistently on both forms.",
          ),
          issue(
            "1st offense: court: County Criminal Court at Law No. 7",
            "The order names the court as \"County Criminal Court at Law No. 7\" while the petition's court field reads only \"County Court number: 7\", so the two forms disagree on the court's identity.",
            "Use the same court name in both the petition and the order.",
          ),
        ],
        packet,
      );
      expect(r.cleared).toHaveLength(2);
    });

    it("keeps two courts with different numbers, kinds or counties", () => {
      const r = screenReviewIssues(
        [
          issue("1st offense: County Court number: 7", "The petition says County Court number: 7 but the order says County Criminal Court at Law No. 9.", "Use No. 9."),
          issue("1st offense: County Court number: 7", "The petition says County Court number: 7 but the order is from the 7th District Court.", "Name the district court."),
          issue("1st offense: court: County Criminal Court at Law No. 7", "County Criminal Court at Law No. 7 is in Harris County, but the caption says Brazoria County for County Court number: 7.", "Fix the county."),
        ],
        packet,
      );
      expect(r.kept).toHaveLength(3);
    });

    it("sets aside a claim that the wait hasn't run: drafting needs the rules to find it has", () => {
      const r = screenReviewIssues(
        [
          issue(
            "The wait before filing: 5 years (felony)",
            "The deferred adjudication ended 9/19/2020 and the petition is filed 6/26/2026, which is less than 5 years and 9 months after discharge, so the stated wait period has not elapsed.",
            "Confirm the applicable wait period and correct it.",
          ),
        ],
        packet,
      );
      expect(r.cleared).toHaveLength(1);
    });

    it("keeps a wait the draft states two ways", () => {
      const r = screenReviewIssues(
        [issue("The wait before filing: 5 years (felony)", "This line says 5 years, but section II says 2 years.", "Use one wait.")],
        packet,
      );
      expect(r.kept).toHaveLength(1);
    });
  });

  it("keeps an issue that only mentions \"no issue\" on the way to a real fix", () => {
    const r = screenReviewIssues([issue("The evidence is insufficent.", "The date is no issue, but insufficent is misspelled.", "Spell it insufficient.")], draft);
    expect(r.kept).toHaveLength(1);
    expect(r.cleared).toHaveLength(0);
  });

  it("keeps real issues that mention Chapter 55A", () => {
    const r = screenReviewIssues([issue("The evidence is insufficent.", "Misspelled: insufficent.", "Spell it insufficient; Chapter 55A is right.")], draft);
    expect(r.kept).toHaveLength(1);
    expect(r.outdatedLaw).toHaveLength(0);
  });

  it("sets aside issues about [blanks] the page already lists", () => {
    const r = screenReviewIssues([issue("Sex: [client to provide]", "Still a placeholder.")], draft);
    expect(r.blanks).toHaveLength(1);
    expect(r.kept).toHaveLength(0);
  });

  it("still drops issues that don't quote the draft", () => {
    const r = screenReviewIssues([issue("Cause No. 99-1234", "Cause numbers disagree.")], draft);
    expect(r.notInDraft).toHaveLength(1);
  });

  it("doesn't mistake other statutes for Chapter 55", () => {
    const r = screenReviewIssues([issue("The evidence is insufficent.", "Typo.", "See Gov't Code 411.072 and art. 455.01.")], draft);
    expect(r.kept).toHaveLength(1);
  });
});
