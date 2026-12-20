import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StepChart } from "../src/charts.tsx";

const who = (name: string) => [{ name, eligibleOn: "2027-01-06", review: false }];
const fills = (html: string) => (html.match(/opacity="0.12"/g) ?? []).length;

describe("90-day chart", () => {
  it("draws no filled area when the axis does not start at zero", () => {
    const html = renderToStaticMarkup(<StepChart asOf="2026-12-16" days={90} steps={[{ day: 0, value: 10, who: [] }, { day: 21, value: 13, who: who("Kofi") }]} />);
    expect(fills(html)).toBe(0);
  });

  it("fills the area when the axis starts at zero", () => {
    const html = renderToStaticMarkup(<StepChart asOf="2026-12-16" days={90} steps={[{ day: 0, value: 0, who: [] }, { day: 21, value: 2, who: who("Kofi") }]} />);
    expect(fills(html)).toBe(1);
  });
});

describe("name labels on the 90-day chart", () => {
  it("never overlap, even when clients become eligible days apart", async () => {
    const { placeLabels } = await import("../src/charts.tsx");
    const points = [0, 1, 2, 3, 4, 5].map((i) => ({ x: 100 + i * 12, y: 180 - i * 18, width: 110 }));
    const boxes = placeLabels(points, { left: 44, right: 600, top: 0, bottom: 196 }).filter((b) => b !== null);
    expect(boxes.length).toBeGreaterThan(0);
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1)) {
        const apart = a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;
        expect(apart).toBe(true);
      }
  });

  it("puts a lone label above and to the right of its point", async () => {
    const { placeLabels } = await import("../src/charts.tsx");
    const [box] = placeLabels([{ x: 200, y: 120, width: 80 }], { left: 44, right: 600, top: 0, bottom: 196 });
    expect(box).toMatchObject({ x0: 208, anchor: "start" });
    expect(box!.y1).toBeLessThanOrEqual(120);
  });
});

describe("name labels and the line", () => {
  it("keep off the line and its points", async () => {
    const { placeLabels } = await import("../src/charts.tsx");
    // A step up 10 px to the right of the point would run through an above-right label.
    const line = [{ x0: 200, x1: 212, y0: 119, y1: 121 }, { x0: 211, x1: 213, y0: 90, y1: 121 }];
    const [box] = placeLabels([{ x: 200, y: 120, width: 80 }], { left: 44, right: 600, top: 0, bottom: 196 }, line);
    for (const o of line) expect(box!.x1 <= o.x0 || o.x1 <= box!.x0 || box!.y1 <= o.y0 || o.y1 <= box!.y0).toBe(true);
  });
});

describe("crowded name labels", () => {
  it("label every client on the sample firm's 90 days, where clients become eligible days apart", () => {
    const names = ["Priya Raman", "Alexis Cantu", "Dev Mehta", "Trevor Broussard", "Blake Sorensen", "Vivian Tran", "Veronica Pacheco", "Kofi Mensah"];
    const days = [1, 5, 12, 23, 35, 55, 59, 65];
    const steps = [{ day: 0, value: 31, who: [] as ReturnType<typeof who> }, ...days.map((day, i) => ({ day, value: 32 + i, who: who(names[i]!) }))];
    const html = renderToStaticMarkup(<StepChart asOf="2026-12-17" days={90} steps={steps} />);
    for (const n of names) expect(html).toContain(`>${n}</text>`);
  });
});
