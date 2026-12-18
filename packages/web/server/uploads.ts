/**
 * A client's papers uploaded from the Import page. The browser prepared each page (text layer and,
 * for scans and photos, a grayscale PNG) in the reader's prepared-page shape; this checks all of
 * it again, since anything can be posted, and keeps it in R2 under the workspace:
 *   uploads/<ws>/<caseId>/files/<name>    the original PDFs and photos
 *   uploads/<ws>/<caseId>/pages/<name>    the page images
 *   uploads/<ws>/<caseId>/manifest.json   the pages (PageManifest)
 * The Worker never opens a PDF here.
 */
import { textLayerOf, type PageManifest, type PreparedPage } from "@expunction/reader/core";
import type { R2Like } from "./env.ts";
import { checkChosen, checkPageCount, FILE_NAME, isImageKind, kindOfName, notACaseFile, PAGE_NAME, sniffKind, UPLOAD_LIMITS, type FileKind } from "./upload-rules.ts";

const CASE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** The most a whole upload request may carry: the files, the page images and the manifest. */
export const MAX_UPLOAD_BYTES = UPLOAD_LIMITS.totalBytes + UPLOAD_LIMITS.pagesBytes + 2 * 1024 * 1024;

export const uploadDir = (ws: string, caseId: string) => `uploads/${ws}/${caseId}`;

/**
 * Where a case's files live: this workspace's upload when it has one, otherwise the seeded copy every
 * workspace shares (pdf/<caseId>). One workspace never looks at another's uploads.
 */
export async function caseFileDir(files: R2Like, ws: string, caseId: string): Promise<string> {
  const dir = uploadDir(ws, caseId);
  return (await files.get(`${dir}/manifest.json`)) ? `${dir}/files` : `pdf/${caseId}`;
}

const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/**
 * The case id for a client's name, "last-first" ("Rosa Quintero" or "Quintero, Rosa": quintero-rosa),
 * with -2, -3 … when `taken` has it. Null without a first and a last name.
 */
export function caseIdFor(name: string, taken: Set<string>): string | null {
  const clean = name.trim();
  if (!clean || clean.length > 120) return null;
  let first: string | undefined;
  let last: string | undefined;
  if (clean.includes(",")) {
    const [l, rest] = clean.split(",", 2).map((s) => s.trim());
    last = l;
    first = rest?.split(/\s+/)[0];
  } else {
    const words = clean.split(/\s+/);
    if (words.length >= 2) [first, last] = [words[0], words[words.length - 1]];
  }
  const base = `${slug(last ?? "")}-${slug(first ?? "")}`.slice(0, 56).replace(/-+$/, "");
  if (!slug(first ?? "") || !slug(last ?? "") || !CASE_ID.test(base)) return null;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

export type Upload = {
  name: string;
  files: { name: string; kind: FileKind; bytes: Uint8Array }[];
  manifest: Omit<PageManifest, "caseId">;
  pages: Map<string, Uint8Array>;
};

const bytesOf = async (f: File) => new Uint8Array(await f.arrayBuffer());
const isFile = (v: unknown): v is File => typeof v === "object" && v !== null && typeof (v as File).arrayBuffer === "function";

const AGAIN = "Choose the files again and retry.";

/** The upload checked from top to bottom, or the first thing wrong with it, as a sentence for the lawyer. */
export async function parseUpload(form: FormData): Promise<{ ok: true; upload: Upload } | { ok: false; error: string }> {
  const fail = (error: string) => ({ ok: false as const, error });
  const name = form.get("name");
  if (typeof name !== "string" || !name.trim() || name.length > 120) return fail("Type the client's first and last name.");

  const raw = form.getAll("file").filter(isFile);
  const tooMuch = checkChosen(raw.map((f) => ({ name: f.name, size: f.size })));
  if (tooMuch) return fail(tooMuch);
  const files: Upload["files"] = [];
  for (const f of raw) {
    if (!FILE_NAME.test(f.name)) return fail(`${f.name.slice(0, 100)} isn't a name the app can keep. ${AGAIN}`);
    if (files.some((x) => x.name === f.name)) return fail(`${f.name} was sent twice. ${AGAIN}`);
    const bytes = await bytesOf(f);
    const kind = sniffKind(bytes);
    if (!kind) return fail(notACaseFile(f.name));
    if (kind !== kindOfName(f.name)) return fail(`${f.name}'s name doesn't match what it holds. ${AGAIN}`);
    files.push({ name: f.name, kind, bytes });
  }

  const manifestFile = form.get("manifest");
  const manifestText = isFile(manifestFile) ? (manifestFile.size <= 2 * 1024 * 1024 ? await manifestFile.text() : null) : typeof manifestFile === "string" ? manifestFile : null;
  let m: { files?: unknown; pages?: unknown };
  try {
    m = manifestText ? (JSON.parse(manifestText) as typeof m) : {};
  } catch {
    m = {};
  }
  if (!Array.isArray(m.files) || !Array.isArray(m.pages)) return fail(`The list of pages is missing or damaged. ${AGAIN}`);
  const tooMany = checkPageCount(m.pages.length);
  if (tooMany) return fail(tooMany);
  const sent = new Set(files.map((f) => f.name));
  if (m.files.length !== sent.size || !m.files.every((f) => typeof f === "string" && sent.has(f))) return fail(`The list of pages doesn't match the files sent. ${AGAIN}`);

  const images = new Map<string, File>();
  for (const p of form.getAll("page").filter(isFile)) {
    if (!PAGE_NAME.test(p.name) || images.has(p.name)) return fail(`A page image has a name the app can't keep. ${AGAIN}`);
    images.set(p.name, p);
  }

  const pages: PreparedPage[] = [];
  const seen = new Set<string>();
  const used = new Set<string>();
  for (const raw of m.pages as unknown[]) {
    const p = (raw ?? {}) as Partial<Record<keyof PreparedPage, unknown>>;
    const file = files.find((f) => f.name === p.file);
    if (!file || typeof p.page !== "number" || !Number.isInteger(p.page) || p.page < 1 || p.page > 10_000 || typeof p.text !== "string" || typeof p.hasTextLayer !== "boolean") {
      return fail(`The list of pages is missing or damaged. ${AGAIN}`);
    }
    const where = `page ${p.page} of ${file.name}`;
    if (seen.has(`${file.name}#${p.page}`)) return fail(`${where} is listed twice. ${AGAIN}`);
    seen.add(`${file.name}#${p.page}`);
    if (p.text.length > UPLOAD_LIMITS.textChars) return fail(`The text of ${where} is longer than ${UPLOAD_LIMITS.textChars.toLocaleString("en-US")} characters, more than a page holds. ${AGAIN}`);
    if (isImageKind(file.kind) && (p.page !== 1 || p.hasTextLayer)) return fail(`${file.name} is a photo or scan: one page, read from its image. ${AGAIN}`);
    if (p.hasTextLayer) {
      // The same rule the reader applies: a short or badly OCR'd text layer is read from the image instead.
      if (!textLayerOf(p.text).hasTextLayer) return fail(`The text of ${where} is too short or too garbled to read as text. ${AGAIN}`);
      // A typed page with signatures, handwriting or stamps drawn on it comes with its image too.
      if (p.imageContent !== true) {
        pages.push({ file: file.name, page: p.page, text: p.text, hasTextLayer: true });
        continue;
      }
    }
    const png = p.png;
    if (typeof png !== "string" || !PAGE_NAME.test(png)) return fail(`${where} has no image to read. ${AGAIN}`);
    if (!images.has(png)) return fail(`The page image ${png} for ${where} wasn't sent. ${AGAIN}`);
    if (used.has(png)) return fail(`The page image ${png} is listed for two pages. ${AGAIN}`);
    used.add(png);
    if (p.hasTextLayer) pages.push({ file: file.name, page: p.page, text: p.text, hasTextLayer: true, imageContent: true, png });
    else pages.push({ file: file.name, page: p.page, text: "", hasTextLayer: false, ...(p.garbledText === true ? { garbledText: true } : {}), png });
  }
  for (const f of files) if (!pages.some((p) => p.file === f.name)) return fail(`No pages are listed for ${f.name}. ${AGAIN}`);

  const out = new Map<string, Uint8Array>();
  let total = 0;
  for (const [pngName, img] of images) {
    if (!used.has(pngName)) return fail(`The page image ${pngName} isn't listed for any page. ${AGAIN}`);
    if (img.size > UPLOAD_LIMITS.pageBytes) return fail(`The page image ${pngName} is larger than ${UPLOAD_LIMITS.pageBytes / (1024 * 1024)} MB. ${AGAIN}`);
    total += img.size;
    if (total > UPLOAD_LIMITS.pagesBytes) return fail(`The page images come to more than ${UPLOAD_LIMITS.pagesBytes / (1024 * 1024)} MB. Remove some files and try again.`);
    const bytes = await bytesOf(img);
    if (sniffKind(bytes) !== "png") return fail(`The page image ${pngName} isn't a PNG. ${AGAIN}`);
    out.set(pngName, bytes);
  }

  return { ok: true, upload: { name: name.trim(), files, manifest: { files: files.map((f) => f.name), pages }, pages: out } };
}

/** Keep the upload in R2 under `dir`: files and pages first, the manifest last (its presence marks a complete upload). */
export async function storeUpload(r2: R2Like, dir: string, caseId: string, u: Upload): Promise<void> {
  await Promise.all([...u.files.map((f) => r2.put(`${dir}/files/${f.name}`, f.bytes)), ...[...u.pages].map(([n, b]) => r2.put(`${dir}/pages/${n}`, b))]);
  await r2.put(`${dir}/manifest.json`, JSON.stringify({ caseId, ...u.manifest } satisfies PageManifest));
}
