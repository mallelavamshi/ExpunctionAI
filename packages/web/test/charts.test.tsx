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
