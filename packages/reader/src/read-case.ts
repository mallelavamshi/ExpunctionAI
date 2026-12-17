import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { loadPdf } from "./pdf.ts";
import { readPages, type ReadOptions } from "./read-pages.ts";
import type { CaseResult, PageInput } from "./types.ts";

export type { Progress } from "./read-pages.ts";

/** Read one case folder of PDFs (Node): load its pages, then readPages. */
export async function readCase(folder: string, opts: ReadOptions = {}): Promise<CaseResult> {
  const files = readdirSync(folder).filter((f) => f.toLowerCase().endsWith(".pdf")).sort();
  const pages: PageInput[] = files.flatMap((f) => loadPdf(join(folder, f)));
  return readPages(basename(folder), pages, opts);
}
