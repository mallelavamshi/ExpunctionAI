/** Leads: the shared funnel on top, then one tile per stage; a tile opens its clients as a scrolling list. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CaseView } from "../src/api.ts";
import { LeadsBoard } from "../src/pages/Leads.tsx";
import { AppContext, type AppState } from "../src/ui.tsx";

const TODAY = "2026-12-17";
const client = (caseId: string, name: string, stage: string) =>
  ({
    caseId,
    judgment: { caseId, asOf: TODAY, person: { name }, arrests: [], best: null },
    lead: { stage, canContact: true, firstName: name.split(" ")[0], petitions: [], outreach: { sentAt: "2026-12-10T15:00:00.000Z" } },
  }) as unknown as CaseView;

const CASES = [client("adewale-tobi", "Tobi Adewale", "contacted"), client("brandt-erik", "Erik Brandt", "contacted"), client("bhatt-anish", "Anish Bhatt", "paid"), client("hargrove-daniel", "Daniel Hargrove", "granted")];
const state = { asOf: TODAY, paused: false, data: { today: TODAY, asOf: TODAY, firm: { fee: 1500 }, cases: CASES }, recheck: () => {} } as unknown as AppState;
const render = (node: React.ReactNode) => renderToStaticMarkup(<AppContext.Provider value={state}>{node}</AppContext.Provider>);
/** The inside of the one element of this kind whose text holds the label. */
const piece = (html: string, re: RegExp, label: string) => [...html.matchAll(re)].map((m) => m[1]!).find((x) => x.includes(`>${label}<`)) ?? "";
const tile = (html: string, label: string) => piece(html, /<button[^>]*class="stage-tile[^"]*"[^>]*>(.*?)<\/button>/gs, label);
const funnelRow = (html: string, label: string) => piece(html, /<a[^>]*class="funnel-row"[^>]*>(.*?)<\/a>/gs, label);

describe("the Leads board", () => {
  it("shows each stage with its count and no client names until a stage is opened", () => {
    const html = render(<LeadsBoard />);
    expect(tile(html, "Emailed")).toContain(">2<");
    expect(tile(html, "Paid")).toContain(">1<");
    expect(tile(html, "Decided")).toContain(">1<");
    for (const name of ["Tobi Adewale", "Erik Brandt", "Anish Bhatt", "Daniel Hargrove"]) expect(html).not.toContain(name);
  });

  it("opens one stage's clients as a list", () => {
    const html = render(<LeadsBoard initialStage="contacted" />);
    expect(html).toContain('class="stage-list');
    expect(html).toContain("Tobi Adewale");
    expect(html).toContain("Erik Brandt");
    expect(html).not.toContain("Anish Bhatt");
    expect(html).toMatch(/aria-expanded="true"[^>]*>(?:(?!<\/button>).)*Emailed/s);
  });

  it("caps the open list's height so a long stage scrolls", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
    expect(css).toMatch(/\.stage-list\s*\{[^}]*max-height:[^}]*overflow-y:\s*auto/);
  });

  it("puts the same funnel numbers on top as Home", () => {
    const html = render(<LeadsBoard />);
    expect(html).toContain("From file to order");
    expect(funnelRow(html, "Emailed")).toContain(">4<");
    expect(funnelRow(html, "Paid")).toContain(">2<");
  });
});
