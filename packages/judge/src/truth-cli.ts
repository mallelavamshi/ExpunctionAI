/**
 * pnpm --filter @expunction/judge truth [case ...] [--as-of 2026-12-17]
 * Judges each answer key in fixtures/truth and compares the result with its expectedResult.
 * Exits 1 if any answer key with an expectedResult disagrees with the rules.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDay, today } from "./dates.ts";
import { judgeCase } from "./judge.ts";
import { resultFromTruth, summarize, type ExpectedResult, type TruthFile } from "./truth.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const TRUTH = join(REPO, "fixtures/truth");

const argv = process.argv.slice(2);
const at = argv.indexOf("--as-of");
const asOf = at >= 0 ? argv[at + 1] ?? "" : today();
if (!isDay(asOf)) {
  console.error(`--as-of needs a date like 2026-12-17, got "${asOf}"`);
  process.exit(1);
}
const names = argv.filter((a, i) => !a.startsWith("--") && argv[i - 1] !== "--as-of");
const ids = names.length ? names : existsSync(TRUTH) ? readdirSync(TRUTH).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)) : [];

const show = (r: ExpectedResult) => `${r.status} ${r.remedy ?? "-"} ${r.eligibleOn ?? "-"} ${r.rule ?? "-"}`;
const same = (a: ExpectedResult, b: ExpectedResult) =>
  a.status === b.status && a.remedy === b.remedy && a.eligibleOn === b.eligibleOn && a.rule === b.rule;

let diffs = 0;
for (const id of ids.sort()) {
  const t = JSON.parse(readFileSync(join(TRUTH, `${id}.json`), "utf8")) as TruthFile;
  const got = summarize(judgeCase(resultFromTruth(t), { asOf, confirmations: {} }));
  if (!t.expectedResult) console.log(`${id.padEnd(22)} ${show(got)}   (no expectedResult)`);
  else if (same(got, t.expectedResult)) console.log(`${id.padEnd(22)} ${show(got)}   MATCH`);
  else {
    diffs++;
    console.log(`${id.padEnd(22)} ${show(got)}   DIFF, expected ${show(t.expectedResult)}`);
  }
}
console.log(`\n${ids.length} answer key(s) judged as of ${asOf}; ${diffs} disagree with their expectedResult.`);
process.exit(diffs ? 1 : 0);
