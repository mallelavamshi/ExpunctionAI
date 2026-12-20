import { z } from "zod";
import { record, type ContentPart } from "./nexus.ts";
import { pngDataUrl } from "./png.ts";
import { DOC_TYPES, type AiEvent, type DocType, type PageInput, type Rotation, type Segment } from "./types.ts";

const SYSTEM = `You sort pages from a Texas criminal defense case file. Any paper can appear: typed court papers,
handwritten jail and police forms, scans, faxes and phone photos, partly illegible.
Pick the closest role for each page:
- booking_sheet: any record made at arrest or jail intake: booking sheet, arrest report, offense report,
  probable-cause affidavit, jail intake or medical/mental screening, magistrate's warning, bond
- charging_instrument: complaint, information, indictment, citation that states the charge
- dismissal_order: motion to dismiss and order, order of dismissal, nolle prosequi
- acquittal_judgment: judgment of acquittal or not-guilty verdict
- judgment_of_conviction: judgment finding the person guilty and assessing punishment
- deferred_adjudication_order: order deferring adjudication and placing on community supervision
- discharge_order: order discharging from deferred adjudication and dismissing
- charge_declined: prosecutor's refusal or rejection, notice declining to file a charge, grand jury no-bill
- dps_criminal_history: any criminal history printout (DPS, FBI, county)
- docket_sheet: docket, case summary, register of actions listing events
- intake_sheet: the firm's client intake sheet or any identity paper (client questionnaire, copy of a driver's license or ID)
- other: anything else
Also record:
- title: what the paper calls itself, copied from its heading (e.g. "Magistrate's Warning",
  "Screening Form for Suicide and Medical/Mental/Developmental Impairments"). Empty if none.
- rotation: how many degrees clockwise to turn the page image so it reads upright: 0, 90, 180 or 270.
  Use 0 for upright pages and pages read from a text layer.
- continues_previous_page: true when the page plainly continues the previous page's document
  (e.g. "continued", no new caption or title, conditions or signature pages).`;

const Classification = z.object({
  doc_type: z.enum(DOC_TYPES),
  title: z.string(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  continues_previous_page: z.boolean(),
  confidence: z.number().min(0).max(1),
});

export async function classifyPage(
  page: PageInput,
  opts: { apiKey?: string } = {},
): Promise<{ docType: DocType; title: string; rotation: Rotation; continues: boolean; confidence: number; event: AiEvent }> {
  const content: ContentPart[] = page.hasTextLayer
    ? [
        { type: "text", text: `Page ${page.page} of ${page.file}. Page text:\n\n${page.text.slice(0, 6000)}` },
        ...(page.imageContent && page.png
          ? [
              { type: "text" as const, text: "The page image, with the signatures, handwriting or stamps the text doesn't hold:" },
              { type: "image_url" as const, image_url: { url: pngDataUrl(page.png) } },
            ]
          : []),
      ]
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
    maxTokens: 600,
    reasoningEffort: "none",
    ...(opts.apiKey ? { apiKey: opts.apiKey } : {}),
  });
  return { docType: data.doc_type, title: data.title.trim(), rotation: data.rotation, continues: data.continues_previous_page, confidence: data.confidence, event };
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
  results: { docType: DocType; continues: boolean; confidence: number; model: string; title?: string; rotation?: Rotation; unread?: string }[],
): Segment[] {
  const segments: Segment[] = [];
  pages.forEach((p, i) => {
    const r = results[i]!;
    const last = segments.at(-1);
    const sameFile = last?.file === p.file;
    const sameType = r.docType === last?.docType;
    const merge = sameType ? !(p.hasTextLayer && startsNewDocument(p.text)) : r.continues;
    // A page that couldn't be sorted stands alone, and nothing joins it.
    if (last && sameFile && merge && !r.unread && !last.unread) {
      last.pages.push(p.page);
      last.confidence = Math.min(last.confidence, r.confidence);
    } else {
      segments.push({
        file: p.file,
        docType: r.docType,
        pages: [p.page],
        confidence: r.confidence,
        model: r.model,
        ...(r.title !== undefined ? { title: r.title } : {}),
        ...(r.rotation !== undefined ? { rotation: r.rotation } : {}),
        ...(r.unread ? { unread: r.unread } : {}),
      });
    }
  });
  return segments;
}
