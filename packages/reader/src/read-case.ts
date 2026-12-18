import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { isCaseFile, loadCaseFile } from "./pdf.ts";
import { readPages, type ReadOptions } from "./read-pages.ts";
import type { CaseResult, PageInput } from "./types.ts";

export type { Progress } from "./read-pages.ts";

/** Read one case folder of PDFs and images (Node): load its pages, then readPages. */
export async function readCase(folder: string, opts: ReadOptions = {}): Promise<CaseResult> {
  const files = readdirSync(folder).filter(isCaseFile).sort();
  const pages: PageInput[] = files.flatMap((f) => loadCaseFile(join(folder, f)));
  return readPages(basename(folder), pages, opts);
}
