import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as mupdf from "mupdf";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSegments, classifyPage } from "../src/classify.ts";
import { extractSegment } from "../src/extract.ts";
import { FIELDS } from "../src/fields.ts";
import { loadPdf } from "../src/pdf.ts";
import { readCase } from "../src/read-case.ts";
import { readPages } from "../src/read-pages.ts";
import type { PageInput } from "../src/types.ts";

type Body = {
  messages: { role: string; content: string | { type: string; text?: string; image_url?: { url: string } }[] }[];
  tools: { function: { name: string; parameters: unknown } }[];
};

/** A fetch stub that records every request body and answers each tool call from `reply`. */
function stubNexus(reply: (tool: string, body: Body, call: number) => unknown) {
  const calls: { tool: string; body: Body }[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Body;
    const tool = body.tools[0]!.function.name;
    calls.push({ tool, body });
    const args = reply(tool, body, calls.length);
    return Response.json({
      model: "stub-model",
      choices: [{ message: { tool_calls: [{ function: { name: tool, arguments: JSON.stringify(args) } }] } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
  });
  return calls;
}

const textOf = (body: Body): string =>
  body.messages.map((m) => (typeof m.content === "string" ? m.content : m.content.map((p) => p.text ?? "").join("\n"))).join("\n");

const imagesOf = (body: Body): string[] =>
  body.messages.flatMap((m) => (typeof m.content === "string" ? [] : m.content.filter((p) => p.type === "image_url").map((p) => p.image_url!.url)));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("classification for any paper", () => {
  it("lists the widened roles in the prompt and keeps the response's title and rotation", async () => {
    stubNexus((tool) =>
      tool === "classify_page"
        ? { doc_type: "booking_sheet", title: "Magistrate's Warning", rotation: 180, continues_previous_page: false, confidence: 0.9 }
        : { facts: [] },
    );
    const page: PageInput = { file: "warning.pdf", page: 1, text: "MAGISTRATE'S WARNING", hasTextLayer: true };
    const r = await classifyPage(page, { apiKey: "k" });
    expect(r.docType).toBe("booking_sheet");
    expect(r.title).toBe("Magistrate's Warning");
    expect(r.rotation).toBe(180);

    const calls = stubNexus(() => ({ doc_type: "booking_sheet", title: "Magistrate's Warning", rotation: 180, continues_previous_page: false, confidence: 0.9 }));
    await classifyPage(page, { apiKey: "k" });
    const prompt = textOf(calls[0]!.body).toLowerCase();
    for (const phrase of [
      "booking sheet",
      "arrest report",
      "probable-cause",
      "jail intake",
      "magistrate",
      "bond",
      "complaint",
      "information",
      "indictment",
      "citation",
      "nolle prosequi",
      "judgment of acquittal",
      "not-guilty",
      "no-bill",
      "criminal history",
      "register of actions",
      "client questionnaire",
      "driver's license",
      "title",
      "rotation",
    ]) {
      expect(prompt).toContain(phrase);
    }

    const segments = buildSegments(
      [page],
      [{ docType: r.docType, title: r.title, rotation: r.rotation, continues: r.continues, confidence: r.confidence, model: r.event.model }],
    );
    expect(segments[0]).toMatchObject({ title: "Magistrate's Warning", rotation: 180 });
  });
});

describe("extraction asks for every field", () => {
  it("offers the whole field list, not only the role's, and accepts sid, trn and aliases", async () => {
    const calls = stubNexus((tool) =>
      tool === "record_facts"
        ? {
            facts: [
              { field: "sid", value: "TX 01234567", quote: "SID TX 01234567", page: 1, group: 1, legibility: "clear" },
              { field: "trn", value: "9102331457A001", quote: "TRN 9102331457A001", page: 1, group: 1, legibility: "clear" },
              { field: "aliases", value: "M. Okafor, Malik K. Okafor", quote: "AKA M. Okafor, Malik K. Okafor", page: 1, group: 1, legibility: "clear" },
            ],
          }
        : { doc_type: "booking_sheet", title: "Booking Sheet", rotation: 0, continues_previous_page: false, confidence: 0.9 },
    );
    const segment = { file: "booking.pdf", docType: "booking_sheet" as const, pages: [1], confidence: 0.9, model: "stub-model", title: "Booking Sheet", rotation: 0 as const };
    const page: PageInput = { file: "booking.pdf", page: 1, text: "SID TX 01234567 TRN 9102331457A001 AKA M. Okafor, Malik K. Okafor", hasTextLayer: true };
    const r = await extractSegment(segment, [page], { apiKey: "k" });
    expect(r?.facts.map((f) => f.field)).toEqual(["sid", "trn", "aliases"]);
    expect(r?.facts.every((f) => f.legibility === "clear")).toBe(true);

    const body = calls[0]!.body;
    const schema = body.tools[0]!.function.parameters as { properties: { facts: { items: { properties: { field: { enum: string[] } } } } } };
    expect(schema.properties.facts.items.properties.field.enum).toEqual(expect.arrayContaining(Object.keys(FIELDS)));
    const prompt = textOf(body);
    for (const field of Object.keys(FIELDS)) expect(prompt).toContain(`- ${field}:`);
    expect(prompt).toContain(FIELDS.supervision_period.hint); // not typical for a booking sheet
  });

  it("still reads a document that fits no role", async () => {
    const calls = stubNexus(() => ({ facts: [{ field: "person_name", value: "Malik Okafor", quote: "Malik Okafor", page: 1, group: 1, legibility: "clear" }] }));
    const segment = { file: "note.pdf", docType: "other" as const, pages: [1], confidence: 0.5, model: "stub-model" };
    const r = await extractSegment(segment, [{ file: "note.pdf", page: 1, text: "Malik Okafor", hasTextLayer: true }], { apiKey: "k" });
    expect(r?.facts[0]?.field).toBe("person_name");
    expect(calls).toHaveLength(1);
  });
});

describe("a paper the model can't finish", () => {
  it("gives extraction room for a full arrest report", async () => {
    const calls = stubNexus((tool) =>
      tool === "classify_page" ? { doc_type: "booking_sheet", title: "CR-43", rotation: 0, continues_previous_page: false, confidence: 0.9 } : { facts: [] },
    );
    await readPages("case-long", [{ file: "cr-43.pdf", page: 1, text: "Texas Peace Officer's Arrest Report", hasTextLayer: true }], { apiKey: "k" });
    const extract = calls.find((c) => c.tool === "record_facts")!.body as unknown as { max_tokens: number; reasoning_effort?: string };
    expect(extract.max_tokens).toBeGreaterThanOrEqual(6000);
    // A routed reasoning model otherwise spends the budget thinking: on the sample papers, no reasoning
    // read as many facts right with an eighth of the tokens, and left no paper unread.
    expect(extract.reasoning_effort).toBe("none");
    // Sorting a page is a short answer too: with reasoning, a three-page judgment's last page
    // spent its whole 300-token budget thinking and came back cut off, twice.
    const classify = calls.find((c) => c.tool === "classify_page")!.body as unknown as { max_tokens: number; reasoning_effort?: string };
    expect(classify.reasoning_effort).toBe("none");
    expect(classify.max_tokens).toBeGreaterThanOrEqual(600);
  });

  it("marks the paper unread for the lawyer and goes on reading the others", async () => {
    stubNexus((tool, body) => {
      if (tool === "classify_page") return { doc_type: textOf(body).includes("QQ-17") ? "booking_sheet" : "dismissal_order", title: "", rotation: 0, continues_previous_page: false, confidence: 0.9 };
      if (textOf(body).includes("QQ-17")) return { not: "the schema" };
      return { facts: [{ field: "disposition", value: "dismissed", quote: "is hereby DISMISSED", page: 1, group: 1, legibility: "clear" }] };
    });
    const r = await readPages("case-partial", [
      { file: "arrest.pdf", page: 1, text: "Form QQ-17 arrest report", hasTextLayer: true },
      { file: "order.pdf", page: 1, text: "The case is hereby DISMISSED", hasTextLayer: true },
    ], { apiKey: "k" });
    expect(r.segments.find((s) => s.file === "arrest.pdf")?.unread).toMatch(/^Nexus Auto gave no usable answer after 2 tries \(.+\)\.$/);
    expect(r.segments.find((s) => s.file === "order.pdf")?.unread).toBeUndefined();
    expect(r.facts.map((f) => f.field)).toEqual(["disposition"]);
    expect(r.events.filter((e) => e.step === "extract")).toHaveLength(2); // the failed call's tokens still count
  });

  it("marks a page it couldn't sort as unread, not the whole case", async () => {
    stubNexus((tool, body) => (tool === "classify_page" && textOf(body).includes("QQ-29") ? { nonsense: true } : tool === "classify_page" ? { doc_type: "dismissal_order", title: "", rotation: 0, continues_previous_page: false, confidence: 0.9 } : { facts: [] }));
    const r = await readPages("case-unsorted", [
      { file: "smudge.pdf", page: 1, text: "Form QQ-29, smudged", hasTextLayer: true },
      { file: "order.pdf", page: 1, text: "ORDER", hasTextLayer: true },
    ], { apiKey: "k" });
    expect(r.segments.find((s) => s.file === "smudge.pdf")).toMatchObject({ docType: "other", unread: expect.stringMatching(/^Nexus Auto gave no usable answer/) });
    expect(r.segments.find((s) => s.file === "order.pdf")?.docType).toBe("dismissal_order");
  });
});

describe("legibility and turned pages", () => {
  it("marks an illegible fact illegible, untrusted, and keeps its page", async () => {
    stubNexus((tool) =>
      tool === "classify_page"
        ? { doc_type: "booking_sheet", title: "Jail Screening", rotation: 0, continues_previous_page: false, confidence: 0.8 }
        : { facts: [{ field: "person_name", value: "", quote: "", page: 1, group: 1, legibility: "illegible" }] },
    );
    const page: PageInput = { file: "screening.pdf", page: 1, text: "Jail Screening\nName: [smudged]", hasTextLayer: true };
    const r = await readPages("case-illegible", [page], { apiKey: "k" });
    expect(r.facts).toHaveLength(1);
    expect(r.facts[0]).toMatchObject({ field: "person_name", value: "", file: "screening.pdf", page: 1, verification: "illegible", legibility: "illegible" });
    expect(r.totals.verification.illegible).toBe(1);
    expect(r.segments[0]?.title).toBe("Jail Screening");
  });

  it("reads a page said to be rotated 180 again upright", async () => {
    let classifyCalls = 0;
    const calls = stubNexus((tool) => {
      if (tool === "classify_page") {
        classifyCalls++;
        return {
          doc_type: "booking_sheet",
          title: "Booking Sheet",
          rotation: classifyCalls === 1 ? 180 : 0,
          continues_previous_page: false,
          confidence: classifyCalls === 1 ? 0.7 : 0.95,
        };
      }
      return { facts: [] };
    });
    const scan = loadPdf(resolve(import.meta.dirname, "../../../fixtures/inbox/bell-marcus/cr-43-arrest-report.pdf")).find((p) => p.png)!;
    expect(scan.png).toBeTruthy();
    const r = await readPages("case-rotated", [{ ...scan }], { apiKey: "k" });
    expect(classifyCalls).toBe(2);
    const classify = calls.filter((c) => c.tool === "classify_page");
    const extract = calls.filter((c) => c.tool === "record_facts");
    expect(classify).toHaveLength(2);
    expect(extract).toHaveLength(1);
    const first = imagesOf(classify[0]!.body)[0]!;
    const second = imagesOf(classify[1]!.body)[0]!;
    expect(second).not.toBe(first);
    expect(imagesOf(extract[0]!.body)[0]).toBe(second);
    expect(r.segments[0]?.rotation).toBe(180);
  }, 30_000); // turns a full-page scan

  it("reads a .jpg in a case folder as a one-page scan", async () => {
    const dir = mkdtempSync(join(tmpdir(), "case-jpg-"));
    try {
      const pdf = readFileSync(resolve(import.meta.dirname, "../../../fixtures/cases/whitfield-dana/cr-43-arrest-report.pdf"));
      const doc = mupdf.Document.openDocument(pdf, "application/pdf");
      const pdfPage = doc.loadPage(0);
      const pix = pdfPage.toPixmap(mupdf.Matrix.scale(1, 1), mupdf.ColorSpace.DeviceGray, false, true);
      writeFileSync(join(dir, "photo.JPG"), pix.asJPEG(80));
      pix.destroy();
      pdfPage.destroy();
      doc.destroy();

      const calls = stubNexus((tool) =>
        tool === "classify_page"
          ? { doc_type: "booking_sheet", title: "Booking Photo", rotation: 0, continues_previous_page: false, confidence: 0.8 }
          : { facts: [] },
      );
      const r = await readCase(dir, { apiKey: "k" });
      expect(r.files).toEqual([{ file: "photo.JPG", pages: 1, scannedPages: [1] }]);
      expect(calls.map((c) => c.tool)).toEqual(["classify_page", "record_facts"]);
      expect(imagesOf(calls[0]!.body)[0]).toMatch(/^data:image\/png;base64,/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a typed page with handwriting or signatures on it", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  const page: PageInput = { file: "order.pdf", page: 1, text: "ORDER OF DISMISSAL\nCause No. 17-CC-0419\nJudge Presiding", hasTextLayer: true, imageContent: true, png };

  it("is sorted from its text and its image together", async () => {
    const calls = stubNexus(() => ({ doc_type: "dismissal_order", title: "Order of Dismissal", rotation: 0, continues_previous_page: false, confidence: 0.9 }));
    await classifyPage(page, { apiKey: "k" });
    expect(textOf(calls[0]!.body)).toContain("Cause No. 17-CC-0419");
    expect(imagesOf(calls[0]!.body)).toHaveLength(1);
  });

  it("is read from its text and its image together, told what each holds", async () => {
    const calls = stubNexus(() => ({ facts: [] }));
    const segment = { file: "order.pdf", docType: "dismissal_order" as const, pages: [1], confidence: 0.9, model: "stub-model", title: "Order of Dismissal", rotation: 0 as const };
    await extractSegment(segment, [page], { apiKey: "k" });
    const prompt = textOf(calls[0]!.body);
    expect(prompt).toContain("Cause No. 17-CC-0419");
    expect(prompt).toMatch(/handwriting|signature/i);
    expect(imagesOf(calls[0]!.body)).toHaveLength(1);
  });
});

describe("a paper with one charge per page", () => {
  it("gives each page's charge its own group when the model gave them one, and keeps the person in group 1", async () => {
    const fact = (field: string, value: string, page: number) => ({ field, value, quote: `${field} ${value}`, page, group: 1, legibility: "clear" });
    stubNexus(() => ({
      facts: [
        fact("person_name", "Hana Sato", 1),
        fact("offense", "DWI", 1),
        fact("offense_level", "class_b", 1),
        fact("person_name", "Hana Sato", 2),
        fact("offense", "EVADING ARREST/DETENTION", 2),
        fact("offense_level", "class_a", 2),
        fact("arrest_date", "2019-10-06", 2),
      ],
    }));
    const segment = { file: "cr-43.pdf", docType: "booking_sheet" as const, pages: [1, 2], confidence: 0.9, model: "stub-model", title: "CR-43", rotation: 0 as const };
    const pages: PageInput[] = [1, 2].map((page) => ({ file: "cr-43.pdf", page, text: "", hasTextLayer: false, png: new Uint8Array([1]) }));
    const r = await extractSegment(segment, pages, { apiKey: "k" });
    const groupOf = (field: string, value: string) => r!.facts.find((f) => f.field === field && f.value === value)!.group;
    expect(groupOf("offense", "DWI")).toBe(1);
    expect(groupOf("offense_level", "class_b")).toBe(1);
    expect(groupOf("offense", "EVADING ARREST/DETENTION")).toBe(2);
    expect(groupOf("offense_level", "class_a")).toBe(2);
    expect(groupOf("arrest_date", "2019-10-06")).toBe(2);
    expect(r!.facts.filter((f) => f.field === "person_name").every((f) => f.group === 1)).toBe(true);
  });

  it("leaves one charge across two pages in one group", async () => {
    const fact = (field: string, value: string, page: number) => ({ field, value, quote: `${field} ${value}`, page, group: 1, legibility: "clear" });
    stubNexus(() => ({ facts: [fact("offense", "Theft of Property >= $100 < $750", 1), fact("offense", "THEFT PROP >=$100<$750", 2), fact("disposition", "dismissed", 2)] }));
    const segment = { file: "order.pdf", docType: "dismissal_order" as const, pages: [1, 2], confidence: 0.9, model: "stub-model", title: "Order", rotation: 0 as const };
    const r = await extractSegment(segment, [1, 2].map((page) => ({ file: "order.pdf", page, text: "x".repeat(50), hasTextLayer: true })), { apiKey: "k" });
    expect(r!.facts.every((f) => f.group === 1)).toBe(true);
  });
});
