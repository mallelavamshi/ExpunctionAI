import { z } from "zod";
import { record, type ContentPart } from "./nexus.ts";
import { pngDataUrl } from "./pdf.ts";
import { DOC_TYPES, type AiEvent, type DocType, type PageInput, type Segment } from "./types.ts";

const SYSTEM = `You sort pages from a Texas criminal defense case file.
Document types:
- booking_sheet: jail booking or arrest record (booking number, arrest date, charges)
- charging_instrument: information, complaint or indictment that states the charge
- dismissal_order: motion to dismiss and order, or order of dismissal
- acquittal_judgment: judgment of acquittal or not guilty verdict
- judgment_of_conviction: judgment finding the person guilty and assessing punishment
- deferred_adjudication_order: order deferring adjudication and placing on community supervision
- discharge_order: order discharging from deferred adjudication and dismissing
- dps_criminal_history: Texas DPS computerized criminal history report
- docket_sheet: court docket or case summary listing events
- other: anything else
Set continues_previous_page to true when the page plainly continues the previous page's document
(e.g. "continued", no new caption or title, conditions or signature pages).`;

const Classification = z.object({
  doc_type: z.enum(DOC_TYPES),
  continues_previous_page: z.boolean(),
  confidence: z.number().min(0).max(1),
});

export async function classifyPage(page: PageInput): Promise<{ docType: DocType; continues: boolean; confidence: number; event: AiEvent }> {
  const content: ContentPart[] = page.hasTextLayer
    ? [{ type: "text", text: `Page ${page.page} of ${page.file}. Page text:\n\n${page.text.slice(0, 6000)}` }]
    : [
        { type: "text", text: `Page ${page.page} of ${page.file}, a scanned image:` },
        { type: "image_url", image_url: { url: pngDataUrl(page.png!) } },
      ];
  const { data, event } = await record({
    step: "classify",
    target: `${page.file} p${page.page}`,
    tool: "classify_page",
    description: "Record what kind of document this page belongs to",
    schema: Classification,
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content },
    ],
    maxTokens: 300,
  });
  return { docType: data.doc_type, continues: data.continues_previous_page, confidence: data.confidence, event };
}

/** Group a file's pages into documents: a new document starts unless the page continues the last one. */
export function buildSegments(
  pages: PageInput[],
  results: { docType: DocType; continues: boolean; confidence: number; model: string }[],
): Segment[] {
  const segments: Segment[] = [];
  pages.forEach((p, i) => {
    const r = results[i]!;
    const last = segments.at(-1);
    const sameFile = last?.file === p.file;
    if (last && sameFile && (r.continues || r.docType === last.docType)) {
      last.pages.push(p.page);
      last.confidence = Math.min(last.confidence, r.confidence);
    } else {
      segments.push({ file: p.file, docType: r.docType, pages: [p.page], confidence: r.confidence, model: r.model });
    }
  });
  return segments;
}
