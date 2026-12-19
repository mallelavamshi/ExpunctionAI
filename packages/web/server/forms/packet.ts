/**
 * The filing packet for one petition, as one PDF: the petition, an extra-arrest exhibit per
 * additional arrest, the notice of hearing (expunctions), the proposed order, then the exhibits:
 * the pages of each disposition document (dismissal order, judgment, discharge) copied from the
 * case file. Each form is filled with pdf-lib from its map (maps/), its fields kept editable with
 * their appearances drawn, and named per form in the packet ("<form id>.<field>") so the same
 * generic names on two forms ("Text1") stay two fields.
 */
import { ParseSpeeds, PDFCheckBox, PDFDict, PDFDocument, PDFDropdown, PDFName, PDFObjectCopier, PDFRadioGroup, PDFRef, PDFString, PDFTextField, StandardFonts, rgb, type PDFFont, type PDFForm, type PDFPage } from "pdf-lib";
import { sniffKind } from "../upload-rules.ts";
import type { FilingData } from "./data.ts";
import { resolveFields, type FormInstance, type ResolvedField } from "./fields.ts";
import { hasExhibits, packetDocuments, packetForms } from "./forms.ts";
import { drawLetter } from "./letter-pdf.ts";
import { clerkCoverLetter } from "./letters.ts";

export { formsFor, packetFields, packetForms } from "./forms.ts";

/**
 * Fills one form's PDF: every mapped field set, appearances drawn, the fields left editable.
 * `instance` defaults to the form itself (one copy); the lawyer's changes are keyed "<form>/<field>".
 */
export async function fillForm(blank: Uint8Array, formId: string, data: FilingData, lawyer: Record<string, string>, causeNumber?: string, instance: FormInstance = { form: formId, formId, copy: 1 }): Promise<Uint8Array> {
  return (await filledDoc(blank, instance, data, lawyer, causeNumber)).save(SAVE);
}

/** Parse and write without pausing every hundred objects (pdf-lib's default, meant for browsers' main thread). */
const LOAD = { parseSpeed: ParseSpeeds.Fastest } as const;
const SAVE = { objectsPerTick: Number.POSITIVE_INFINITY } as const;

/** The form loaded and filled, not yet saved: the packet copies its pages straight from here (a save and re-parse per form costs seconds). */
async function filledDoc(blank: Uint8Array, instance: FormInstance, data: FilingData, lawyer: Record<string, string>, causeNumber?: string): Promise<PDFDocument> {
  const doc = await PDFDocument.load(blank, LOAD);
  const form = doc.getForm();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  applyFields(form, resolveFields(instance, data, lawyer, causeNumber), font);
  drawAppearances(form, font);
  return doc;
}

function applyFields(form: PDFForm, fields: ResolvedField[], font: PDFFont): void {
  for (const f of fields) {
    const field = form.getFieldMaybe(f.name);
    if (!field) continue;
    try {
      if (field instanceof PDFTextField) {
        const text = printable(f.value, font, field.getMaxLength());
        field.setText(text);
        fitText(field, text, font);
      }
      else if (field instanceof PDFCheckBox) f.value === "Yes" ? field.check() : field.uncheck();
      else if (field instanceof PDFDropdown) f.value ? field.select(printable(f.value, font)) : field.clear();
      else if (field instanceof PDFRadioGroup) {
        const option = radioOptions(field)[Number(f.value) - 1];
        if (option) field.select(option);
        else field.clear();
      }
    } catch {
      // A field pdf-lib can't set (a damaged widget) stays as the blank form has it.
    }
  }
}

/** A value wider than its blank gets a smaller type size (down to 6 pt) instead of being cut off. */
function fitText(field: PDFTextField, text: string, font: PDFFont): void {
  if (!text || field.isMultiline()) return;
  const width = field.acroField.getWidgets()[0]?.getRectangle().width ?? 0;
  const at10 = font.widthOfTextAtSize(text, 10);
  if (width <= 0 || at10 <= width - 4) return;
  field.setFontSize(Math.max(6, Math.floor(((width - 4) / at10) * 100) / 10));
}

/** A radio group's on-values in printed order, top to bottom (the order the maps count in). */
function radioOptions(group: PDFRadioGroup): string[] {
  const widgets = group.acroField.getWidgets();
  const options = group.getOptions();
  return widgets
    .map((w, i) => ({ y: w.getRectangle().y, x: w.getRectangle().x, option: w.getOnValue()?.decodeText() ?? options[i] ?? "" }))
    .sort((a, b) => b.y - a.y || a.x - b.x)
    .map((w) => w.option)
    .filter(Boolean);
}

/** Text the standard font can draw: typographic quotes and dashes become plain ones; anything else it can't encode is dropped. */
function printable(value: string, font: PDFFont, maxLength?: number): string {
  const plain = value
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ");
  let out = "";
  for (const ch of plain) {
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      // not in WinAnsi: skip it rather than fail the whole packet
    }
  }
  return maxLength !== undefined ? out.slice(0, maxLength) : out;
}

/** Draws every field's appearance so any viewer shows the values; a field pdf-lib can't draw is left to the viewer. */
function drawAppearances(form: PDFForm, font: PDFFont): void {
  try {
    form.updateFieldAppearances(font);
    return;
  } catch {
    // fall through: draw what can be drawn, one field at a time
  }
  for (const field of form.getFields()) {
    try {
      if (field instanceof PDFTextField || field instanceof PDFDropdown) field.updateAppearances(font);
      else if (field instanceof PDFCheckBox || field instanceof PDFRadioGroup) field.updateAppearances();
    } catch {
      // leave it
    }
  }
  form.acroForm.dict.set(PDFName.of("NeedAppearances"), form.acroForm.dict.context.obj(true));
}

/** Reads R2 objects: forms/<id>.pdf for the ready forms, <fileDir>/<file> for the case file. */
export type Reader = (key: string) => Promise<Uint8Array | null>;

export type PacketInput = {
  data: FilingData;
  caseId: string;
  /** Where the case's files are in R2 (server/uploads.ts caseFileDir); the seeded pdf/<caseId> when not given. */
  fileDir?: string;
  fields: Record<string, string>;
  causeNumber?: string;
  read: Reader;
  /** One document only: a form's key in the packet (e.g. "crt-acr-202#2"), "cover-letter", or "exhibits" for the disposition pages. */
  only?: string;
  /** The cover letter's date; today when not given. */
  today?: string;
};

/** The whole packet as one PDF. Throws when a ready form is missing (the forms aren't uploaded). */
export async function buildPacket({ data, caseId, fileDir = `pdf/${caseId}`, fields, causeNumber, read, only, today }: PacketInput): Promise<Uint8Array> {
  if (only !== undefined && !packetDocuments(data).includes(only)) throw new NotInPacket(only);
  const packet = await PDFDocument.create();
  packet.setTitle(`${only && only !== "exhibits" ? only.replace("#", " copy ") : "Filing packet"}: ${data.petitioner.name?.value ?? caseId}`);
  packet.setProducer(data.firm.name);

  // The cover letter to the clerk leads the packet.
  if (only === undefined || only === "cover-letter") {
    const day = today ?? new Date().toISOString().slice(0, 10);
    await drawLetter(packet, clerkCoverLetter(data, { today: day, exhibits: hasExhibits(data), ...(causeNumber ? { causeNumber } : {}) }));
    if (only === "cover-letter") return packet.save(SAVE);
  }
  const exhibitFont = await packet.embedFont(StandardFonts.HelveticaBold);

  for (const inst of packetForms(data)) {
    if (only !== undefined && inst.form !== only) continue;
    const blank = await read(`forms/${inst.formId}.pdf`);
    if (!blank) throw new Error(`The form ${inst.formId} isn't uploaded. Run pnpm forms, then pnpm seed.`);
    const filled = await filledDoc(blank, inst, data, fields, causeNumber);
    await appendForm(packet, filled, inst.form.replace("#", "-"));
  }

  if (only !== undefined && only !== "exhibits") return packet.save(SAVE);
  // The exhibits: the disposition documents' own pages, in the order of the charges.
  const seen = new Set<string>();
  let letter = 0;
  for (const arrest of data.arrests) {
    for (const ex of arrest.charges.flatMap((c) => c.exhibits)) {
      if (seen.has(`${ex.file}:${ex.pages.join(",")}`)) continue;
      seen.add(`${ex.file}:${ex.pages.join(",")}`);
      const bytes = await read(`${fileDir}/${ex.file}`);
      if (!bytes) continue;
      const kind = sniffKind(bytes);
      let pages: PDFPage[];
      if (kind === "jpeg" || kind === "png") pages = [await addPhotoPage(packet, bytes, kind)];
      else {
        const src = await PDFDocument.load(bytes, { ...LOAD, ignoreEncryption: true });
        const indices = ex.pages.map((p) => p - 1).filter((i) => i >= 0 && i < src.getPageCount());
        pages = (await packet.copyPages(src, indices)).map((page) => packet.addPage(page));
      }
      const label = `EXHIBIT ${String.fromCharCode(65 + letter++)}`;
      pages.forEach((page, i) => {
        const { width, height } = page.getSize();
        const text = i === 0 ? `${label} (${ex.file}, page ${ex.pages[i]})` : `${label}, continued`;
        page.drawText(text, { x: width - exhibitFont.widthOfTextAtSize(text, 9) - 24, y: height - 20, size: 9, font: exhibitFont, color: rgb(0.1, 0.1, 0.1) });
      });
    }
  }
  return packet.save(SAVE);
}

/** Asked for a document the packet doesn't hold. */
export class NotInPacket extends Error {
  constructor(doc: string) {
    super(`The packet has no document ${doc.slice(0, 60)}.`);
  }
}

/** A photographed or scanned page (JPG, PNG) added as a letter-size page, the image fitted inside half-inch margins. */
async function addPhotoPage(packet: PDFDocument, bytes: Uint8Array, kind: "jpeg" | "png"): Promise<PDFPage> {
  const image = kind === "jpeg" ? await packet.embedJpg(bytes) : await packet.embedPng(bytes);
  const [width, height, margin] = [612, 792, 36];
  const scale = Math.min((width - 2 * margin) / image.width, (height - 2 * margin) / image.height);
  const page = packet.addPage([width, height]);
  page.drawImage(image, { x: (width - image.width * scale) / 2, y: (height - image.height * scale) / 2, width: image.width * scale, height: image.height * scale });
  return page;
}

/**
 * Copies a filled form's pages into the packet and puts its fields under one parent field named
 * for the form, so "Text1" from two forms become "crt-acr-101.Text1" and "crt-acr-202.Text1".
 */
async function appendForm(packet: PDFDocument, src: PDFDocument, prefix: string): Promise<void> {
  const pages = await packet.copyPages(src, src.getPageIndices());
  const roots = new Set<PDFRef>();
  for (const page of pages) {
    packet.addPage(page);
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i);
      if (!(ref instanceof PDFRef)) continue;
      const root = rootField(packet, ref);
      if (root) roots.add(root);
    }
  }
  if (!roots.size) return;
  const parent = packet.context.obj({ T: PDFString.of(prefix), Kids: [...roots] });
  const parentRef = packet.context.register(parent);
  for (const ref of roots) (packet.context.lookup(ref) as PDFDict).set(PDFName.of("Parent"), parentRef);
  const acro = packet.getForm().acroForm;
  acro.addField(parentRef);
  // The fonts the fields' text uses, so a viewer can redraw a field the lawyer edits there.
  const srcDr = src.getForm().acroForm.dict.lookup(PDFName.of("DR"));
  if (srcDr instanceof PDFDict) mergeResources(packet, src, srcDr);
}

/** The top of a widget's field tree (a widget with no /Parent that has a name is a field itself). */
function rootField(doc: PDFDocument, ref: PDFRef): PDFRef | null {
  let current = ref;
  let dict = doc.context.lookup(current);
  if (!(dict instanceof PDFDict) || dict.get(PDFName.of("Subtype"))?.toString() !== "/Widget") return null;
  for (let depth = 0; depth < 16; depth++) {
    const parent = dict.get(PDFName.of("Parent"));
    if (!(parent instanceof PDFRef)) return dict.has(PDFName.of("T")) ? current : null;
    current = parent;
    dict = doc.context.lookup(current);
    if (!(dict instanceof PDFDict)) return null;
  }
  return current;
}

function mergeResources(packet: PDFDocument, src: PDFDocument, srcDr: PDFDict): void {
  const acro = packet.getForm().acroForm.dict;
  let dr = acro.lookup(PDFName.of("DR"));
  if (!(dr instanceof PDFDict)) {
    dr = packet.context.obj({});
    acro.set(PDFName.of("DR"), dr);
  }
  const srcFonts = srcDr.lookup(PDFName.of("Font"));
  if (!(srcFonts instanceof PDFDict)) return;
  let fonts = (dr as PDFDict).lookup(PDFName.of("Font"));
  if (!(fonts instanceof PDFDict)) {
    fonts = packet.context.obj({});
    (dr as PDFDict).set(PDFName.of("Font"), fonts);
  }
  for (const [name, value] of srcFonts.entries()) {
    if ((fonts as PDFDict).has(name)) continue;
    const copied = value instanceof PDFRef ? copyObject(packet, src, value) : value;
    if (copied) (fonts as PDFDict).set(name, copied);
  }
}

/** Copies one indirect object (a font, with what it points to) from a source PDF into the packet. */
function copyObject(packet: PDFDocument, src: PDFDocument, ref: PDFRef): PDFRef | null {
  if (!src.context.lookup(ref)) return null;
  // The same copier copyPages uses.
  const copied = PDFObjectCopier.for(src.context, packet.context).copy(ref);
  return copied instanceof PDFRef ? copied : null;
}
