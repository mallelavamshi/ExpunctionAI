/** The Court tracker: one line per approved or filed petition; drafts stay on the Petitions page. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CaseView, Petition } from "../src/api.ts";
import { CourtList } from "../src/pages/Court.tsx";
import { AppContext, type AppState } from "../src/ui.tsx";

const TODAY = "2026-12-17";
const withPetition = (caseId: string, name: string, status: Petition["status"]) =>
  ({
    caseId,
    judgment: { caseId, person: { name } },
    lead: { stage: status === "draft" || status === "ready" ? "drafting" : status, petitions: [{ id: `${caseId}__c1__expunction`, caseId, remedy: "expunction", cite: "art. 55A.053", status, text: "", draftedAt: "2026-12-01T15:00:00.000Z", history: [{ at: "2026-12-01T15:00:00.000Z", status }] }] },
  }) as unknown as CaseView;

const CASES = [withPetition("whitfield-dana", "Dana Whitfield", "draft"), withPetition("bhatt-anish", "Anish Bhatt", "ready"), withPetition("hargrove-daniel", "Daniel Hargrove", "filed")];
const state = { asOf: TODAY, paused: false, data: { today: TODAY, asOf: TODAY, firm: {}, cases: CASES }, recheck: () => {} } as unknown as AppState;
const render = (node: React.ReactNode) => renderToStaticMarkup(<AppContext.Provider value={state}>{node}</AppContext.Provider>);

describe("the Court tracker", () => {
  it("lists approved and filed petitions one line each, collapsed", () => {
    const html = render(<CourtList />);
    expect(html).toContain("Anish Bhatt");
    expect(html).toContain("Daniel Hargrove");
    expect(html.match(/class="lrow[ "]/g)).toHaveLength(2);
    expect(html).not.toContain("Record the filing");
  });

  it("leaves drafts to the Petitions page and never approves from here", () => {
    const html = render(<CourtList />);
    expect(html).not.toContain("Dana Whitfield");
    expect(html).toContain("1 petition in progress");
    expect(html).not.toContain("Mark ready");
  });

  it("opens a petition's line to record the filing", () => {
    const html = render(<CourtList initialOpen="bhatt-anish__c1__expunction" />);
    expect(html).toContain("Record the filing");
    expect(html).toContain("Open the petition");
  });
});
