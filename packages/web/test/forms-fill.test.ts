import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PDFCheckBox, PDFDocument, PDFTextField } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { judgeCase, keyFacts } from "@expunction/judge";
import type { CaseResult } from "@expunction/reader/core";
import type { Directory } from "../server/directory.ts";
import { filingData, type FilingInput } from "../server/forms/data.ts";
import { FORM } from "../server/forms/maps.ts";
import { resolveFields } from "../server/forms/fields.ts";
import { buildPacket, fillForm, formsFor } from "../server/forms/packet.ts";
import { identityFrom } from "../server/identity.ts";
import { renderPacketText } from "../server/forms/render.ts";
import { ordinal } from "../server/forms/maps/helpers.ts";
import { confirmationsFor } from "../../../scripts/story-check.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const AS_OF = "2026-12-17";
const DIRECTORY: Directory = JSON.parse(readFileSync(join(REPO, "seed", "directory.json"), "utf8")) as Directory;
const ready = (id: string) => new Uint8Array(readFileSync(join(REPO, "forms", "ready", `${id}.pdf`)));

/** A case's eligible petition input, after the lawyer has confirmed the scanned facts that match the page (as in the story). */
function input(caseId: string, remedy: "expunction" | "nondisclosure" = "expunction"): FilingInput {
  const r = JSON.parse(readFileSync(join(REPO, "seed", "cases", `${caseId}.json`), "utf8")) as CaseResult;
  const confirmations = confirmationsFor(r, JSON.parse(readFileSync(join(REPO, "fixtures", "truth", `${caseId}.json`), "utf8")));
  const judgment = judgeCase(r, { asOf: AS_OF, confirmations });
  const facts = keyFacts(r.facts);
  for (const arrest of judgment.arrests)
    for (const charge of arrest.charges) {
      const finding = charge.findings.find((f) => f.remedy === remedy && f.status === "eligible");
      if (finding) return { judgment, arrest, charge, finding, identity: identityFrom(facts, confirmations), facts, confirmations, segments: r.segments ?? [], directory: DIRECTORY };
    }
  throw new Error(`${caseId} has no eligible ${remedy} finding`);
}

const text = (doc: PDFDocument, name: string) => doc.getForm().getTextField(name).getText() ?? "";
const checked = (doc: PDFDocument, name: string) => doc.getForm().getCheckBox(name).isChecked();

describe("filling CRT-ACR-101 for a dismissed case (mcallister-devon)", async () => {
  const data = filingData(input("mcallister-devon"));
  const doc = await PDFDocument.load(await fillForm(ready(FORM.petitionDismissed), FORM.petitionDismissed, data, {}));

  it("writes the name, the date-of-birth parts and the charge's cause number into the official fields", () => {
    expect(text(doc, "Text5")).toBe("Devon McAllister");
    expect([text(doc, "Text13"), text(doc, "Text14"), text(doc, "Text15")]).toEqual(["1", "24", "1990"]);
    expect(text(doc, "Text30")).toBe("17-CC-0419");
    expect(text(doc, "Text3")).toBe("D.M.");
  });

  it("writes the court's county once, since the form prints \"County, Texas\" after it", () => {
    expect(text(doc, "Text33")).toBe("1");
    expect(text(doc, "Text34")).toBe("Brazoria");
  });

  it("ticks the limitations ground for this 55A.054 dismissal and no other ground", () => {
    expect(checked(doc, "Check Box AAQ 1")).toBe(true);
    expect(checked(doc, "Check Box AAQ 2")).toBe(false);
    expect(checked(doc, "Check Box AAQ 3")).toBe(false);
  });

  it("never ticks an \"I do not have a ...\" box by guess", () => {
    expect(checked(doc, "Check Box7")).toBe(false);
    expect(checked(doc, "Check Box8")).toBe(false);
    expect(checked(doc, "Check Box9")).toBe(false);
  });

  it("leaves the clerk's cause number empty and keeps the fields editable", () => {
    expect(text(doc, "Text1")).toBe("");
    expect(doc.getForm().getFields().length).toBeGreaterThan(200);
    expect(doc.getForm().getField("Text5")).toBeInstanceOf(PDFTextField);
    expect(doc.getForm().getField("Check Box AAQ 1")).toBeInstanceOf(PDFCheckBox);
  });

  it("puts the lawyer's change over the filled value, and the cause number at filing", async () => {
    const edited = await PDFDocument.load(await fillForm(ready(FORM.petitionDismissed), FORM.petitionDismissed, data, { [`${FORM.petitionDismissed}/Text12`]: "White (DPS: W)" }, "2026-CV-0042"));
    expect(text(edited, "Text12")).toBe("White (DPS: W)");
    expect(text(edited, "Text1")).toBe("2026-CV-0042");
  });
});

describe("the forms a packet uses", () => {
  it("uses the not-filed petition and order for a not-filed case", () => {
    expect(formsFor(filingData(input("garza-emilio")))).toEqual([FORM.petitionNotFiled, FORM.notice, FORM.orderNotFiled]);
  });

  it("uses the firm's own acquittal petition and order for an acquittal", () => {
    expect(formsFor(filingData(input("bhatt-anish")))).toEqual([FORM.petitionAcquitted, FORM.notice, FORM.orderAcquitted]);
  });

  it("uses the dismissal petition, notice and order for a dismissal", () => {
    expect(formsFor(filingData(input("mcallister-devon")))).toEqual([FORM.petitionDismissed, FORM.notice, FORM.orderDismissed]);
  });

  it("uses the 411.072 letter and order for an automatic nondisclosure", () => {
    expect(formsFor(filingData(input("adewale-tobi", "nondisclosure")))).toEqual([FORM.letter411072, FORM.order411072]);
  });

  it("uses the OCA petition and shared order for 411.0725 and 411.0735, and the DWI pair for 411.0726", () => {
    expect(formsFor(filingData(input("hollingsworth-dean", "nondisclosure")))).toEqual([FORM.petition4110725, FORM.orderShared]);
    expect(formsFor(filingData(input("fletcher-naomi", "nondisclosure")))).toEqual([FORM.petition4110735, FORM.orderShared]);
    expect(formsFor(filingData(input("kaminski-erin", "nondisclosure")))).toEqual([FORM.petition4110726, FORM.order4110726]);
  });
});

describe("buildPacket", async () => {
  const files = new Map<string, Uint8Array>();
  const read = async (key: string) => {
    if (key.startsWith("forms/")) return ready(key.slice("forms/".length, -".pdf".length));
    const [, caseId, file] = /^pdf\/([^/]+)\/(.+)$/.exec(key) ?? [];
    return files.get(`${caseId}/${file}`) ?? new Uint8Array(readFileSync(join(REPO, "fixtures", "cases", caseId!, file!)));
  };

  it("joins the 411.072 letter and order and the discharge pages into one PDF, every form's fields kept and named per form", async () => {
    const data = filingData(input("adewale-tobi", "nondisclosure"));
    const pdf = await PDFDocument.load(await buildPacket({ data, caseId: "adewale-tobi", fields: {}, read }));
    const names = pdf.getForm().getFields().map((f) => f.getName());
    expect(names).toContain(`${FORM.letter411072}.Current Name`);
    expect(names).toContain(`${FORM.order411072}.Petitioner Name`);
    expect(pdf.getForm().getTextField(`${FORM.letter411072}.Current Name`).getText()).toBe("Tobi Adewale");
    // letter (3 pages) + order (3 pages) + the exhibit pages from the case file
    expect(pdf.getPageCount()).toBeGreaterThan(6);
  });

  it("fills the firm's acquittal petition for an acquitted case", async () => {
    const data = filingData(input("bhatt-anish"));
    const pdf = await PDFDocument.load(await buildPacket({ data, caseId: "bhatt-anish", fields: {}, read }));
    expect(pdf.getForm().getTextField(`${FORM.petitionAcquitted}.Full Legal Name`).getText()).toBe("Anish Bhatt");
    expect(pdf.getForm().getCheckBox(`${FORM.petitionAcquitted}.Ground Acquitted`).isChecked()).toBe(true);
  });
});

describe("the client's current address", () => {
  it("fills the declaration from the address the client gave on their page, marked as the client's", () => {
    const data = filingData({ ...input("mcallister-devon"), currentAddress: "4410 Westheimer Rd., Apt. 12, Houston, TX 77027" });
    const field = resolveFields({ form: FORM.petitionDismissed, formId: FORM.petitionDismissed, copy: 1 }, data, {}).find((f) => f.label === "Declaration: Petitioner's current address")!;
    expect(field).toMatchObject({ value: "4410 Westheimer Rd., Apt. 12, Houston, TX 77027", source: "client", blank: false });
  });

  it("stays blank for the lawyer until the client gives it", () => {
    const field = resolveFields({ form: FORM.petitionDismissed, formId: FORM.petitionDismissed, copy: 1 }, filingData(input("mcallister-devon")), {}).find((f) => f.label === "Declaration: Petitioner's current address")!;
    expect(field).toMatchObject({ value: "", source: "empty", blank: true });
  });
});

describe("charge slots a case doesn't use", () => {
  const blankLabels = (data: ReturnType<typeof filingData>) =>
    formsFor(data).flatMap((formId) => resolveFields({ form: formId, formId, copy: 1 }, data, {}).filter((f) => f.blank).map((f) => f.label));
  const blocking = (caseId: string) => blankLabels(filingData(input(caseId)));

  it("never ask the lawyer for a 2nd, 3rd or 4th offense when the case has one charge", () => {
    for (const caseId of ["mcallister-devon", "novak-rachel", "bhatt-anish"]) {
      expect(blocking(caseId).filter((l) => /^(2nd|3rd|4th) offense/.test(l))).toEqual([]);
    }
  });

  it("still ask for the 1st offense's missing date", () => {
    // Until the lawyer confirms the offense date read from Novak's scan, no trusted paper gives it, so they type it or confirm it.
    const base = input("novak-rachel");
    const offenseDates = new Set(base.facts.filter(({ fact }) => fact.field === "offense_date").map(({ key }) => key));
    const unconfirmed = Object.fromEntries(Object.entries(base.confirmations).filter(([key]) => !offenseDates.has(key)));
    const facts = base.facts.filter(({ fact }) => !(fact.field === "offense_date" && fact.verification === "verified"));
    expect(blocking("novak-rachel")).not.toContain("1st offense: date alleged, month");
    expect(blankLabels(filingData({ ...base, facts, confirmations: unconfirmed }))).toContain("1st offense: date alleged, month");
  });
});

describe("the packet's text, as the proofread and the ready check read it", () => {
  const textOf = (caseId: string, remedy: "expunction" | "nondisclosure" = "expunction") => {
    const data = filingData(input(caseId, remedy));
    const fields = formsFor(data).flatMap((formId) => resolveFields({ form: formId, formId, copy: 1 }, data, {}));
    return renderPacketText(data, fields, { attested: false });
  };

  it("puts a value into the label's blank instead of after it", () => {
    const t = textOf("hollingsworth-dean", "nondisclosure");
    expect(t).toContain("In the 9th District Court\n");
    expect(t).not.toContain("___");
  });

  it("names the option chosen in a radio group, not its number", () => {
    const t = textOf("hollingsworth-dean", "nondisclosure");
    expect(t).toContain("The wait before filing: 5 years (felony)\n");
    expect(t).not.toMatch(/option \d/);
  });

  it("says a copy is attached, as the form's sentence reads", () => {
    const t = textOf("hollingsworth-dean", "nondisclosure");
    expect(t).toContain("A copy of the deferred-adjudication order is attached");
    expect(t).toContain("Exhibit B: Order of discharge and dismissal (order-of-discharge.pdf, page 1)");
  });

  it("writes the county once where the form prints \"County, Texas\" after the blank", () => {
    expect(textOf("hollingsworth-dean", "nondisclosure")).not.toContain("County County");
  });

  it("writes a district court's number as the ordinal the form's sentence needs", () => {
    expect(textOf("pryor-jamal")).toContain("Hearing before the 400th District Court\n");
  });

  it("sends the order to the district clerk, where the petition is filed, even for a county-court charge", () => {
    const text = textOf("mcallister-devon");
    expect(text).toContain("Clerk's address: Criminal Division, 237 E. Locust Street, Suite 206, Angleton, TX 77515");
    // The court clerk served as a respondent is still the clerk of the court that heard the charge.
    expect(text).toContain("Court clerk: mailing address: 237 E. Locust, Ste 102, Angleton, TX 77515");
  });

  it("says what each exhibit is, not just its file", () => {
    expect(textOf("mcallister-devon")).toContain("Exhibit A: Order of dismissal (motion-and-order-to-dismiss.pdf, page 1)");
  });

  it("makes ordinals the usual way, teens included", () => {
    expect(["1", "2", "3", "4", "11", "12", "13", "21", "22", "23", "111", "400"].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "111th", "400th"]);
  });

  it("words the limitations box as the form does: passed before the petition was filed", () => {
    expect(textOf("mcallister-devon")).toContain("[x] 1st offense: e(1) the statute of limitation for this offense has passed before the filing of this petition");
  });

  it("numbers each section of a form once", () => {
    for (const [caseId, remedy] of [["mcallister-devon", "expunction"], ["hollingsworth-dean", "nondisclosure"]] as const) {
      for (const form of textOf(caseId, remedy).split("\n=== ")) {
        const numbers = [...form.matchAll(/^-- (\d+)\./gm)].map((m) => m[1]);
        expect(numbers).toEqual([...new Set(numbers)]);
      }
    }
  });
});
