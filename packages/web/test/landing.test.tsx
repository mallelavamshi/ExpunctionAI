import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PublicStats } from "../server/api.ts";
import { hero, Landing } from "../src/landing/Landing.tsx";
import { modelLabel, quoteRegex } from "../src/landing/format.ts";

const STATS: PublicStats = {
  firm: { name: "Quintavalle Defense", city: "Houston" },
  asOf: "2026-12-17",
  clients: 45,
  eligibleNow: 18,
  waiting: 9,
  upcoming: ["2026-12-30", "2027-01-06", "2027-02-21", "2027-03-05"],
  unread: 8,
  contacted: 21,
  saidYes: 9,
  paid: 7,
  filed: 6,
  granted: 4,
  feesCollected: 8400,
  ai: {
    steps: 88,
    models: [
      { model: "deepseek-v4p1-flash-1214-ultrafast", calls: 78 },
      { model: "glm-5-flash", calls: 7 },
      { model: "glm-5p3", calls: 3 },
    ],
    medianReadSeconds: 5.2,
  },
};

describe("the landing page with live numbers", () => {
  const html = renderToStaticMarkup(<Landing stats={STATS} />);

  it("shows the sample firm's numbers from stats", () => {
    expect(html).toContain("45 former clients");
    expect(html).toContain("18 can file today");
    expect(html).toContain("4 more qualify");
    expect(html).toContain("8 more clients are waiting in Import");
    expect(html).toContain("88 of 88 AI steps");
    expect(html).toContain("about 5 seconds");
  });

  it("links to the dashboard", () => {
    expect(html).toContain('href="/app/"');
    expect(html).toContain("Open the dashboard");
  });

  it("shows the hero file's read time from the reader's log", () => {
    expect(html).toContain(`Read by Nexus Auto in ${hero.seconds} seconds`);
  });

  it("never says demo", () => {
    expect(html).not.toMatch(/demo/i);
  });

  it("does not claim nothing reaches a client without the lawyer", () => {
    expect(html).not.toContain("Nothing reaches a client without you");
    expect(html).toContain("Nothing goes out unchecked");
  });
});

describe("the landing page before the numbers load", () => {
  const html = renderToStaticMarkup(<Landing stats={null} />);

  it("renders and still links to the dashboard", () => {
    expect(html).toContain("Open the dashboard");
  });

  it("prints no missing values", () => {
    for (const bad of ["undefined", "NaN", "null"]) expect(html).not.toContain(bad);
  });
});

describe("the court paper", () => {
  const html = renderToStaticMarkup(<Landing stats={STATS} />);

  it("wraps every hero quote that occurs in the judgment in a mark", () => {
    let marked = 0;
    for (const fact of hero.facts) {
      if (!quoteRegex(fact.quote).test(hero.text)) continue;
      marked++;
      expect(html).toContain(`>${fact.quote}</mark>`);
    }
    expect(marked).toBeGreaterThan(0);
  });
});

describe("modelLabel", () => {
  it("turns Fireworks model ids into readable names", () => {
    expect(modelLabel("deepseek-v4p1-flash-1214-ultrafast")).toBe("DeepSeek V4.1 Flash, ultra-fast");
    expect(modelLabel("glm-5p3")).toBe("GLM 5.3");
    expect(modelLabel("glm-5-flash")).toBe("GLM 5 Flash");
    expect(modelLabel("qwen3-coder-480b")).toBe("Qwen3 Coder 480B");
    expect(modelLabel("kimi-k2")).toBe("Kimi K2");
  });
});

describe("the open-models line", () => {
  it("counts only the calls that ran on open models", () => {
    const mixed: PublicStats = {
      ...STATS,
      ai: {
        steps: 10,
        models: [
          { model: "claude-opus-5-5", calls: 2 },
          { model: "deepseek-v4p1-flash-1214-ultrafast", calls: 8 },
        ],
        medianReadSeconds: 5,
      },
    };
    const html = renderToStaticMarkup(<Landing stats={mixed} />);
    expect(html).toContain("8 of 10");
  });
});
