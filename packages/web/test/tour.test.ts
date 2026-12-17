import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseRoute } from "../src/App.tsx";
import { placeTour, scrollBlockFor } from "../src/tour/place.ts";
import { OFFER, STEPS, tourReducer } from "../src/tour/steps.ts";

describe("tour steps", () => {
  it("has 10 steps with distinct ids in order", () => {
    expect(STEPS).toHaveLength(10);
    expect(STEPS.map((s) => s.id)).toEqual([
      "home-tiles",
      "home-chart",
      "library",
      "case-facts",
      "import",
      "outreach-draft",
      "inbox",
      "petition",
      "court",
      "ai-log",
    ]);
    expect(new Set(STEPS.map((s) => s.id)).size).toBe(10);
    expect(new Set(STEPS.map((s) => s.target)).size).toBe(10);
  });

  it("has the approved titles in order", () => {
    expect(STEPS.map((s) => s.title)).toEqual([
      "Today's work, counted from the files",
      "Who becomes eligible, and when",
      "Every closed case, judged",
      "Every fact quotes its page",
      "Read a new client's file live",
      "A first email that gives nothing away",
      "The client's side",
      "A petition from verified facts",
      "From filing to the judge's order",
      "Every AI step, on the record",
    ]);
  });
});

describe("tourReducer", () => {
  const closed = { open: false, i: 0 };

  it("starts open at the first step", () => {
    expect(tourReducer(closed, "start")).toEqual({ open: true, i: 0 });
    expect(tourReducer({ open: true, i: 6 }, "start")).toEqual({ open: true, i: 0 });
  });

  it("moves forward and closes after the last step", () => {
    expect(tourReducer({ open: true, i: 0 }, "next")).toEqual({ open: true, i: 1 });
    expect(tourReducer({ open: true, i: 8 }, "next")).toEqual({ open: true, i: 9 });
    expect(tourReducer({ open: true, i: 9 }, "next")).toEqual(closed);
  });

  it("steps back and stops at the first step", () => {
    expect(tourReducer({ open: true, i: 3 }, "back")).toEqual({ open: true, i: 2 });
    expect(tourReducer({ open: true, i: 0 }, "back")).toEqual({ open: true, i: 0 });
  });

  it("closes on skip and close", () => {
    expect(tourReducer({ open: true, i: 4 }, "skip")).toEqual(closed);
    expect(tourReducer({ open: true, i: 4 }, "close")).toEqual(closed);
  });
});

describe("tour routes", () => {
  const expected: Record<string, string> = {
    "#/": "home",
    "#/library": "library",
    "#/cases/hargrove-daniel": "case",
    "#/import": "import",
    "#/outreach": "outreach",
    "#/inbox": "inbox",
    "#/petitions/whitfield-dana__c1__expunction": "petitions",
    "#/court": "court",
    "#/ai": "ai",
  };

  it("every step's route parses to the page it names", () => {
    for (const step of STEPS) {
      const base = step.route.split("?")[0]!;
      const route = parseRoute(step.route);
      expect(route.page, `${step.id} (${step.route})`).toBe(expected[base]);
      if (base === "#/cases/hargrove-daniel") expect(route).toEqual({ page: "case", caseId: "hargrove-daniel" });
      if (base === "#/petitions/whitfield-dana__c1__expunction") expect(route).toEqual({ page: "petitions", id: "whitfield-dana__c1__expunction" });
    }
  });
});

describe("tour targets", () => {
  const src = join(import.meta.dirname, "..", "src");
  const files: { path: string; text: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(tsx?|css)$/.test(entry.name)) files.push({ path: full, text: readFileSync(full, "utf8") });
    }
  };
  walk(src);

  it("every target appears as data-tour on some element under src/", () => {
    for (const step of STEPS) {
      const needle = `data-tour="${step.target}"`;
      const where = files.filter((f) => f.text.includes(needle)).map((f) => f.path);
      expect(where.length, `no element carries ${needle}`).toBeGreaterThan(0);
    }
  });
});

describe("tour wording", () => {
  it("never says demo", () => {
    const text = JSON.stringify({ STEPS, OFFER }).toLowerCase();
    expect(text).not.toContain("demo");
  });
});

describe("placing the tour card", () => {
  const VW = 1280;
  const VH = 800;
  const CARD_H = 260;

  it("puts the card right of a target with room beside it", () => {
    const p = placeTour({ left: 100, top: 200, width: 400, height: 200 }, VW, VH, CARD_H);
    expect(p.arrow).toBe("left");
    expect(p.card.left).toBeGreaterThan(100 + 400);
    expect(p.spot).toEqual({ left: 92, top: 192, width: 416, height: 216 });
  });

  it("keeps a page-tall, page-wide target's top in view and the card in the bottom-right corner", () => {
    const p = placeTour({ left: 160, top: 90, width: 1100, height: 2400 }, VW, VH, CARD_H);
    expect(p.arrow).toBe("none");
    expect(p.spot.top).toBe(82);
    expect(p.spot.top + p.spot.height).toBeLessThanOrEqual(VH);
    expect(p.card.left + 360).toBeLessThanOrEqual(VW - 12);
    expect(p.card.left).toBeGreaterThan(VW / 2);
    expect(p.card.top + CARD_H).toBeLessThanOrEqual(VH - 12);
  });

  it("scrolls a tall target to its top and a short one to the centre", () => {
    expect(scrollBlockFor(2400, VH)).toBe("start");
    expect(scrollBlockFor(300, VH)).toBe("center");
  });
});
