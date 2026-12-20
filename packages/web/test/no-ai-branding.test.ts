/** A lawyer's tool talks about the lawyer's work: no AI vendor, model, step count or "open models" anywhere in the app or landing page. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { expect, it } from "vitest";

const SRC = resolve(import.meta.dirname, "../src");
const BRANDING = /Nexus|Fireworks|\bAI (?:calls?|drafts?|sees|steps?|activity)\b|Written with AI|no AI|deepseek|\bglm|kimi|open models|closed model|AI steps?\b|AI activity|ModelChip|modelName|tokens? used|\bLLM\b/i;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css|html)$/.test(name) ? [p] : [];
  });
}

it("names no AI vendor, model or AI step count anywhere a lawyer or client looks", () => {
  const hits = files(SRC).flatMap((f) =>
    readFileSync(f, "utf8")
      .split("\n")
      .map((line, i) => ({ line, i }))
      .filter(({ line }) => BRANDING.test(line))
      .map(({ line, i }) => `${relative(SRC, f)}:${i + 1}: ${line.trim().slice(0, 100)}`),
  );
  expect(hits).toEqual([]);
});
