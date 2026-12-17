import { z } from "zod";
import { record, type ContentPart } from "./nexus.ts";
import { pngDataUrl } from "./png.ts";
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
- charge_declined: prosecutor's notice refusing or declining to file a charge after an arrest
- dps_criminal_history: Texas DPS computerized criminal history report
- docket_sheet: court docket or case summary listing events
- intake_sheet: firm client intake sheet (name, date of birth, sex, race, driver's license, Social Security number, address at arrest)
- other: anything else
Set continues_previous_page to true when the page plainly continues the previous page's document
(e.g. "continued", no new caption or title, conditions or signature pages).`;

const Classification = z.object({
  doc_type: z.enum(DOC_TYPES),
  continues_previous_page: z.boolean(),
  confidence: z.number().min(0).max(1),
});

export async function classifyPage(page: PageInput, opts: { apiKey?: string } = {}): Promise<{ docType: DocType; continues: boolean; confidence: number; event: AiEvent }> {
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
    ...(opts.apiKey ? { apiKey: opts.apiKey } : {}),
  });
  return { docType: data.doc_type, continues: data.continues_previous_page, confidence: data.confidence, event };
}

/** How many non-empty lines count as "the top of the page". */
const TOP_LINES = 15;
/** A caption line on its own, e.g. "CAUSE NO. 2389117" or "Cause No. MD-0413-2019". */
const CAPTION = /^cause\s+(?:no\.?|number)\s*:?\s*[a-z0-9][\w-]*/i;
const PAGE_OF = /\bpage\s+(\d+)\s+of\s+\d+\b/gi;
const CONTINUED = /\bcontinued\b|\(cont\.?\)/i;

/**
 * True when a page plainly begins a new document: a cause-number caption near the top or
 * "Page 1 of N", and no continuation marker ("Page 2 of 3", "continued", "(cont.)").
 * Page numbers count anywhere on the page (they are often footers); captions and
 * "continued" only near the top, since body text can mention another cause or a continued hearing.
 */
export function startsNewDocument(text: string): boolean {
  const top = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, TOP_LINES);
  const pageNumbers = [...text.matchAll(PAGE_OF)].map((m) => Number(m[1]));
  if (pageNumbers.some((n) => n > 1)) return false;
  if (top.some((l) => CONTINUED.test(l))) return false;
  return pageNumbers.includes(1) || top.some((l) => CAPTION.test(l));
}

/**
 * Group a file's pages into documents. A typed page of the same type merges unless it plainly
 * starts a new document (so two orders back to back stay apart); a scan merges when it continues
 * or has the same type; a page of another type merges only when it continues.
 */
export function buildSegments(
  pages: PageInput[],
  results: { docType: DocType; continues: boolean; confidence: number; model: string }[],
): Segment[] {
  const segments: Segment[] = [];
  pages.forEach((p, i) => {
    const r = results[i]!;
    const last = segments.at(-1);
    const sameFile = last?.file === p.file;
    const sameType = r.docType === last?.docType;
    const merge = sameType ? !(p.hasTextLayer && startsNewDocument(p.text)) : r.continues;
    if (last && sameFile && merge) {
      last.pages.push(p.page);
      last.confidence = Math.min(last.confidence, r.confidence);
    } else {
      segments.push({ file: p.file, docType: r.docType, pages: [p.page], confidence: r.confidence, model: r.model });
    }
  });
  return segments;
}
