/** Node only: turns a case folder's PDFs and images into prepared pages (see prepared.ts). */
import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { isCaseFile, loadCaseFile } from "./pdf.ts";
import type { PageManifest } from "./prepared.ts";

export function preparePages(folder: string): { manifest: PageManifest; images: Map<string, Uint8Array> } {
  const files = readdirSync(folder).filter(isCaseFile).sort();
  const images = new Map<string, Uint8Array>();
  const pages = files.flatMap((file) =>
    loadCaseFile(join(folder, file)).map(({ png, ...page }) => {
      if (!png) return page;
      const name = `${file.replace(/\.(pdf|jpe?g|png)$/i, "")}-p${page.page}.png`;
      images.set(name, png);
      return { ...page, png: name };
    }),
  );
  return { manifest: { caseId: basename(folder), files, pages }, images };
}
