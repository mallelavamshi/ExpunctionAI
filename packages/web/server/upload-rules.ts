/**
 * The rules for a client's uploaded papers, checked in the browser before anything is sent
 * (src/upload/prepare.ts) and again in the Worker (server/uploads.ts). Plain functions only:
 * this module is bundled into both.
 */

const MB = 1024 * 1024;

export const UPLOAD_LIMITS = {
  files: 20,
  fileBytes: 15 * MB,
  totalBytes: 40 * MB,
  pages: 60,
  /** A page's text layer, in characters; a typed court page has a few thousand. */
  textChars: 20_000,
  /** One page image, and all of them together. */
  pageBytes: 4 * MB,
  pagesBytes: 30 * MB,
} as const;

export type FileKind = "pdf" | "jpeg" | "png";

const EXT: Record<FileKind, string> = { pdf: "pdf", jpeg: "jpg", png: "png" };
export const CONTENT_TYPE: Record<FileKind, string> = { pdf: "application/pdf", jpeg: "image/jpeg", png: "image/png" };

/** A stored file's name: lowercase, plain characters, and the extension of what it holds. */
export const FILE_NAME = /^[a-z0-9_][a-z0-9_.-]{0,95}\.(pdf|jpg|png)$/;
/** A page image's name. */
export const PAGE_NAME = /^[a-z0-9_][a-z0-9_.-]{0,120}\.png$/;

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

const startsWith = (b: Uint8Array, magic: number[], at = 0) => magic.every((m, i) => b[at + i] === m);

/** What a file is by its first bytes, whatever its name says; null for anything but a PDF, JPEG or PNG. */
export function sniffKind(bytes: Uint8Array): FileKind | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, PNG_MAGIC)) return "png";
  // A PDF's header may follow a little junk (readers allow it within the first 1024 bytes); an HTML page never starts that way.
  if (bytes[0] === 0x3c) return null;
  for (let i = 0; i + PDF_MAGIC.length <= Math.min(bytes.length, 1024); i++) if (startsWith(bytes, PDF_MAGIC, i)) return "pdf";
  return null;
}

export const isImageKind = (kind: FileKind) => kind !== "pdf";

/** The kind a stored file name promises. */
export function kindOfName(name: string): FileKind | null {
  const ext = name.split(".").pop();
  return ext === "pdf" ? "pdf" : ext === "jpg" ? "jpeg" : ext === "png" ? "png" : null;
}

/**
 * A plain, unique name for an uploaded file, with the extension of what it holds: "Order (signed).PDF"
 * becomes "order-signed.pdf". `taken` holds the names' stems, so "a.pdf" and "a.jpg" can't both be
 * kept (their page images would share a name); it is updated.
 */
export function safeFileName(original: string, kind: FileKind, taken: Set<string>): string {
  const stem =
    original
      .replace(/\.[^.]*$/, "")
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "file";
  let name = stem;
  for (let n = 2; taken.has(name); n++) name = `${stem}-${n}`;
  taken.add(name);
  return `${name}.${EXT[kind]}`;
}

/** The image of page `page` of `file`, named as the reader's own preparation names it. */
export const pageImageName = (file: string, page: number) => `${file.replace(/\.(pdf|jpg|png)$/, "")}-p${page}.png`;

const mb = (n: number) => `${(n / MB).toFixed(1)} MB`;

export const notACaseFile = (name: string) => `${name} isn't a PDF, JPG or PNG. Save it as one of those and add it again.`;

/** Why these files can't be sent together, or null when they can. */
export function checkChosen(files: { name: string; size: number }[]): string | null {
  const L = UPLOAD_LIMITS;
  if (files.length === 0) return "Add the client's papers first: PDFs, or photos or scans as JPG or PNG.";
  if (files.length > L.files) return `You chose ${files.length} files; at most ${L.files} can be read at once. Remove ${files.length - L.files} and try again.`;
  const big = files.find((f) => f.size > L.fileBytes);
  if (big) return `${big.name} is ${mb(big.size)}; each file can be at most ${L.fileBytes / MB} MB. Scan it at a lower resolution or split it, then add it again.`;
  const total = files.reduce((n, f) => n + f.size, 0);
  if (total > L.totalBytes) return `These files come to ${mb(total)}; together they can be at most ${L.totalBytes / MB} MB. Remove some and try again.`;
  return null;
}

/** Why this many pages can't be read at once, or null. */
export function checkPageCount(pages: number): string | null {
  return pages > UPLOAD_LIMITS.pages ? `These files have ${pages} pages; at most ${UPLOAD_LIMITS.pages} can be read at once. Remove some files and try again.` : null;
}
