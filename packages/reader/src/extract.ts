import { z } from "zod";
import { DISPOSITIONS, FIELDS, FIELDS_BY_TYPE, OFFENSE_LEVELS, fieldKind, type FieldName } from "./fields.ts";
import { record, type ContentPart } from "./nexus.ts";
import { pngDataUrl } from "./png.ts";
import type { AiEvent, Legibility, PageInput, Segment } from "./types.ts";

const SYSTEM = `You read documents from a Texas criminal defense case file and record facts with proof.
These can be any papers: court papers, arrest reports, jail intake or medical/mental screenings,
magistrate's warnings, bonds, rap sheets, phone photos, faxes, handwriting, partly illegible pages.
Rules:
- Record every fact the pages actually state, from any field in the list. The role's typical fields
  are only a hint; if the pages state another field, record it too. If a field is not on the pages,
  leave it out. Never guess.
- legibility: "clear" when the value is plainly readable; "unsure" when only partly readable (give
  what you can read); "illegible" when handwriting, a smudge, a fold or a scan makes the value
  unreadable: return the field with an empty value and "illegible". Never fill in an illegible
  value by guessing.
- value formats: dates as YYYY-MM-DD. offense_level as one of: ${OFFENSE_LEVELS.join(", ")}.
  disposition as one of: ${DISPOSITIONS.join(", ")} (not_filed = the prosecutor refused or declined to file; no_billed only when a grand jury returned a no-bill). Names as First Last.
  sex as female or male. Driver's license, Social Security numbers, SID, TRN and addresses as printed. Other values as written.
- quote: copy the exact words on the page that show the value, including the label on the same line
  (for example "ARREST DATE 03/04/2021"). Keep it under 25 words. Do not reword, reformat or fix it.
  When a page comes as text and image, quote typed words as the text gives them, and a signature,
  handwriting or stamp the text lacks as it appears in the image.
  For an illegible fact, quote the label or nearby words if any are readable; otherwise leave the quote empty.
- page: the page number from the "Page N" marker the quote is on.
- group: 1, unless the document lists more than one arrest or charge; then number each arrest or
  charge 1, 2, ... in the order listed, and give facts about the person group 1.`;

const ALL_FIELDS = Object.keys(FIELDS) as [FieldName, ...FieldName[]];

function schemaFor() {
  return z.object({
    facts: z.array(
      z.object({
        field: z.enum(ALL_FIELDS),
        value: z.string(),
        quote: z.string(),
        page: z.number().int().min(1),
        group: z.number().int().min(1),
        legibility: z.enum(["clear", "unsure", "illegible"]),
      }),
    ),
  });
}

export type RawFact = { field: FieldName; value: string; quote: string; page: number; group: number; legibility: Legibility };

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
  const typical = FIELDS_BY_TYPE[segment.docType];
  const fields = Object.keys(FIELDS) as FieldName[];

  const content: ContentPart[] = [
    {
      type: "text",
      text:
        `Document type: ${segment.docType}${segment.title ? ` ("${segment.title}")` : ""}. File: ${segment.file}.\n` +
        `Typical fields for this role (a hint only): ${typical.length ? typical.join(", ") : "none in particular"}.\n` +
        `Record every fact these pages state, from any of these fields:\n${fields.map((f) => `- ${f}: ${FIELDS[f].hint}`).join("\n")}`,
    },
  ];
  for (const p of pages) {
    if (p.hasTextLayer && p.imageContent && p.png) {
      content.push({ type: "text", text: `--- Page ${p.page} (its text, then its image: the image also shows signatures, handwriting or stamps the text doesn't hold) ---\n${p.text.slice(0, 12000)}` });
      content.push({ type: "image_url", image_url: { url: pngDataUrl(p.png) } });
    } else if (p.hasTextLayer) content.push({ type: "text", text: `--- Page ${p.page} ---\n${p.text.slice(0, 12000)}` });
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
    schema: schemaFor(),
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content },
    ],
    // A filled CR-43 gives 40 facts or more, each with its quote.
    maxTokens: 6000,
    reasoningEffort: "none",
    ...(opts.apiKey ? { apiKey: opts.apiKey } : {}),
  });
  return {
    facts: groupChargesByPage(data.facts.map((f) => ({ ...f, value: f.legibility === "illegible" ? "" : tidyValue(f.field, f.value) }))),
    event,
  };
}

/** Facts about the person, which stay in group 1 whatever page they are on. */
const PERSON: ReadonlySet<FieldName> = new Set(["person_name", "date_of_birth", "sex", "race", "dl_number", "ssn", "address_at_arrest", "sid", "aliases"]);

/**
 * A paper that lists one charge per page (a CR-43 with a page per offense) sometimes comes back
 * with every charge in group 1, and the charges' levels and dates run together. When one group
 * holds different offenses, each on its own page, each later page's facts get a group of their
 * own; facts about the person stay in group 1. One charge spread over two pages is left alone.
 */
export function groupChargesByPage(facts: RawFact[]): RawFact[] {
  const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  let next = Math.max(0, ...facts.map((f) => f.group)) + 1;
  const regroup = new Map<string, number>();
  for (const g of new Set(facts.map((f) => f.group))) {
    const offenses = facts.filter((f) => f.group === g && f.field === "offense" && f.value);
    const pagesOf = new Map<string, Set<number>>();
    for (const f of offenses) pagesOf.set(norm(f.value), (pagesOf.get(norm(f.value)) ?? new Set()).add(f.page));
    const onePageEach = [...pagesOf.values()].every((ps) => ps.size === 1);
    const pages = [...new Set(offenses.map((f) => f.page))].sort((a, b) => a - b);
    // "Theft of Property" and "THEFT PROP" are one charge worded twice: offenses that share a word are left together.
    const words = [...pagesOf.keys()].map((k) => new Set(k.split(" ").filter((w) => w.length >= 4)));
    const distinct = words.every((a, i) => words.every((b, j) => i === j || ![...a].some((w) => b.has(w))));
    if (pagesOf.size < 2 || !onePageEach || pages.length !== pagesOf.size || !distinct) continue;
    for (const page of pages.slice(1)) regroup.set(`${g}:${page}`, next++);
  }
  if (!regroup.size) return facts;
  return facts.map((f) => {
    const g = PERSON.has(f.field) ? undefined : regroup.get(`${f.group}:${f.page}`);
    return g === undefined ? f : { ...f, group: g };
  });
}
