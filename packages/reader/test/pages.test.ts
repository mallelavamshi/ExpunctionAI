import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadPdf } from "../src/pdf.ts";
import { pngDataUrl } from "../src/png.ts";
import { preparePages } from "../src/prepare.ts";
import { loadPreparedPages } from "../src/prepared.ts";

const BELL = resolve(import.meta.dirname, "../../../fixtures/inbox/bell-marcus");

describe("prepared pages", () => {
  it("load back exactly as the PDFs load, scanned page images included", async () => {
    const { manifest, images } = preparePages(BELL);
    expect(manifest.caseId).toBe("bell-marcus");
    expect(manifest.files).toEqual(readdirSync(BELL).filter((f) => f.endsWith(".pdf")).sort());
    const loaded = await loadPreparedPages(manifest, async (name) => images.get(name)!);
    const direct = manifest.files.flatMap((f) => loadPdf(join(BELL, f)));
    expect(loaded).toEqual(direct);
    expect(loaded.some((p) => p.png)).toBe(true);
  }, 60_000); // renders every page of the folder twice, the scanned CR-43 and warning included

  it("name each image after its file and page, and keep text out of the images", () => {
    const { manifest, images } = preparePages(BELL);
    const scanned = manifest.pages.filter((p) => p.png);
    expect(scanned.length).toBe(images.size);
    for (const p of scanned) expect(p.png).toMatch(/^[\w.-]+-p\d+\.png$/);
    expect(JSON.stringify(manifest)).not.toContain("data:image");
  });
});

describe("pngDataUrl", () => {
  it("encodes like Node's base64, without Buffer, for an image of any size", () => {
    const png = loadPdf(join(BELL, "cr-43-arrest-report.pdf"))[0]!.png!;
    expect(png.length).toBeGreaterThan(2 * 0x8000); // spans several of the encoder's chunks
    expect(pngDataUrl(png)).toBe("data:image/png;base64," + Buffer.from(png).toString("base64"));
  });
});
