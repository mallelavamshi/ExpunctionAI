/** The Court tracker: one line per approved or filed petition; drafts stay on the Petitions page. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CaseView, Petition } from "../src/api.ts";
import { CourtList, Letters } from "../src/pages/Court.tsx";
import { fmtDay } from "../src/lib.ts";
import { AppContext, type AppState } from "../src/ui.tsx";

const TODAY = "2026-12-17";
const withPetition = (caseId: string, name: string, status: Petition["status"]) =>
  ({
    caseId,
    judgment: { caseId, person: { name } },
    lead: { stage: status === "draft" || status === "ready" ? "drafting" : status, petitions: [{ id: `${caseId}__c1__expunction`, caseId, remedy: "expunction", cite: "art. 55A.053", status, text: "", draftedAt: "2026-12-01T15:00:00.000Z", history: [{ at: "2026-12-01T15:00:00.000Z", status }] }] },
  }) as unknown as CaseView;

const granted = withPetition("doyle-megan", "Megan Doyle", "granted");
(granted as unknown as { lead: { petitions: Petition[] } }).lead.petitions[0]!.history = [
  { at: "2026-12-01T15:00:00.000Z", status: "filed", date: "2026-12-01" },
  { at: "2026-12-15T15:00:00.000Z", status: "granted", date: "2026-12-15" },
  { at: "2026-12-16T15:00:00.000Z", status: "granted", date: "2026-12-16", note: "Sent to Lake Jackson Police Department" },
];
const CASES = [withPetition("whitfield-dana", "Dana Whitfield", "draft"), withPetition("bhatt-anish", "Anish Bhatt", "ready"), withPetition("hargrove-daniel", "Daniel Hargrove", "filed"), granted];
const state = { asOf: TODAY, paused: false, data: { today: TODAY, asOf: TODAY, firm: {}, cases: CASES }, recheck: () => {} } as unknown as AppState;
const render = (node: React.ReactNode) => renderToStaticMarkup(<AppContext.Provider value={state}>{node}</AppContext.Provider>);

describe("the Court tracker", () => {
  it("lists approved and filed petitions one line each, collapsed", () => {
    const html = render(<CourtList />);
    expect(html).toContain("Anish Bhatt");
    expect(html).toContain("Daniel Hargrove");
    expect(html.match(/class="lrow[ "]/g)).toHaveLength(3);
    expect(html).not.toContain("Record the filing");
  });

  it("leaves drafts to the Petitions page and never approves from here", () => {
    const html = render(<CourtList />);
    expect(html).not.toContain("Dana Whitfield");
    expect(html).toContain("1 petition in progress");
    expect(html).not.toContain("Mark ready");
  });

  it("dates a granted order by the grant, not by a letter sent after it", () => {
    const html = render(<CourtList initialOpen="doyle-megan__c1__expunction" />);
    expect(html).toContain(`Granted ${fmtDay("2026-12-15")}.`);
    expect(html).not.toContain(`Granted ${fmtDay("2026-12-16")}.`);
  });

  it("writes a letter on the timeline by its own words, without repeating the decision", () => {
    const html = render(<CourtList initialOpen="doyle-megan__c1__expunction" />).replace(/<!-- -->/g, "");
    expect(html).toContain(`<li>${fmtDay("2026-12-16")} · Sent to Lake Jackson Police Department</li>`);
    expect(html).toContain(`<li>${fmtDay("2026-12-15")} · Granted</li>`);
  });

  it("lists a granted order's letters, each with what is left to do", () => {
    const p = (granted as unknown as { lead: { petitions: Petition[] } }).lead.petitions[0]!;
    const html = render(
      <Letters
        p={p}
        initial={[
          { key: "dps", kind: "agency", title: "Letter to DPS", to: "Texas Department of Public Safety, Crime Records Service", sentOn: "2026-12-16", confirmedOn: "2026-12-28" },
          { key: "arresting_agency", kind: "agency", title: "Letter to LJPD", to: "Lake Jackson Police Department", sentOn: "2026-12-16" },
          { key: "background-check", kind: "background", title: "Letter to a background-check company", to: "a background-check company" },
        ]}
      />,
    );
    expect(html).toContain("2 of 3 sent, 1 confirmed");
    expect(html).toContain(`Confirmed ${fmtDay("2026-12-28")}`);
    expect(html).toMatch(/Lake Jackson Police Department[\s\S]*Mark confirmed/);
    expect(html).toMatch(/a background-check company[\s\S]*Mark sent/);
    expect(html).toContain('href="/api/petitions/doyle-megan__c1__expunction/letters/dps.pdf"');
  });

  it("opens a petition's line to record the filing", () => {
    const html = render(<CourtList initialOpen="bhatt-anish__c1__expunction" />);
    expect(html).toContain("Record the filing");
    expect(html).toContain("Open the petition");
  });
});
