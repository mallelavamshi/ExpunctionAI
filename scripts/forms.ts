/**
 * Download the official blank forms and build the fillable set the app fills (Stage 1 of
 * docs/superpowers/specs/2026-12-17-official-forms-design.md).
 *
 *   pnpm forms                downloads into forms/blank/ (once, sha256-checked) and builds forms/ready/
 *   pnpm forms --if-missing   the same, but skips everything when forms/ready/index.json exists
 *                             (pnpm dev's predev runs this: with the blanks already downloaded it
 *                             needs no network)
 *
 * Both folders are git-ignored: TexasLawHelp.org asks that nobody sell or profit from its forms,
 * and each form's URL and sha256 live in forms/sources.json instead. forms/ready/ holds one
 * fillable PDF per form (<id>.pdf) plus index.json listing every field — name, type, page, rect
 * and the printed label nearest it — which server/forms/maps/ is written against.
 *
 * Blank forms that aren't fillable get their fields added here with pdf-lib, at the printed
 * underscore blanks (found with mupdf's text positions): the 411.072 order (no fields at all),
 * the 411.072 model letter (only the letter's pages, taken out of the instructions PDF), the
 * caption cause-number blanks of the other OCA petitions, and the firm's own acquittal petition
 * and order (no statewide acquittal form exists; the other forms cover other grounds).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = resolve(import.meta.dirname, "..");
const WEB = join(ROOT, "packages", "web");
const BLANK = join(ROOT, "forms", "blank");
const READY = join(ROOT, "forms", "ready");
const SOURCES = join(ROOT, "forms", "sources.json");

/** pdf-lib and mupdf are dependencies of packages/web; this script lives at the repo root. */
const req = createRequire(join(WEB, "package.json"));
const lib = (await import(pathToFileURL(req.resolve("pdf-lib")).href)) as typeof import("pdf-lib");
const { PDFArray, PDFDict, PDFDocument, PDFName, StandardFonts, rgb } = lib;
type PdfLib = typeof lib;
type PdfPage = ReturnType<PdfLib["PDFPage"]>;
const mupdf = (await import(pathToFileURL(req.resolve("mupdf")).href)) as typeof import("mupdf");
type MuDoc = InstanceType<typeof mupdf.PDFDocument>;
type MuPage = InstanceType<typeof mupdf.PDFPage>;

type SourceForm = { id: string; number: string | null; title: string; kind: string; use: string[]; publisher: string; url: string; file: string; bytes: number; sha256: string };
const sources: { forms: SourceForm[] } = JSON.parse(readFileSync(SOURCES, "utf8"));
/** The forms the app fills. Reference forms (the contact list, Dallas's county-caption petition) stay in blank/ only. */
const fillable = sources.forms.filter((f) => f.kind !== "reference");

/** The run itself; called at the end of the file so every declaration is initialized. */
async function main() {
  if (process.argv.includes("--if-missing") && existsSync(join(READY, "index.json"))) {
    console.log("forms/ready is already built.");
    return;
  }
  await downloadBlanks();
  await buildReady();
  await buildIndex();
}

// ---------- 1. blanks: download once, check the sha256 ----------

async function downloadBlanks() {
  let downloaded = 0;
  for (const f of sources.forms) {
    const file = join(BLANK, f.file);
    mkdirSync(dirname(file), { recursive: true });
    if (existsSync(file)) {
      if (sha256(file) !== f.sha256) throw new Error(`${f.title} (${f.file}) is in forms/blank but its sha256 doesn't match forms/sources.json. Delete it and run pnpm forms again.`);
      continue;
    }
    const res = await fetch(f.url, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" } });
    if (!res.ok) throw new Error(`Downloading ${f.title} failed: ${f.url} answered ${res.status}.`);
    const body = new Uint8Array(await res.arrayBuffer());
    const hash = createHash("sha256").update(body).digest("hex");
    if (hash !== f.sha256) throw new Error(`${f.title} (${f.file}) downloaded from ${f.url} has the wrong sha256 (${hash}); forms/sources.json needs the new hash before it can be used.`);
    writeFileSync(file, body);
    downloaded++;
    console.log(`  downloaded ${f.file}`);
  }
  console.log(downloaded ? `Downloaded ${downloaded} form(s); the rest were already in forms/blank.` : "All forms are already in forms/blank.");
}

/** Declared as a function so the top-level run above can use it. */
function sha256(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

// ---------- 2. the ready set: one fillable PDF per form ----------

const FIRM_PETITION_TITLE = "Petition for Expunction of Criminal Records (Acquittal) — Quintavalle Defense Law";
const FIRM_ORDER_TITLE = "Order Granting Expunction of Criminal Records (Acquittal) — Quintavalle Defense Law";

async function buildReady() {
  rmSync(READY, { recursive: true, force: true });
  mkdirSync(READY, { recursive: true });

  for (const f of fillable) {
    const blank = new Uint8Array(readFileSync(join(BLANK, f.file)));
    writeFileSync(join(READY, `${f.id}.pdf`), await buildForm(f, blank));
  }
  // The firm's own forms: no statewide acquittal form exists (the spec's Stage 1 table).
  writeFileSync(join(READY, "firm-acquittal-petition.pdf"), await firmAcquittalPetition());
  writeFileSync(join(READY, "firm-acquittal-order.pdf"), await firmAcquittalOrder());
  console.log(`Built ${fillable.length + 2} fillable forms in forms/ready.`);
}

async function buildForm(f: SourceForm, blank: Uint8Array): Promise<Uint8Array> {
  switch (f.id) {
    case "04-20-2022-order-of-nondisclosure-sec-411-072":
      return patchFields(blank, ORDER_411_072);
    case "instructions-letter-for-order-of-nondisclosure-under-section-411072":
      return extractPages(blank, [3, 4, 5], LETTER_411_072);
    default:
      // The OCA petitions have fields, but their caption cause-number blank doesn't: add one.
      // (The orders for the other sections already have fields over every blank.)
      return f.publisher.includes("Office of Court Administration") ? ocaPetition(blank) : copy(blank);
  }
}

type FieldSpec = { page: number; rect: [number, number, number, number] };

/** The OCA 411.072 order has no fields at all: add them at the printed blanks. */
const ORDER_411_072: Record<string, FieldSpec> = {
  "Cause Number": { page: 1, rect: [228, 70, 440, 90] },
  Court: { page: 1, rect: [313, 131, 540, 155] },
  "Petitioner Name": { page: 1, rect: [77, 162, 293, 196] },
  County: { page: 1, rect: [313, 179, 455, 201] },
  "Date Reviewed": { page: 1, rect: [124, 342, 260, 362] },
  "Date Deferred": { page: 1, rect: [189, 437, 325, 458] },
  Offense: { page: 1, rect: [70, 485, 425, 505] },
  "Criminal Cause No": { page: 1, rect: [91, 509, 266, 529] },
  "Date Discharged": { page: 1, rect: [250, 533, 399, 553] },
  "Date Signed": { page: 3, rect: [124, 300, 299, 321] },
  "Judge Presiding": { page: 3, rect: [75, 378, 306, 396] },
  "Court County": { page: 3, rect: [75, 426, 306, 444] },
};

/** Only the letter's own pages (4-6 of the instructions PDF), with fields at its numbered blanks (1)-(21). */
const LETTER_411_072: Record<string, FieldSpec> = {
  "Letter Date": { page: 1, rect: [77, 134, 225, 155] },
  "Judge Name": { page: 1, rect: [158, 183, 330, 203] },
  "Court Name": { page: 1, rect: [77, 198, 300, 218] },
  "Court Address": { page: 1, rect: [77, 230, 300, 250] },
  "Court City State Zip": { page: 1, rect: [77, 246, 300, 266] },
  "Criminal Cause No": { page: 1, rect: [210, 278, 330, 298] },
  "Name On Order": { page: 1, rect: [107, 294, 356, 315] },
  "Current Name": { page: 1, rect: [117, 373, 315, 394] },
  Plea: { page: 1, rect: [253, 437, 388, 458] },
  Offense: { page: 1, rect: [77, 452, 328, 473] },
  "Deferred Start Date": { page: 1, rect: [77, 484, 238, 506] },
  "Deferred End Date": { page: 1, rect: [345, 484, 505, 506] },
  "Attached Order": { page: 1, rect: [77, 500, 200, 521] },
  "Discharge Date": { page: 1, rect: [77, 516, 225, 537] },
  "Attached Discharge": { page: 1, rect: [77, 532, 200, 553] },
  Signature: { page: 3, rect: [321, 217, 516, 236] },
  "Printed Name": { page: 3, rect: [321, 249, 516, 268] },
  Address: { page: 3, rect: [321, 281, 516, 300] },
  "City State Zip": { page: 3, rect: [321, 313, 516, 332] },
  "Telephone Number": { page: 3, rect: [321, 345, 516, 364] },
};

/** The other OCA petitions: fields everywhere except the caption cause number, which this adds. */
async function ocaPetition(blank: Uint8Array): Promise<Uint8Array> {
  // The caption blank: an underscore run on page 1, above the body, with no field over it.
  const doc = mupdf.Document.openDocument(blank, "application/pdf") as MuDoc;
  const page = doc.loadPage(0) as MuPage;
  const widgets = [...page.getWidgets()].map((w) => w.getRect() as [number, number, number, number]);
  const run = blankRuns(page).find((r) => {
    const covered = widgets.some((wr) => wr[0] < r.x1 + 2 && wr[2] > r.x0 - 2 && wr[1] < r.y1 + 2 && wr[3] > r.y0 - 2);
    return !covered && r.y1 < 120 && r.x1 - r.x0 > 60;
  });
  if (!run) return copy(blank);
  return patchFields(blank, { "Cause Number Caption": { page: 1, rect: [run.x0 - 2, run.y0 - 2, run.x1 + 10, run.y1 + 2] } });
}

// ---------- pdf-lib plumbing ----------

async function patchFields(blank: Uint8Array, specs: Record<string, FieldSpec>): Promise<Uint8Array> {
  const doc = await load(blank);
  await addFields(doc, specs);
  return doc.save();
}

async function extractPages(blank: Uint8Array, pages: number[], specs: Record<string, FieldSpec>): Promise<Uint8Array> {
  const src = await load(blank);
  const doc = await PDFDocument.create();
  const copied = await doc.copyPages(src, pages);
  for (const p of copied) doc.addPage(p);
  await addFields(doc, specs);
  return doc.save();
}

/**
 * Adds text fields over printed blanks. The rects are in mupdf's page space (origin top left, as
 * the blanks were measured); pdf-lib's origin is bottom left. No background or border, so the
 * printed underline stays visible; 10 pt text, like the rest of the form.
 */
async function addFields(doc: InstanceType<PdfLib["PDFDocument"]>, specs: Record<string, FieldSpec>): Promise<void> {
  const form = doc.getForm();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  for (const [name, spec] of Object.entries(specs)) {
    const page = pages[spec.page - 1]!;
    const [x0, y0, x1, y1] = spec.rect;
    const field = form.createTextField(name);
    field.addToPage(page, { x: x0, y: page.getHeight() - y1, width: x1 - x0, height: y1 - y0, borderWidth: 0, backgroundColor: undefined, font });
    field.setFontSize(10);
  }
}

async function copy(blank: Uint8Array): Promise<Uint8Array> {
  const doc = await load(blank);
  return doc.save();
}

async function load(blank: Uint8Array): Promise<InstanceType<PdfLib["PDFDocument"]>> {
  const doc = await PDFDocument.load(blank, { ignoreEncryption: true });
  const form = doc.getForm();
  if (form.hasXFA()) form.deleteXFA(); // XFA can't be filled or shown by pdf-lib or the app's viewer
  return doc;
}

// ---------- 3. index.json: every field, with the printed label nearest it ----------

type IndexedField = { name: string; type: "text" | "checkbox" | "radio" | "combobox" | "signature"; page: number; rect: [number, number, number, number]; label: string; options?: string[] };

async function buildIndex() {
  const ids = [...fillable.map((f) => f.id), "firm-acquittal-petition", "firm-acquittal-order"];
  const forms: Record<string, { id: string; title: string; file: string; pages: number; fields: IndexedField[] }> = {};
  for (const id of ids) {
    const bytes = new Uint8Array(readFileSync(join(READY, `${id}.pdf`)));
    const title = sources.forms.find((f) => f.id === id)?.title ?? (id === "firm-acquittal-petition" ? FIRM_PETITION_TITLE : FIRM_ORDER_TITLE);
    forms[id] = { id, title, file: `${id}.pdf`, pages: (mupdf.Document.openDocument(bytes, "application/pdf") as MuDoc).countPages(), fields: await indexFields(bytes) };
  }
  writeFileSync(join(READY, "index.json"), `${JSON.stringify({ built: new Date().toISOString().slice(0, 10), forms }, null, 1)}\n`);
  console.log(`forms/ready/index.json lists every field:\n  ${Object.values(forms).map((f) => `${f.id}: ${f.fields.length} fields, ${f.pages} pages`).join("\n  ")}`);
}

async function indexFields(bytes: Uint8Array): Promise<IndexedField[]> {
  const fields: IndexedField[] = [];
  // mupdf: the widgets with their pages, rects and the printed text around them.
  const doc = mupdf.Document.openDocument(bytes, "application/pdf") as MuDoc;
  for (let i = 0; i < doc.countPages(); i++) {
    const page = doc.loadPage(i) as MuPage;
    const lines = pageLines(page);
    for (const w of page.getWidgets()) {
      const rect = (w.getRect() as number[]).map((n) => Math.round(n)) as [number, number, number, number];
      const raw = w.getFieldType() as string;
      const type = raw === "text" ? "text" : raw === "checkbox" ? "checkbox" : raw === "radiobutton" ? "radio" : raw === "combobox" ? "combobox" : "signature";
      fields.push({ name: w.getName() as string, type, page: i + 1, rect, label: labelFor(rect, lines) });
    }
  }
  await indexRadioOptions(bytes, fields);
  return fields.sort((a, b) => a.page - b.page || b.rect[1] - a.rect[1] || a.rect[0] - b.rect[0]);
}

/** The printed text nearest a field: the text ending just left of it on the same line, else the line just above. */
function labelFor(rect: [number, number, number, number], lines: { x: number; y: number; w: number; h: number; text: string }[]): string {
  const midY = (rect[1] + rect[3]) / 2;
  const left = lines
    .filter((l) => midY >= l.y - 2 && midY <= l.y + l.h + 2 && l.x + l.w <= rect[0] + 8 && l.text.trim())
    .sort((a, b) => b.x + b.w - (a.x + a.w))[0];
  if (left) return clean(left.text);
  const above = lines
    .filter((l) => l.y + l.h <= rect[1] + 3 && l.x < rect[2] && l.x + l.w + 30 > rect[0] && l.h > 5 && l.text.trim())
    .sort((a, b) => b.y - a.y)[0];
  return above ? clean(above.text) : "";
}

const clean = (text: string) =>
  text
    .replace(/_{2,}/g, "")
    .replace(/\s+/g, " ")
    .replace(/[\s:]+$/, "")
    .trim()
    .slice(0, 90);

/** Each radio option's on-value, in printed order (top to bottom), so the fill can pick one by meaning. */
async function indexRadioOptions(bytes: Uint8Array, fields: IndexedField[]): Promise<void> {
  const doc = await load(bytes);
  const form = doc.getForm();
  for (const name of new Set(fields.filter((f) => f.type === "radio").map((f) => f.name))) {
    const field = form.getFields().find((x) => x.getName() === name);
    const dict = (field as unknown as { acroField: { dict: PDFDict } } | undefined)?.acroField.dict;
    if (!dict) continue;
    const kidsRaw = dict.lookup(PDFName.of("Kids"));
    if (!(kidsRaw instanceof PDFArray)) continue;
    const kids: { rect: [number, number, number, number]; on: string }[] = [];
    for (let i = 0; i < kidsRaw.size(); i++) {
      const kid = kidsRaw.lookup(i);
      if (!(kid instanceof PDFDict)) continue;
      const rectRaw = kid.lookup(PDFName.of("Rect"));
      const rect = (rectRaw?.asArray?.() ?? []).map((r) => Number(r?.toString?.())) as [number, number, number, number];
      const ap = kid.lookup(PDFName.of("AP"));
      const states = ap instanceof PDFDict ? ap.lookup(PDFName.of("N")) : undefined;
      const on = states instanceof PDFDict ? states.keys().map(String).find((k) => k !== "/Off") : undefined;
      if (on && Number.isFinite(rect[0])) kids.push({ rect, on: on.slice(1) });
    }
    kids.sort((a, b) => b.rect[1] - a.rect[1] || a.rect[0] - b.rect[0]);
    const options = kids.map((k) => k.on);
    if (options.length) for (const f of fields.filter((x) => x.name === name && x.type === "radio")) f.options = options;
  }
}

// ---------- mupdf helpers ----------

/** The page's printed text lines, with positions. */
function pageLines(page: MuPage) {
  const st = JSON.parse(page.toStructuredText("preserve-whitespace").asJSON()) as { blocks: { lines?: { bbox: { x: number; y: number; w: number; h: number }; text: string }[] }[] };
  return st.blocks.flatMap((b) => (b.lines ?? []).map((l) => ({ x: l.bbox.x, y: l.bbox.y, w: l.bbox.w, h: l.bbox.h, text: l.text })));
}

/** Merged underscore runs on a page: each printed blank, once. */
function blankRuns(page: MuPage) {
  const st = page.toStructuredText("preserve-whitespace");
  const quads = st.search("__") as unknown as number[][][];
  const rects = quads.map((q) => {
    const f = q.flat(3).map(Number);
    return { x0: Math.min(f[0]!, f[4]!), y0: Math.min(f[1]!, f[3]!), x1: Math.max(f[2]!, f[6]!), y1: Math.max(f[5]!, f[7]!) };
  });
  rects.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const merged: { x0: number; y0: number; x1: number; y1: number }[] = [];
  for (const r of rects) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(last.y0 - r.y0) < 3 && r.x0 <= last.x1 + 6) {
      last.x1 = Math.max(last.x1, r.x1);
      last.y1 = Math.max(last.y1, r.y1);
    } else merged.push({ ...r });
  }
  return merged;
}

// ---------- 4. the firm's own acquittal forms ----------

/* Written in the firm's own words (TexasLawHelp's text is not copied), with the same sections as
   CRT-ACR-101 and CRT-ACR-202. No statewide acquittal form exists, so the footer says whose form
   this is; every page also carries the fictional-test mark. */

const FOOTER = "Quintavalle Defense Law's own form. Texas publishes no statewide form for expunction after an acquittal. FICTIONAL TEST DOCUMENT.";
/** The lowest a line of text may sit, above the footer. */
const BOTTOM = 66;
const NOTICE = "NOTICE: THIS DOCUMENT CONTAINS SENSITIVE DATA";

/** One paragraph piece: a run of words, or a fillable blank of a given width. */
type Piece = { text: string } | { name: string; w: number };
const words = (text: string): Piece => ({ text });
const blank = (name: string, w: number): Piece => ({ name, w });

/** A tiny layout engine: pages of flowing paragraphs with fillable blanks, like a printed form. */
class FormWriter {
  doc!: InstanceType<PdfLib["PDFDocument"]>;
  font!: InstanceType<PdfLib["PDFFont"]>;
  bold!: InstanceType<PdfLib["PDFFont"]>;
  page!: PdfPage;
  y = 0;
  pageNo = 0;
  margin = 72;
  width = 468;

  static async create(title: string, subtitle: string): Promise<FormWriter> {
    const w = new FormWriter();
    w.doc = await PDFDocument.create();
    w.font = await w.doc.embedFont(StandardFonts.TimesRoman);
    w.bold = await w.doc.embedFont(StandardFonts.TimesRomanBold);
    w.newPage();
    // The caption every Texas expunction paper opens with.
    w.line([words("CAUSE NO."), blank("Cause Number", 150), words("(the clerk assigns it)")], { gap: 20 });
    w.line([words("EX PARTE:"), blank("Ex Parte Initials", 120), words("(Petitioner's initials)")], { gap: 20 });
    w.line([words("IN THE"), blank("Court Number", 90), words("COURT OF"), blank("County", 150), words("COUNTY, TEXAS")], { gap: 30 });
    w.centered(title, 14, 18);
    if (subtitle) w.centered(subtitle, 11, 24);
    return w;
  }

  newPage() {
    this.page = this.doc.addPage([612, 792]);
    this.pageNo++;
    this.y = 736;
    if (this.pageNo === 1) this.centered(NOTICE, 9, 30);
    const size = this.font.widthOfTextAtSize(FOOTER, 7);
    this.page.drawText(`${FOOTER}   Page ${this.pageNo}`, { x: (612 - size - 40) / 2, y: 30, size: 7, font: this.font, color: rgb(0.45, 0.45, 0.45) });
  }

  centered(text: string, size: number, gap: number) {
    if (this.y < 60) this.newPage();
    const font = size >= 12 ? this.bold : this.font;
    this.page.drawText(text, { x: (612 - font.widthOfTextAtSize(text, size)) / 2, y: this.y, size, font });
    this.y -= gap;
  }

  /** A heading like the official forms' numbered sections. */
  heading(text: string) {
    this.y -= 8;
    if (this.y < 60) this.newPage();
    this.page.drawText(text, { x: this.margin, y: this.y, size: 11.5, font: this.bold });
    this.y -= 16;
  }

  field(name: string, x: number, y: number, w: number) {
    const field = this.doc.getForm().createTextField(name);
    field.addToPage(this.page, { x, y: y - 3, width: w, height: 14, borderWidth: 0, backgroundColor: undefined, font: this.font });
    field.setFontSize(0); // auto: a long address shrinks to fit its blank instead of being cut off
    this.page.drawLine({ start: { x, y: y - 3 }, end: { x: x + w, y: y - 3 }, thickness: 0.6, color: rgb(0.35, 0.35, 0.35) });
  }

  /** A paragraph of words and blanks that wraps within the margins. */
  line(parts: Piece[], { size = 10.5, gap = 14, indent = 0 } = {}) {
    const space = this.font.widthOfTextAtSize(" ", size);
    let x = this.margin + indent;
    // A line starts on a new page when it would run into the footer.
    if (this.y < BOTTOM) this.newPage();
    const newline = () => {
      this.y -= 14;
      if (this.y < BOTTOM) this.newPage();
      x = this.margin + indent;
    };
    for (const part of parts) {
      if ("name" in part) {
        if (x + part.w > this.margin + this.width) newline();
        this.field(part.name, x, this.y, part.w);
        x += part.w + 8;
        continue;
      }
      for (const word of part.text.split(/\s+/).filter(Boolean)) {
        const w = this.font.widthOfTextAtSize(word, size);
        if (x + w > this.margin + this.width) newline();
        this.page.drawText(word, { x, y: this.y, size, font: this.font });
        x += w + space;
      }
    }
    this.y -= gap;
  }

  checkbox(name: string, label: string) {
    if (this.y < 60) this.newPage();
    this.doc.getForm().createCheckBox(name).addToPage(this.page, { x: this.margin, y: this.y - 2, width: 12, height: 12, borderWidth: 0.8 });
    this.page.drawText(label, { x: this.margin + 18, y: this.y, size: 10.5, font: this.font });
    this.y -= 16;
  }

  save(): Promise<Uint8Array> {
    return this.doc.save();
  }
}

async function firmAcquittalPetition(): Promise<Uint8Array> {
  const w = await FormWriter.create("PETITION FOR EXPUNCTION OF CRIMINAL RECORDS", "(Acquittal)");
  w.line([words("Petitioner asks the Court to order the expunction of all criminal records and files arising out of the arrest described in this petition, under Chapter 55A of the Texas Code of Criminal Procedure.")]);

  w.heading("1. Information About Petitioner");
  w.line([words("My full legal name is"), blank("Full Legal Name", 200), words(".")]);
  w.line([words("My initials are"), blank("Initials", 80), words(".")]);
  w.line([words("I have also been known by"), blank("Aliases", 260), words("(leave blank if none).")]);
  w.line([words("My gender is"), blank("Sex", 90), words("; my race is"), blank("Race", 140), words(".")]);
  w.line([words("My date of birth is"), blank("DOB Month", 34), words("/"), blank("DOB Day", 34), words("/"), blank("DOB Year", 54), words("(month / day / year).")]);
  w.line([words("My driver's license number is"), blank("DL Number", 150), words(", issued by"), blank("DL State", 50), words(".")]);
  w.line([words("My state identification (SID) number is"), blank("SID Number", 140), words(", issued by"), blank("SID State", 50), words(".")]);
  w.line([words("My social security number is"), blank("SSN", 140), words(".")]);

  w.heading("2. Information About Petitioner's Arrest");
  w.line([words("I was arrested on"), blank("Arrest Month", 34), words("/"), blank("Arrest Day", 34), words("/"), blank("Arrest Year", 54), words("by"), blank("Arresting Agency", 190), words(".")]);
  w.line([words("I was arrested in"), blank("City of Arrest", 140), words(","), blank("County of Arrest", 150), words("County, Texas.")]);
  w.line([words("My address at the time of the arrest was"), blank("Street", 160), words(","), blank("City", 120), words(","), blank("State", 44), words(","), blank("Zip", 60), words(".")]);
  w.line([words("The DPS tracking incident number for this arrest is"), blank("TRN", 140), words(".")]);

  w.heading("3. Information About the Charge");
  w.line([words("The offense charged was"), blank("Offense", 220), words(", in cause number"), blank("Cause No of Charge", 120), words(", in the"), blank("Court of Charge", 170), words(".")]);
  w.line([words("The offense was alleged to have been committed on"), blank("Offense Month", 34), words("/"), blank("Offense Day", 34), words("/"), blank("Offense Year", 54), words(".")]);
  w.line([words("I was tried for that offense and acquitted by the trier of fact on"), blank("Acquittal Month", 34), words("/"), blank("Acquittal Day", 34), words("/"), blank("Acquittal Year", 54), words(".")]);
  w.checkbox("Ground Acquitted", "I was tried for the offense charged and acquitted (Tex. Code Crim. Proc. art. 55A.002).");
  w.y -= 4;

  w.heading("4. Other Arrests");
  w.line([words("Other arrests I ask the Court to expunge are listed in the attached exhibit:"), blank("Other Arrests Count", 40), words("arrests (0 if none).")]);

  w.heading("5. Petitioner Is Entitled to an Order of Expunction");
  w.line([words("I am entitled to have all records and files arising out of this arrest expunged because: I was released after the arrest; the charge did not end in a final conviction; nothing from this arrest is pending; I was not placed on community supervision for it (except a Class C misdemeanor disposition); I was not released on conditional discharge under the Controlled Substances Act; and I did not knowingly jump bail after being released on bail.")]);

  w.heading("6. Agencies Believed to Hold Records");
  w.line([words("I have reason to believe the offices below hold records of this arrest and should be served with notice of this petition. The Texas Department of Public Safety, Crime Records Service — for itself, the Federal Bureau of Investigation and the state and federal databases it feeds — is served through the Court's order.")]);
  for (const [label, key] of [
    ["Arresting agency", "Arresting Agency"],
    ["Jail", "Jail"],
    ["Prosecutor's office", "Prosecutor"],
    ["Court", "Court"],
    ["Court clerk", "Clerk"],
    ["County IT department", "County IT"],
    ["County treasurer", "Treasurer"],
  ] as const) {
    w.line([words(`${label}:`), blank(`${key} Name`, 340)], { gap: 15 });
    w.line([words("Address:"), blank(`${key} Mail`, 240), words("E-mail:"), blank(`${key} Email`, 125)], { indent: 18, gap: 18 });
  }

  w.heading("7. Private Entities");
  w.line([words("I also ask that the Department of Public Safety give notice of the expunction order to the private entities that purchase criminal history record information from it (Tex. Gov't Code § 411.0851; Tex. Code Crim. Proc. art. 55A.254).")]);

  w.heading("8. Request for Relief");
  w.line([words("I ask the Court to set this petition for hearing, to give each office listed above the notice the law requires, and after the hearing to order each of them to return the records to the Court for delivery to me, or to destroy the parts that identify me and tell the Court it has done so; to delete all index references; to ask any federal agency or central depository to do the same; and to order the clerk to send a certified copy of the order to each office named here.")]);
  w.y -= 4;
  w.line([words("Respectfully submitted,")], { gap: 20 });
  const sign = { indent: 120, gap: 17 };
  w.line([words("Petitioner's signature:"), blank("Petitioner Signature", 190)], sign);
  w.line([words("Date:"), blank("Signature Date", 110)], sign);
  w.line([words("Printed name:"), blank("Printed Name", 210)], sign);
  w.line([words("Mailing address:"), blank("Mailing Address", 230)], sign);
  w.line([words("Phone:"), blank("Phone", 140)], { ...sign, gap: 22 });
  // The petitioner files through counsel: the attorney's block, as Tex. R. Civ. P. 57 asks.
  w.line([words("Attorney for Petitioner:"), blank("Attorney Name", 170)], sign);
  w.line([words("State Bar No.:"), blank("Attorney Bar Number", 100)], sign);
  w.line([words("Firm:"), blank("Attorney Firm", 230)], sign);
  w.line([words("Firm's address:"), blank("Attorney Address", 260)], sign);
  w.line([words("Phone:"), blank("Attorney Phone", 110), words("E-mail:"), blank("Attorney Email", 150)], sign);

  w.heading("9. Declaration Under Penalty of Perjury");
  w.line([words("I declare under penalty of perjury that everything in this petition and its exhibits is true and correct, and I understand I could be prosecuted for lying on it (Tex. Civ. Prac. & Rem. Code § 132.001).")]);
  w.line([words("My name is"), blank("Declaration Name", 200), words(".")]);
  w.line([words("My date of birth is"), blank("Declaration DOB Month", 34), words("/"), blank("Declaration DOB Day", 34), words("/"), blank("Declaration DOB Year", 54), words(".")]);
  w.line([words("Declared in"), blank("Declaration County", 150), words("County, Texas, on"), blank("Declaration Date Month", 34), words("/"), blank("Declaration Date Day", 34), words("/"), blank("Declaration Date Year", 54), words(".")]);
  w.line([blank("Declaration Signature", 220), words("(Petitioner's signature)")], { indent: 130 });
  return w.save();
}

async function firmAcquittalOrder(): Promise<Uint8Array> {
  const w = await FormWriter.create("ORDER GRANTING EXPUNCTION OF CRIMINAL RECORDS", "(Acquittal)");
  w.line([words("On"), blank("Date Considered", 140), words("the Court considered Petitioner's verified petition for expunction of all records and files arising out of the arrest described in it.")]);
  w.line([words("The Court FINDS that Petitioner was arrested on"), blank("Arrest Date", 140), words("by"), blank("Arresting Agency", 190), words("for"), blank("Offense", 200), words("; that Petitioner was tried for that offense and acquitted in"), blank("Court", 180), words(", cause number"), blank("Criminal Cause No", 130), words(", on"), blank("Acquittal Date", 140), words("; and that Petitioner is entitled to expunction under Texas Code of Criminal Procedure article 55A.002.")]);
  w.line([words("IT IS THEREFORE ORDERED that all records and files relating to this arrest, held by every office named in the petition or in this order, are expunged, and that each office:")]);
  w.line([words("1. return the records and files to the Court for delivery to Petitioner, or if that is not practical, destroy every part that identifies Petitioner and report its action to the Court;")], { indent: 18 });
  w.line([words("2. delete from its public records all index references to the records and files subject to this order;")], { indent: 18 });
  w.line([words("3. ask any federal agency or central depository that received information about this matter to delete or obliterate every reference to Petitioner, or to return the records and files to this Court for destruction; and")], { indent: 18 });
  w.line([words("4. receive a certified copy of this order from the clerk of this Court, sent by certified mail, return receipt requested.")], { indent: 18 });
  w.line([words("IT IS FURTHER ORDERED that the Texas Department of Public Safety give notice of this order to every private entity named in it and to every private entity that purchases criminal history record information from the Department (Tex. Gov't Code § 411.0851; Tex. Code Crim. Proc. art. 55A.254).")]);
  w.y -= 12;
  w.line([words("Signed on"), blank("Date Signed", 140), words(".")]);
  w.y -= 8;
  w.line([blank("Judge Presiding", 220), words("Judge Presiding")], { indent: 240 });
  w.line([blank("Court County", 220), words("Court / County")], { indent: 240 });
  return w.save();
}

await main();
