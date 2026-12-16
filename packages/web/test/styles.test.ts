import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

/** The body of the first `@media print { … }` block. */
function printBlock(): string {
  const start = css.indexOf("{", css.indexOf("@media print")) + 1;
  let depth = 1;
  let i = start;
  for (; i < css.length && depth > 0; i++) depth += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0;
  return css.slice(start, i - 1);
}

describe("stylesheet", () => {
  it("leaves the icon bar and section menu off printed reports and petitions", () => {
    const print = printBlock();
    const hidden = /([^{}]*)\{[^}]*display:\s*none/g;
    const selectors = [...print.matchAll(hidden)].map((m) => m[1]).join(",");
    expect(selectors).toMatch(/\.rail\b/);
    expect(selectors).toMatch(/\.menu\b/);
    expect(print).toMatch(/\.with-menu\s*\{[^}]*display:\s*block/);
  });

  it("opens a pop-up on hover or keyboard focus, not on the focus a mouse click leaves", () => {
    expect(css).not.toMatch(/\.rail-item:focus-within\s+\.flyout/);
    expect(css).toMatch(/\.rail-item:has\(:focus-visible\)\s+\.flyout/);
  });
});
