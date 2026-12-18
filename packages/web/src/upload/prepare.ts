/**
 * Prepares a new client's papers in the browser, so the Worker never opens a PDF: each page's text
 * layer (pdf.js), and a grayscale PNG for a page without a usable one or with images drawn on it
 * (signatures, handwriting, stamps), in the reader's prepared-page shape (PageManifest). The reader's own rules decide which pages are text
 * (@expunction/reader/page-text); the upload limits are the Worker's (server/upload-rules.ts).
 * pdf.js loads only when the first PDF is opened.
 */
import type { PageManifest, PreparedPage } from "@expunction/reader/core";
import { textLayerOf } from "@expunction/reader/page-text";
import type { ImportJob } from "../api.ts";
import { checkChosen, checkPageCount, notACaseFile, pageImageName, safeFileName, sniffKind, type FileKind } from "../../server/upload-rules.ts";
import { joinLines, type TextPiece } from "./lines.ts";
import { grayPng, toGray } from "./png.ts";

/** PDF scans at 150 dpi, like the reader's (pdf.ts); a page larger than letter is capped. */
const SCAN_SCALE = 150 / 72;
const SCAN_MAX_PX = 2200;
/** Photos and image scans: longest side, like the reader's loadImage. */
const PHOTO_MAX_PX = 1600;

type PdfJs = typeof import("pdfjs-dist");
type PdfTask = ReturnType<PdfJs["getDocument"]>;
/** An open PDF; `close` frees it (and its worker's copy). */
type OpenPdf = { doc: Awaited<PdfTask["promise"]>; close: () => Promise<void> };

let pdfjs: Promise<PdfJs> | null = null;
function loadPdfJs(): Promise<PdfJs> {
  pdfjs ??= Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  });
  return pdfjs;
}

async function openPdf(file: File, bytes: Uint8Array): Promise<OpenPdf> {
  const lib = await loadPdfJs();
  // pdf.js takes the buffer over to its worker: give it a copy.
  const task = lib.getDocument({ data: bytes.slice() });
  try {
    return { doc: await task.promise, close: () => task.destroy() };
  } catch (e) {
    void task.destroy();
    if ((e as { name?: string } | null)?.name === "PasswordException") {
      throw new Error(`${file.name} is protected by a password, so it can't be read. Open it, save a copy without the password, and add that copy.`);
    }
    throw new Error(`${file.name} couldn't be opened as a PDF; it may be damaged. Save or scan it again, then add it.`);
  }
}

/**
 * Whether a page draws any image: a signature, a handwritten entry, a stamp or a pasted scan on a
 * typed page. Such a page is sent with its image as well as its text, as the reader does (pdf.ts).
 */
async function drawsImages(page: { getOperatorList: () => Promise<{ fnArray: number[] }> }): Promise<boolean> {
  const { OPS } = await loadPdfJs();
  const image = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintSolidColorImageMask]);
  const { fnArray } = await page.getOperatorList();
  return fnArray.some((fn) => image.has(fn));
}

async function openImage(file: File): Promise<ImageBitmap> {
  try {
    // Turned upright by its EXIF orientation, as a phone photo is meant to be seen.
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`${file.name} couldn't be opened as an image. Save it again as JPG or PNG, then add it.`);
  }
}

/** A file the lawyer chose: what it is by its first bytes, and how many pages it has. */
export type Chosen = { file: File; kind: FileKind; pages: number };

/** Looks at one chosen file. Throws a plain sentence when it can't be read: not a PDF, JPG or PNG; locked; damaged. */
export async function inspectFile(file: File): Promise<Chosen> {
  const kind = sniffKind(new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
  if (!kind) throw new Error(notACaseFile(file.name));
  if (kind !== "pdf") {
    (await openImage(file)).close();
    return { file, kind, pages: 1 };
  }
  const pdf = await openPdf(file, new Uint8Array(await file.arrayBuffer()));
  const pages = pdf.doc.numPages;
  await pdf.close();
  return { file, kind, pages };
}

/** Why these chosen files can't be sent together, or null. */
export function checkAll(chosen: Chosen[]): string | null {
  return checkChosen(chosen.map((c) => ({ name: c.file.name, size: c.file.size }))) ?? checkPageCount(chosen.reduce((n, c) => n + c.pages, 0));
}

/** What is sent: the files under their stored names, the manifest, and the page images by name. */
export type Prepared = { files: { name: string; file: File }[]; manifest: PageManifest; images: Map<string, Blob> };

async function pngOf(canvas: HTMLCanvasElement): Promise<Blob> {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height);
  return new Blob([await grayPng(toGray(data), width, height)], { type: "image/png" });
}

const canvasOf = (width: number, height: number) => Object.assign(document.createElement("canvas"), { width, height });

/** Every page of the chosen files, prepared. `onPage` hears "file p.N" as each page is done. */
export async function prepareFiles(chosen: Chosen[], onPage: (msg: string) => void = () => {}): Promise<Prepared> {
  const wrong = checkAll(chosen);
  if (wrong) throw new Error(wrong);
  const stems = new Set<string>();
  const files: Prepared["files"] = [];
  const pages: PreparedPage[] = [];
  const images = new Map<string, Blob>();

  for (const c of chosen) {
    const name = safeFileName(c.file.name, c.kind, stems);
    files.push({ name, file: c.file });
    if (c.kind !== "pdf") {
      const bitmap = await openImage(c.file);
      const scale = Math.min(1, PHOTO_MAX_PX / Math.max(bitmap.width, bitmap.height));
      const canvas = canvasOf(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const png = pageImageName(name, 1);
      images.set(png, await pngOf(canvas));
      pages.push({ file: name, page: 1, text: "", hasTextLayer: false, png });
      onPage(`${c.file.name} p.1`);
      continue;
    }
    const pdf = await openPdf(c.file, new Uint8Array(await c.file.arrayBuffer()));
    const { doc } = pdf;
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        const layer = textLayerOf(joinLines(content.items.filter((it): it is TextPiece & typeof it => "str" in it)));
        const imageContent = layer.hasTextLayer && (await drawsImages(page));
        if (layer.hasTextLayer && !imageContent) pages.push({ file: name, page: n, ...layer });
        else {
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(SCAN_SCALE, SCAN_MAX_PX / Math.max(base.width, base.height)) });
          const canvas = canvasOf(Math.ceil(viewport.width), Math.ceil(viewport.height));
          await page.render({ canvas, viewport }).promise;
          const png = pageImageName(name, n);
          images.set(png, await pngOf(canvas));
          if (imageContent) pages.push({ file: name, page: n, ...layer, imageContent: true, png });
          else pages.push({ file: name, page: n, text: "", hasTextLayer: false, ...(layer.garbledText ? { garbledText: true } : {}), png });
        }
        page.cleanup();
        onPage(`${c.file.name} p.${n}`);
      }
    } finally {
      await pdf.close();
    }
  }
  // The case id is the Worker's to give (from the client's name).
  return { files, manifest: { caseId: "", files: files.map((f) => f.name), pages }, images };
}

/** Sends the prepared papers; answers the read job the Worker started. Throws with the Worker's own message. */
export async function sendUpload(clientName: string, p: Prepared): Promise<ImportJob> {
  const form = new FormData();
  form.append("name", clientName);
  for (const f of p.files) form.append("file", f.file, f.name);
  form.append("manifest", new Blob([JSON.stringify(p.manifest)], { type: "application/json" }), "manifest.json");
  for (const [name, blob] of p.images) form.append("page", blob, name);
  const res = await fetch("/api/uploads", { method: "POST", body: form });
  const json = (await res.json().catch(() => ({}))) as ImportJob & { error?: string };
  if (!res.ok) throw new Error(json.error ?? (res.status === 413 ? "These papers are too large to send at once. Remove some files and try again." : `The upload didn't go through (HTTP ${res.status}). Try again.`));
  return json;
}
