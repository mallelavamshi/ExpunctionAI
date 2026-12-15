import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { formatScore, scoreCase } from "./score.ts";
import type { CaseScore, Truth } from "./score.ts";
import type { CaseResult } from "./types.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const truthDir = join(REPO, "fixtures/truth");
const outDir = join(REPO, "out");
const scoresDir = join(outDir, "scores");

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const caseIds = args.length
  ? args
  : existsSync(truthDir)
    ? readdirSync(truthDir).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""))
    : [];

if (!caseIds.length) console.log(`No truth files in ${truthDir}`);

const scores: CaseScore[] = [];
for (const caseId of caseIds) {
  const truthPath = join(truthDir, `${caseId}.json`);
  const outPath = join(outDir, `${caseId}.json`);
  if (!existsSync(outPath)) {
    console.log(`\n${caseId}: no reader output at out/${caseId}.json, skipped`);
    continue;
  }
  const truth = JSON.parse(readFileSync(truthPath, "utf8")) as Truth;
  const result = JSON.parse(readFileSync(outPath, "utf8")) as CaseResult;
  const score = scoreCase(result, truth);
  console.log(`\n${formatScore(score)}`);
  scores.push(score);
}

if (scores.length) {
  mkdirSync(scoresDir, { recursive: true });
  for (const score of scores) writeFileSync(join(scoresDir, `${score.caseId}.json`), JSON.stringify(score, null, 2));

  const factsCorrect = scores.reduce((s, x) => s + x.facts.correct, 0);
  const factsTotal = scores.reduce((s, x) => s + x.facts.total, 0);
  const docsCorrect = scores.reduce((s, x) => s + x.documents.correct, 0);
  const docsTotal = scores.reduce((s, x) => s + x.documents.total, 0);
  const wrongButTrusted = scores.reduce((s, x) => s + x.facts.wrongButTrusted, 0);
  const pct = factsTotal ? Math.round((factsCorrect / factsTotal) * 100) : 0;
  console.log(`\nTOTAL  ${scores.length} case(s)  |  documents ${docsCorrect}/${docsTotal}  |  facts ${factsCorrect}/${factsTotal} (${pct}%)  |  wrongButTrusted ${wrongButTrusted}`);
}
