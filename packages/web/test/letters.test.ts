/** The firm's own letters: the cover letter to the clerk, and after a grant one letter per agency in the order. */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { judgeCase, keyFacts, type CaseJudgment } from "@expunction/judge";
import type { CaseResult } from "@expunction/reader/core";
import type { Directory } from "../server/directory.ts";
import { identityFrom } from "../server/identity.ts";
import { filingData, type FilingInput } from "../server/forms/data.ts";
import { formsFor } from "../server/forms/forms.ts";
import { formTitle } from "../server/forms/catalog.ts";
import { agencyKey } from "../server/directory.ts";
import { afterOrderLetters, clerkCoverLetter, grantedOn } from "../server/forms/letters.ts";
import { confirmationsFor } from "../../../scripts/story-check.ts";
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from "pdf-lib";
import { letterPdf } from "../server/forms/letter-pdf.ts";

/** The text drawn on a PDF's pages (standard fonts write it as hex strings in the content streams). */
async function pdfText(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  let out = "";
  for (const page of doc.getPages()) {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map((r) => doc.context.lookup(r)) : [contents];
    for (const st of streams) if (st instanceof PDFRawStream) out += Buffer.from(decodePDFRawStream(st).decode()).toString("latin1");
  }
  return out.replace(/<([0-9A-Fa-f]+)>/g, (_, h: string) => Buffer.from(h, "hex").toString("latin1"));
}

const REPO = resolve(import.meta.dirname, "../../..");
const AS_OF = "2026-12-17";
const DIRECTORY = JSON.parse(readFileSync(join(REPO, "seed", "directory.json"), "utf8")) as Directory;

function input(caseId: string, remedy: "expunction" | "nondisclosure" = "expunction"): FilingInput {
  const r = JSON.parse(readFileSync(join(REPO, "seed", "cases", `${caseId}.json`), "utf8")) as CaseResult;
  const confirmations = confirmationsFor(r, JSON.parse(readFileSync(join(REPO, "fixtures", "truth", `${caseId}.json`), "utf8")));
  const judgment: CaseJudgment = judgeCase(r, { asOf: AS_OF, confirmations });
  const facts = keyFacts(r.facts);
  for (const arrest of judgment.arrests)
    for (const charge of arrest.charges) {
      const finding = charge.findings.find((f) => f.remedy === remedy);
      if (charge.id === "C1" && finding) return { judgment, arrest, charge, finding, identity: identityFrom(facts, confirmations), facts, confirmations, segments: r.segments ?? [], directory: DIRECTORY };
    }
  throw new Error(`${caseId} has no ${remedy} finding`);
}

const text = (l: { to: string[]; re: string; lines: string[]; enclosures: string[] }) => [...l.to, l.re, ...l.lines, ...l.enclosures].join("\n");

describe("the cover letter to the district clerk", () => {
  const d = filingData(input("mcallister-devon"));
  const letter = clerkCoverLetter(d, { today: AS_OF, exhibits: true });

  it("is addressed to the county's district clerk and lists every form enclosed, then the exhibits", () => {
    expect(letter.to[0]).toBe(d.districtClerk!.name);
    expect(letter.to[0]).toMatch(/District Clerk/);
    for (const form of formsFor(d)) expect(text(letter)).toContain(formTitle(form).replace(/^\S+ /, ""));
    expect(text(letter)).toContain("Exhibits");
  });

  it("asks for the hearing no sooner than the 30th day, as art. 55A.254 sets it", () => {
    expect(text(letter)).toContain("55A.254");
    expect(text(letter)).toMatch(/30th day|thirty days/);
  });

  it("is signed by the firm's lawyer with the bar number", () => {
    expect(text(letter)).toContain(d.firm.lawyer);
    expect(text(letter)).toContain(d.firm.barNumber);
  });

  it("prints as a finished letter for the clerk, with no draft marking", async () => {
    const text = await pdfText(await letterPdf(letter));
    expect(text).toContain("Dear Clerk:");
    expect(text).not.toMatch(/draft/i);
  });

  it("doesn't cite the expunction article for a nondisclosure", () => {
    const nd = filingData(input("adewale-tobi", "nondisclosure"));
    expect(text(clerkCoverLetter(nd, { today: AS_OF, exhibits: false }))).not.toContain("55A");
  });
});

describe("the day the order was signed", () => {
  it("is the grant's own date, not a later letter's", () => {
    const history = [
      { at: "2026-12-01T15:00:00.000Z", status: "filed" as const, date: "2026-12-01" },
      { at: "2026-12-15T15:00:00.000Z", status: "granted" as const, date: "2026-12-15" },
      { at: "2026-12-16T15:00:00.000Z", status: "granted" as const, date: "2026-12-16", note: "Sent to Lake Jackson Police Department" },
    ];
    expect(grantedOn(history)).toBe("2026-12-15");
    expect(grantedOn(history.slice(0, 1))).toBeNull();
  });
});

describe("the letters after a grant", () => {
  const d = filingData(input("mcallister-devon"));
  const letters = afterOrderLetters(d, { today: AS_OF, grantedOn: "2026-12-15", causeNumber: "2026-CV-0417" });

  it("writes one letter for each agency the order names, apart from the court and the district clerk it was filed with", () => {
    const named = d.agencies.filter((a) => a.category !== "court" && agencyKey(a.name) !== agencyKey(d.districtClerk!.name)).map((a) => a.name);
    expect(named).toContain(d.agencies.find((a) => a.category === "dps")!.name);
    expect(letters.filter((l) => l.kind === "agency").map((l) => l.to[0])).toEqual(named);
    expect(new Set(letters.map((l) => l.key)).size).toBe(letters.length);
  });

  it("writes an office's address under its name without repeating the name, even one with a comma in it", () => {
    const dps = letters.find((l) => l.key === "dps")!;
    expect(dps.to[0]).toBe("Texas Department of Public Safety, Crime Records Service");
    expect(dps.to.slice(1).join(" ")).not.toContain("Department of Public Safety");
    expect(dps.to.at(-1)).toMatch(/^Austin, TX 78765/);
  });

  it("adds one letter for private background-check companies under § 411.0851", () => {
    const bg = letters.filter((l) => l.kind === "background");
    expect(bg).toHaveLength(1);
    expect(text(bg[0]!)).toContain("411.0851");
  });

  it("names the order's cause number and the day it was signed", () => {
    for (const l of letters) {
      expect(text(l)).toContain("2026-CV-0417");
      expect(text(l)).toContain("December 15, 2026");
    }
  });
});
