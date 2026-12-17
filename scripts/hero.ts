/**
 * pnpm hero
 *
 * Writes seed/hero.json, the worked example at the top of the landing page: Marcus Bell's file,
 * one of the unread clients in Import, read by the app's own reader through Nexus Auto and judged
 * by the app's own rules. The page shows the judgment's text, the facts read from it with their
 * quotes, the result, and how long the read took. Nothing in it is typed by hand.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { judgeCase } from "../packages/judge/src/index.ts";
import { loadPreparedPages, readPages, type PageManifest } from "../packages/reader/src/core.ts";

const ROOT = resolve(import.meta.dirname, "..");
const ID = "bell-marcus";
const FILE = "judgment-of-acquittal.pdf";
const dir = join(ROOT, "seed", "pages", ID);

const apiKey = process.env.NEXUS_API_KEY;
if (!apiKey) {
  console.error("Set NEXUS_API_KEY: the hero is a real read.");
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as PageManifest;
const pages = await loadPreparedPages(manifest, async (name) => new Uint8Array(readFileSync(join(dir, name))));
const result = await readPages(ID, pages, { apiKey });
const asOf = new Date().toISOString().slice(0, 10);
const j = judgeCase(result, { asOf });
const best = j.best;
if (!best) throw new Error("Bell's file gave no result");
const finding = j.arrests.flatMap((a) => a.charges).find((c) => c.id === best.chargeId)!.findings.find((f) => f.remedy === best.remedy)!;

const page = manifest.pages.find((p) => p.file === FILE && p.page === 1);
if (!page?.text) throw new Error(`${FILE} has no text layer`);
const facts = result.facts
  .filter((f) => f.file === FILE)
  .map(({ field, value, quote, page: pg, verification }) => ({ field, value, quote, page: pg, verification }));

const hero = {
  caseId: ID,
  readAt: result.readAt,
  seconds: Math.round(result.totals.ms / 100) / 10,
  calls: result.totals.calls,
  models: result.totals.models,
  file: FILE,
  text: page.text,
  facts,
  result: { status: best.status, remedy: best.remedy, eligibleOn: best.eligibleOn, cite: finding.rule.cite, title: finding.rule.title },
};
writeFileSync(join(ROOT, "seed", "hero.json"), JSON.stringify(hero, null, 1) + "\n");
console.log(
  `Wrote seed/hero.json: ${facts.length} facts from ${FILE}; ${best.status} (${best.remedy}, ${finding.rule.cite}) since ${best.eligibleOn}; read in ${hero.seconds} s, ${hero.calls} calls, ${JSON.stringify(hero.models)}`,
);
