/**
 * pnpm judge [case ...] [--as-of 2026-12-18] [--advance 30] [--quiet]
 * Judges the reader's output in out/<case>.json and writes out/<case>.judgment.json. No AI calls.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { CaseResult } from "@expunction/reader";
import { addDays, isDay, today } from "./dates.ts";
import { judgeCase, labelFor, NOTICE } from "./judge.ts";
import { levelLabel } from "./offense.ts";
import type { CaseJudgment, Finding, Track } from "./types.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const OUT = join(REPO, "out");

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const argv = process.argv.slice(2);
const flags = new Map<string, string>();
const names: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (a === "--as-of" || a === "--advance") flags.set(a, argv[++i] ?? "");
  else if (a.startsWith("--")) flags.set(a, "");
  else names.push(a);
}
let asOf = flags.get("--as-of") ?? today();
if (!isDay(asOf)) fail(`--as-of needs a date like 2026-12-18, got "${asOf}"`);
if (flags.has("--advance")) {
  const days = Number(flags.get("--advance"));
  if (!Number.isInteger(days)) fail(`--advance needs a whole number of days, got "${flags.get("--advance")}"`);
  asOf = addDays(asOf, days);
}
const quiet = flags.has("--quiet");

const inputs = names.length
  ? names.map((n) => (n.endsWith(".json") ? resolve(process.env.INIT_CWD ?? process.cwd(), n) : join(OUT, `${n}.json`)))
  : existsSync(OUT)
    ? readdirSync(OUT)
        .filter((f) => f.endsWith(".json") && !f.endsWith(".judgment.json"))
        .sort()
        .map((f) => join(OUT, f))
    : [];
if (!inputs.length) fail("No reader output in out/. Run `pnpm read` first.");

const ENDED: Record<Track, string> = {
  not_filed: "not filed",
  no_billed: "no-billed",
  dismissed: "dismissed",
  acquitted: "acquitted",
  deferred: "deferred adjudication, discharged",
  convicted: "convicted",
  pending: "pending",
  unknown: "outcome not found",
};

function wrap(text: string, indent: string, first = "", width = 118): string {
  const lines: string[] = [];
  let line = indent + first;
  for (const word of text.replace(/§ /g, "§\u00a0").split(" ")) {
    if (line.length + word.length + 1 > width && line.trim().length > first.trim().length) {
      lines.push(line);
      line = indent + " ".repeat(first.length) + word;
    } else line += (line.endsWith(" ") || line === indent + first ? "" : " ") + word;
  }
  lines.push(line);
  return lines.join("\n");
}

function printFinding(f: Finding, asOf: string) {
  const remedy = f.remedy === "expunction" ? "Expunction" : "Nondisclosure";
  const label = labelFor(f, asOf);
  console.log(`        ${remedy.padEnd(15)}${label}${" ".repeat(Math.max(2, 60 - label.length))}${f.rule.cite}`);
  const ind = "          ";
  for (const w of f.why) console.log(wrap(w, ind, "- "));
  for (const r of f.review) console.log(wrap(r, ind, "decide: "));
  for (const u of f.unconfirmed) console.log(wrap(`${u.field} = ${u.value}  (${u.file} p${u.page})`, ind, "confirm from scan: "));
  for (const m of f.missing) console.log(wrap(m, ind, "missing: "));
  for (const k of f.confirm) console.log(wrap(k, ind, "check: "));
}

function printCase(j: CaseJudgment) {
  console.log(`\n${j.caseId}  ·  ${j.person.name ?? "name not found"}  ·  as of ${j.asOf}`);
  for (const a of j.arrests) {
    console.log(`\n  ${a.id}  arrested ${a.arrestDate ?? "(date not found)"}${a.agency ? `  ·  ${a.agency}` : ""}`);
    for (const c of a.charges) {
      const parts = [
        c.offense ?? "offense not found",
        c.level ? levelLabel(c.level) : null,
        c.causeNumber ? `cause ${c.causeNumber}` : null,
        `${ENDED[c.ended]}${c.endedOn ? ` ${c.endedOn}` : ""}`,
      ].filter(Boolean);
      console.log(`    ${c.id}  ${parts.join("  ·  ")}`);
      for (const f of c.findings) printFinding(f, j.asOf);
    }
  }
  if (j.ignored) console.log(`\n  ${j.ignored} unverified fact(s) left out.`);
}

const started = performance.now();
const judged: CaseJudgment[] = [];
for (const file of inputs) {
  if (!existsSync(file)) fail(`Not found: ${file}`);
  const result = JSON.parse(readFileSync(file, "utf8")) as CaseResult;
  const j = judgeCase(result, { asOf });
  writeFileSync(join(OUT, `${j.caseId}.judgment.json`), JSON.stringify(j, null, 2));
  judged.push(j);
  if (!quiet) printCase(j);
}
const ms = performance.now() - started;

console.log(`\nAs of ${asOf}`);
console.log(`  ${"Case".padEnd(15)}${"Client".padEnd(15)}${"Best result".padEnd(68)}Next check`);
for (const j of judged) {
  const best = j.best;
  const checks = best ? j.arrests.flatMap((a) => a.charges).find((c) => c.id === best.chargeId)?.findings.find((f) => f.remedy === best.remedy)?.confirm.length ?? 0 : 0;
  const label = best ? `${best.label}${checks ? `  ·  ${checks} to check` : ""}` : "nothing to judge";
  console.log(`  ${j.caseId.padEnd(15)}${(j.person.name ?? "").padEnd(15)}${label.padEnd(68)}${j.nextCheckAt ?? "-"}`);
}
console.log(`\n${judged.length} case(s) judged in ${ms.toFixed(0)} ms, no AI calls. Wrote out/<case>.judgment.json.`);
console.log(NOTICE);
