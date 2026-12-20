/**
 * Pages prepared ahead of time (text layers and scan images), so a Worker can read a case without
 * opening PDFs: mupdf runs where the pages are prepared, never in the Worker.
 */
import type { PageInput } from "./types.ts";

/** One page as stored: its text, and the name of its image file when it is read as a scan. */
export type PreparedPage = Omit<PageInput, "png"> & { png?: string };

/** manifest.json beside the page images. */
export type PageManifest = { caseId: string; files: string[]; pages: PreparedPage[] };

/** Pages in the order the case reader expects, with each scan's image fetched by its file name. */
export async function loadPreparedPages(m: PageManifest, getPng: (name: string) => Promise<Uint8Array>): Promise<PageInput[]> {
  return Promise.all(
    m.pages.map(async ({ png, ...page }) => (png ? { ...page, png: await getPng(png) } : { ...page })),
  );
}
