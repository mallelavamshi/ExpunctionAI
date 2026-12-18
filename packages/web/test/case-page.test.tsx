import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CaseView, KeyedFact } from "../src/api.ts";
import { CasePage, saveTypedFact } from "../src/pages/CasePage.tsx";
import { AppContext, type AppState } from "../src/ui.tsx";

const TODAY = "2026-12-17";

const illegible: KeyedFact = {
  key: "warning.pdf#p1/booking_sheet/1/person_name",
  field: "person_name",
  value: "",
  file: "warning.pdf",
  page: 1,
  docType: "booking_sheet",
  quote: "",
  verification: "illegible",
  legibility: "illegible",
  group: 1,
  model: "stub-model",
};

const c = {
  caseId: "okafor-malik",
  readAt: "2026-12-17T10:00:00.000Z",
  files: [{ file: "warning.pdf", pages: 1, scannedPages: [1] }],
  segments: [
    { file: "warning.pdf", docType: "booking_sheet", pages: [1], confidence: 0.9, model: "stub-model", title: "Magistrate's Warning", rotation: 0 },
  ],
  facts: [illegible],
  events: [],
  totals: { ms: 100, calls: 2, tokensIn: 1, tokensOut: 1, models: { "stub-model": 2 }, verification: { verified: 0, needs_confirmation: 0, quote_not_found: 0, value_mismatch: 0, illegible: 1 } },
  judgment: {
    caseId: "okafor-malik",
    asOf: TODAY,
    person: { name: null, dateOfBirth: null },
    arrests: [],
    best: null,
    nextCheckAt: null,
    ignored: 0,
  },
  lead: { stage: "new", firstName: "there", lastName: "", email: "there@client-mail.test", canContact: false, petitions: [] },
  confirmations: {},
  source: "cases",
} as unknown as CaseView;

function state(answer: AppState["answer"], theCase: CaseView = c): AppState {
  return {
    asOf: TODAY,
    route: { page: "case", caseId: c.caseId },
    paused: false,
    data: { today: TODAY, asOf: TODAY, notice: "Screening aid.", cases: [theCase], firm: {} },
    query: "",
    setQuery: () => {},
    startTour: () => {},
    confirmations: {},
    answer,
    recheck: () => {},
  } as unknown as AppState;
}

const text = (html: string) => html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"');

// The shell reads the hash to pick the library tab; there is no browser in the test.
vi.stubGlobal("location", { hash: "#/library" });

describe("the case page shows what the reader saw", () => {
  const html = text(
    renderToStaticMarkup(
      <AppContext.Provider value={state(() => {})}>
        <CasePage caseId={c.caseId} />
      </AppContext.Provider>,
    ),
  );

  it("shows a document's own title with the role it was read as", () => {
    expect(html).toContain("Magistrate's Warning");
    expect(html).toContain("read as an arrest record");
  });

  it("lists an illegible fact under Couldn't read with a page link and an input", () => {
    expect(html).toContain("Couldn't read");
    expect(html).toContain("Name");
    expect(html).toContain("/api/files/okafor-malik/warning.pdf#page=1");
    expect(html).toMatch(/<input[^>]*placeholder="Type the value from the page"/);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Save<\/button>/);
  });
});

describe("a paper Nexus Auto couldn't read", () => {
  it("says so on the paper and asks the lawyer to type what the court needs", () => {
    const unreadCase = {
      ...c,
      files: [...c.files, { file: "cr-43.pdf", pages: 1, scannedPages: [1] }],
      segments: [...c.segments, { file: "cr-43.pdf", docType: "booking_sheet", pages: [1], confidence: 0.9, model: "stub-model", unread: "Nexus Auto gave no usable answer after 2 tries (reply too long)." }],
    };
    const page = text(
      renderToStaticMarkup(
        <AppContext.Provider value={state(() => {}, unreadCase as unknown as CaseView)}>
          <CasePage caseId={c.caseId} />
        </AppContext.Provider>,
      ),
    );
    expect(page).toContain("<b>Not read:</b> Nexus Auto gave no usable answer after 2 tries (reply too long).");
    expect(page).toContain("Open it to check; anything the petition needs from it is left for you to fill.");
  });
});

describe("saving a value read from the original page", () => {
  it("sends a confirmation with the typed value", () => {
    const answer = vi.fn();
    expect(saveTypedFact(answer, c.caseId, illegible.key, " Malik Okafor ")).toBe(true);
    expect(answer).toHaveBeenCalledWith(c.caseId, illegible.key, { value: "Malik Okafor" });
  });

  it("does nothing when the input is blank", () => {
    const answer = vi.fn();
    expect(saveTypedFact(answer, c.caseId, illegible.key, "   ")).toBe(false);
    expect(answer).not.toHaveBeenCalled();
  });
});
