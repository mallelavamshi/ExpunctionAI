import { z } from "zod";
import { DISPOSITIONS, FIELDS, FIELDS_BY_TYPE, OFFENSE_LEVELS, fieldKind, type FieldName } from "./fields.ts";
import { record, type ContentPart } from "./nexus.ts";
import { pngDataUrl } from "./png.ts";
import type { AiEvent, PageInput, Segment } from "./types.ts";

const SYSTEM = `You read documents from a Texas criminal defense case file and record facts with proof.
Rules:
- Record only facts printed on these pages. If a field is not on the pages, leave it out. Never guess.
- value formats: dates as YYYY-MM-DD. offense_level as one of: ${OFFENSE_LEVELS.join(", ")}.
  disposition as one of: ${DISPOSITIONS.join(", ")} (not_filed = the prosecutor refused or declined to file; no_billed only when a grand jury returned a no-bill). Names as First Last.
  sex as female or male. Driver's license, Social Security numbers and addresses as printed. Other values as written.
- quote: copy the exact words on the page that show the value, including the label on the same line
  (for example "ARREST DATE 03/04/2021"). Keep it under 25 words. Do not reword, reformat or fix it.
- page: the page number from the "Page N" marker the quote is on.
- group: 1, unless the document lists more than one arrest or charge; then number each arrest or
  charge 1, 2, ... in the order listed, and give facts about the person group 1.`;

function schemaFor(fields: FieldName[]) {
  return z.object({
    facts: z.array(
      z.object({
        field: z.enum(fields as [FieldName, ...FieldName[]]),
        value: z.string().min(1),
        quote: z.string().min(1),
        page: z.number().int().min(1),
        group: z.number().int().min(1),
      }),
    ),
  });
}

export type RawFact = { field: FieldName; value: string; quote: string; page: number; group: number };

/** Dates should arrive as YYYY-MM-DD; fix the occasional M/D/YYYY. */
function tidyValue(field: FieldName, value: string): string {
  const v = value.trim();
  if (fieldKind(field) === "date") {
    const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return `${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
  }
  if (fieldKind(field) === "level" || fieldKind(field) === "disposition") return v.toLowerCase().replace(/[\s-]+/g, "_");
  if (field === "sex") {
    const sex = v.toLowerCase();
    if (sex === "f" || sex === "female") return "female";
    if (sex === "m" || sex === "male") return "male";
  }
  return v;
}

export async function extractSegment(segment: Segment, pages: PageInput[], opts: { apiKey?: string } = {}): Promise<{ facts: RawFact[]; event: AiEvent } | null> {
  const fields = FIELDS_BY_TYPE[segment.docType];
  if (!fields.length) return null;

  const content: ContentPart[] = [
    {
      type: "text",
      text:
        `Document type: ${segment.docType}. File: ${segment.file}.\n` +
        `Fields to record:\n${fields.map((f) => `- ${f}: ${FIELDS[f].hint}`).join("\n")}`,
    },
  ];
  for (const p of pages) {
    if (p.hasTextLayer) content.push({ type: "text", text: `--- Page ${p.page} ---\n${p.text.slice(0, 12000)}` });
    else {
      content.push({ type: "text", text: `--- Page ${p.page} (scanned image) ---` });
      content.push({ type: "image_url", image_url: { url: pngDataUrl(p.png!) } });
    }
  }

  const { data, event } = await record({
    step: "extract",
    target: `${segment.file} p${segment.pages.join(",")}`,
    tool: "record_facts",
    description: "Record each fact found on the pages, with the exact quote that shows it",
    schema: schemaFor(fields),
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content },
    ],
    maxTokens: 2000,
    ...(opts.apiKey ? { apiKey: opts.apiKey } : {}),
  });
  return { facts: data.facts.map((f) => ({ ...f, value: tidyValue(f.field, f.value) })), event };
}
