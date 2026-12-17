/**
 * pnpm pages <case folder> <out folder>
 * Writes the folder's prepared pages: manifest.json and one PNG per scanned page, for the Worker's import.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { preparePages } from "./prepare.ts";

const [folder, out] = process.argv.slice(2).map((a) => resolve(process.env.INIT_CWD ?? process.cwd(), a));
if (!folder || !out) {
  console.error("usage: pnpm pages <case folder> <out folder>");
  process.exit(1);
}
const { manifest, images } = preparePages(folder);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
for (const [name, png] of images) writeFileSync(join(out, name), png);
console.log(`${manifest.caseId}: ${manifest.pages.length} pages, ${images.size} images -> ${out}`);
