/**
 * The web app's API. Reads the case reader's output (out/<case>.json) and runs the eligibility
 * rules on it. Judging is pure and makes no AI calls; nothing here is stored, so the lawyer's
 * confirmations travel with each request.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { isDay, judgeCase, keyFacts, NOTICE, today } from "@expunction/judge";
import type { CaseJudgment, Confirmation } from "@expunction/judge";
import type { CaseResult, Fact } from "@expunction/reader";

const REPO = resolve(import.meta.dirname, "../../..");
const OUT = resolve(process.env.EXPUNCTION_OUT ?? join(REPO, "out"));
const DOCS = resolve(process.env.EXPUNCTION_DOCS ?? join(REPO, "fixtures", "cases"));

const CASE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PDF_NAME = /^\w[\w.-]{0,127}\.pdf$/i;

export type KeyedFact = Fact & { key: string };
export type CaseView = Omit<CaseResult, "facts"> & { facts: KeyedFact[]; judgment: CaseJudgment };
export type CheckRequest = { asOf?: string; confirmations?: Record<string, Record<string, Confirmation>> };
export type CheckResponse = { asOf: string; today: string; notice: string; judgedInMs: number; cases: CaseView[] };

function readCase(file: string): CaseResult {
  return JSON.parse(readFileSync(join(OUT, file), "utf8")) as CaseResult;
}

function readCases(): CaseResult[] {
  if (!existsSync(OUT)) return [];
  return readdirSync(OUT)
    .filter((f) => f.endsWith(".json") && !f.endsWith(".judgment.json"))
    .sort()
    .map(readCase);
}

function cleanConfirmations(raw: unknown): Record<string, Confirmation> {
  const out: Record<string, Confirmation> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, answer] of Object.entries(raw)) {
    if (!answer || typeof answer !== "object") continue;
    const { value, reject } = answer as Confirmation;
    out[key] = {
      ...(typeof value === "string" && value.trim() ? { value: value.trim() } : {}),
      ...(reject === true ? { reject: true } : {}),
    };
  }
  return out;
}

export const app = new Hono();

app.post("/api/check", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as CheckRequest;
  const asOf = body.asOf && isDay(body.asOf) ? body.asOf : today();
  const started = performance.now();
  const cases: CaseView[] = readCases().map((result) => {
    const confirmations = cleanConfirmations(body.confirmations?.[result.caseId]);
    return {
      ...result,
      facts: keyFacts(result.facts).map(({ fact, key }) => ({ ...fact, key })),
      judgment: judgeCase(result, { asOf, confirmations }),
    };
  });
  const judgedInMs = Math.round((performance.now() - started) * 10) / 10;
  return c.json({ asOf, today: today(), notice: NOTICE, judgedInMs, cases } satisfies CheckResponse);
});

/** The source PDF, so the lawyer can check a quote against the page. Only files the reader read. */
app.get("/api/files/:caseId/:file", (c) => {
  const { caseId, file } = c.req.param();
  if (!CASE_ID.test(caseId) || !PDF_NAME.test(file)) return c.text("Not found", 404);
  const outFile = `${caseId}.json`;
  if (!existsSync(join(OUT, outFile)) || !readCase(outFile).files.some((f) => f.file === file)) return c.text("Not found", 404);
  const path = join(DOCS, caseId, file);
  if (!existsSync(path)) return c.text("Not found", 404);
  return c.body(new Uint8Array(readFileSync(path)), 200, {
    "Content-Type": "application/pdf",
    "Content-Disposition": `inline; filename="${file}"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  });
});

app.notFound((c) => c.json({ error: "not found" }, 404));
