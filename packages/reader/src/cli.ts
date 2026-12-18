import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readCase } from "./read-case.ts";
import type { CaseResult, Verification } from "./types.ts";

const REPO = resolve(import.meta.dirname, "../../..");
if (existsSync(join(REPO, ".env"))) process.loadEnvFile(join(REPO, ".env"));
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const quiet = process.argv.includes("--quiet");
const casesDir = join(REPO, "fixtures/cases");
const folders = args.length
  ? args.map((a) => resolve(process.env.INIT_CWD ?? process.cwd(), a)) // pnpm runs scripts from the package folder
  : readdirSync(casesDir).map((c) => join(casesDir, c)).filter((p) => statSync(p).isDirectory());
const outDir = join(REPO, "out");
mkdirSync(outDir, { recursive: true });

const LABEL: Record<Verification, string> = {
  verified: "verified",
  needs_confirmation: "confirm (scan)",
  illegible: "ILLEGIBLE: type from page",
  quote_not_found: "UNVERIFIED: no quote",
  value_mismatch: "UNVERIFIED: mismatch",
};

function report(r: CaseResult) {
  const scanned = r.files.reduce((s, f) => s + f.scannedPages.length, 0);
  const pages = r.files.reduce((s, f) => s + f.pages, 0);
  console.log(`\n${r.caseId}  |  ${r.files.length} files, ${pages} pages (${scanned} scanned)  |  ${(r.totals.ms / 1000).toFixed(1)} s, ${r.totals.calls} Nexus calls`);
  console.log("\n  Documents");
  for (const s of r.segments) console.log(`    ${s.file.padEnd(38)} p${s.pages.join(",").padEnd(5)} ${s.docType.padEnd(28)} ${s.model}`);
  console.log("\n  Facts");
  for (const f of r.facts) {
    const quote = f.quote.replace(/\s+/g, " ");
    console.log(
      `    ${(f.group > 1 ? `#${f.group} ` : "") + f.field}`.padEnd(24) +
        f.value.slice(0, 34).padEnd(36) +
        `${f.file} p${f.page}`.padEnd(42) +
        LABEL[f.verification].padEnd(22) +
        `"${quote.slice(0, 60)}${quote.length > 60 ? "..." : ""}"`,
    );
  }
  const v = r.totals.verification;
  const mix = Object.entries(r.totals.models).map(([m, n]) => `${m} x${n}`).join(", ");
  console.log(`\n  ${v.verified} verified, ${v.needs_confirmation} to confirm from scans, ${v.quote_not_found + v.value_mismatch} unverified`);
  console.log(`  Models: ${mix}  |  tokens ${r.totals.tokensIn.toLocaleString()} in / ${r.totals.tokensOut.toLocaleString()} out`);
}

const all: CaseResult[] = [];
for (const folder of folders) {
  const r = await readCase(folder, { onProgress: quiet ? undefined : (m) => console.log(`  . ${m}`) });
  writeFileSync(join(outDir, `${r.caseId}.json`), JSON.stringify(r, null, 2));
  report(r);
  all.push(r);
}
if (all.length > 1) {
  const calls = all.reduce((s, r) => s + r.totals.calls, 0);
  const ms = all.reduce((s, r) => s + r.totals.ms, 0);
  console.log(`\n${all.length} cases, ${calls} Nexus calls, ${(ms / 1000).toFixed(1)} s total. JSON in out/`);
}
