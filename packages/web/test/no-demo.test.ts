import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..", "src");

/** Strip line and block comments first; a URL's :// is not a comment. */
function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

const files: { path: string; stripped: string }[] = [];
const walk = (dir: string) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx|css)$/.test(entry.name)) files.push({ path: full, stripped: stripComments(readFileSync(full, "utf8")) });
  }
};
walk(SRC);

describe("no screen says demo", () => {
  it("no JSX text, string or template literal under src/ contains the word", () => {
    const offenders = files.filter((f) => /\bdemo\b/i.test(f.stripped)).map((f) => f.path);
    expect(offenders).toEqual([]);
  });
});
