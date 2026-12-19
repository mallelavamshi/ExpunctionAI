/** Starting over is for a visitor's copy of the sample firm, and lives in Firm settings, not on every page. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FirmSettings } from "../src/pages/FirmSettings.tsx";
import { AppContext, Top, type AppState } from "../src/ui.tsx";
import { browser, setup } from "./helpers.ts";

const TODAY = "2026-12-17";
// The sub-navigation reads the hash; there is no browser in the test.
vi.stubGlobal("location", { hash: "#/firm-settings" });
const state = (visitorCopy: boolean) =>
  ({
    asOf: TODAY,
    route: { page: "firm-settings" },
    paused: false,
    query: "",
    setQuery: () => {},
    startTour: () => {},
    recheck: () => {},
    data: { today: TODAY, asOf: TODAY, cases: [], firm: { hosted: true, visitorCopy, workspace: visitorCopy ? "private" : "base", directory: { barNumber: "99000417", agencies: {} } } },
  }) as unknown as AppState;
const render = (visitorCopy: boolean, node: React.ReactNode) => renderToStaticMarkup(<AppContext.Provider value={state(visitorCopy)}>{node}</AppContext.Provider>);

describe("starting over", () => {
  it("isn't offered in the top bar of every page", () => {
    expect(render(true, <Top title="Home" />)).not.toContain("Reset workspace");
  });

  it("sits in Firm settings under Sample firm on a visitor's copy", () => {
    const html = render(true, <FirmSettings />);
    expect(html).toContain("<h2>Sample firm</h2>");
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Start over/s);
  });

  it("isn't there for a firm's own workspace", () => {
    const html = render(false, <FirmSettings />);
    expect(html).not.toContain("<h2>Sample firm</h2>");
    expect(html).not.toContain("Start over");
  });

  it("is a visitor's copy when the browser works in its own workspace", async () => {
    const firm = (await browser(await setup()).check()).firm as { visitorCopy?: boolean };
    expect(firm.visitorCopy).toBe(true);
  });
});
