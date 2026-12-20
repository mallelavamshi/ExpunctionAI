/** The line under the client's case summary says honestly where the summary came from. */
import { describe, expect, it } from "vitest";
import { summaryNote } from "../src/pages/Portal.tsx";

describe("the note under the client's case summary", () => {
  it("says a summary written automatically was written automatically, and who checks it", () => {
    const note = summaryNote("ai", "Ana Quintavalle");
    expect(note).toMatch(/^Written automatically from your attorney's case review\./);
    expect(note).toContain("Ana Quintavalle reviews everything before anything is filed");
  });

  it("doesn't claim a firm-written summary was written automatically", () => {
    expect(summaryNote("template", "Ana Quintavalle")).toMatch(/^From your attorney's case review\./);
  });
});
