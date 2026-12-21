import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PublicStats } from "../server/api.ts";
import { hero, Landing } from "../src/landing/Landing.tsx";
import { searchTexts } from "../src/landing/format.ts";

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
    expect(html).toContain("about 5 seconds");
  });

  it("links to the dashboard", () => {
    expect(html).toContain('href="/app/"');
    expect(html).toContain("Open the dashboard");
  });

  it("shows the hero file's read time from the reader's log", () => {
    expect(html).toContain(`Read in ${hero.seconds} seconds`);
  });

  it("names no AI vendor, model or step count", () => {
    expect(html).not.toMatch(/Nexus|Fireworks|deepseek|glm|open models|AI step|closed model/i);
  });

  it("never says demo", () => {
    expect(html).not.toMatch(/demo/i);
  });

  it("does not claim nothing reaches a client without the lawyer", () => {
    expect(html).not.toContain("Nothing reaches a client without you");
    expect(html).toContain("Nothing goes out unchecked");
  });
});

describe("the landing page's message", () => {
  const html = renderToStaticMarkup(<Landing stats={STATS} />);
  const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");

  it("names no state or city, on the page or in its title and description", () => {
    expect(html).not.toMatch(/Texas|Houston|Tex\./);
    expect(index).not.toMatch(/Texas|Houston/);
  });

  it("leads with the first move the platform makes for the firm", () => {
    const h1 = html.match(/<h1>(.*?)<\/h1>/)?.[1] ?? "";
    expect(h1).toContain("first move");
    expect(html).toContain("For law firms");
  });

  it("shows the lawyer and the client, every photo described", () => {
    const imgs = html.match(/<img [^>]*>/g) ?? [];
    expect(imgs.length).toBeGreaterThanOrEqual(4);
    for (const img of imgs) expect(img).toMatch(/alt="[^"]{12,}"/);
    expect(html).toContain("A defense lawyer at her desk shows a former client a court form");
    expect(html).toContain("A man in his kitchen reads a letter, smiling with relief");
  });

  it("tells the pitch: the stalemate, both words for the remedy, outreach in the attorney's name", () => {
    const text = html.replace(/&#x27;/g, "'");
    expect(text).toContain("Clients don't know to ask. Attorneys don't want to sell.");
    expect(text).toMatch(/expunction \(expungement\)/);
    expect(text).toContain("in your name");
    expect(text).toContain("Clear records without cold calls.");
  });

  it("says the photos are illustrations", () => {
    expect(html).toContain("the photos are illustrations");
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

  it("shows the judgment's own page, not a retyped copy", () => {
    expect(html).toMatch(/<img[^>]+src="[^"]*judgment-of-acquittal[^"]*"/);
  });

  it("marks where the reader found each fact it shows, on the page itself", () => {
    const shown = ["person_name", "offense", "disposition", "disposition_date"];
    const boxes = hero.marks.filter((m) => shown.includes(m.field)).reduce((n, m) => n + m.rects.length, 0);
    expect(boxes).toBeGreaterThanOrEqual(4);
    expect(html.match(/class="hl"/g)?.length).toBe(boxes);
  });

  it("says what is left when the file needs a lawyer to confirm facts", () => {
    if (hero.result.status !== "confirm_facts") return;
    const n = hero.result.unconfirmed;
    expect(html).toContain(`Eligible once ${n === 1 ? "1 fact is" : `${n} facts are`} confirmed`);
  });
});

describe("searchTexts", () => {
  it("looks for the whole quote, then the part after its label, then the value", () => {
    expect(searchTexts("Charged Offense: ASSAULT CAUSES BODILY INJURY", "ASSAULT CAUSES BODILY INJURY")).toEqual(["Charged Offense: ASSAULT CAUSES BODILY INJURY", "ASSAULT CAUSES BODILY INJURY"]);
    expect(searchTexts("Date Judgment Entered: 05/10/2016", "2016-05-10")).toEqual(["Date Judgment Entered: 05/10/2016", "05/10/2016", "2016-05-10"]);
    expect(searchTexts("MARCUS BELL", "Marcus Bell")).toEqual(["MARCUS BELL", "Marcus Bell"]);
  });
});

