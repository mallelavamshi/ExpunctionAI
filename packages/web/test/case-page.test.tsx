import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CaseView, KeyedFact } from "../src/api.ts";
import { CasePage, RecordPayment, saveTypedFact, topAction } from "../src/pages/CasePage.tsx";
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

// ---------- the charges, each with its own documents ----------

const fact = (file: string, quote: string, field = "case_disposition") => ({ key: `${file}#p1/${field}`, field, value: quote, file, page: 1, quote, verification: "verified" });
const finding = (status: string, eligibleOn: string | null = "2024-01-01") => ({
  remedy: "expunction",
  status,
  eligibleOn,
  rule: { cite: "Tex. Code Crim. Proc. art. 55A.053", title: "Dismissed charge" },
  why: [],
  unconfirmed: [],
  review: [],
  missing: [],
  confirm: [],
  facts: [],
});
const charge = (id: string, offense: string, files: string[], status = "eligible") => ({
  id,
  offense,
  level: "MB",
  ended: "dismissed",
  endedOn: "2022-03-01",
  causeNumber: `CR-${id}`,
  court: null,
  county: null,
  statute: null,
  offenseDate: null,
  files,
  findings: [finding(status)],
});

function multi(stage: string, opts: { status?: string; eligibleOn?: string; paid?: boolean; petition?: string } = {}): CaseView {
  const status = opts.status ?? "eligible";
  const eligibleOn = opts.eligibleOn ?? "2024-01-01";
  return {
    caseId: "vasquez-mariela",
    readAt: "2026-12-17T10:00:00.000Z",
    files: [
      { file: "dismissal-order.pdf", pages: 1, scannedPages: [] },
      { file: "booking.pdf", pages: 2, scannedPages: [] },
      { file: "judgment.pdf", pages: 1, scannedPages: [] },
    ],
    segments: [
      { file: "dismissal-order.pdf", docType: "dismissal_order", pages: [1], confidence: 0.95, title: "Order of Dismissal" },
      { file: "booking.pdf", docType: "booking_sheet", pages: [1, 2], confidence: 0.9, title: "Booking Sheet" },
      { file: "judgment.pdf", docType: "judgment", pages: [1], confidence: 0.9, title: "Judgment of Acquittal" },
    ],
    facts: [fact("dismissal-order.pdf", "the case is hereby DISMISSED"), fact("booking.pdf", "BOOKED 03/02/2021", "arrest_date"), fact("judgment.pdf", "found NOT GUILTY")],
    events: [],
    totals: { ms: 5200, verification: { verified: 3, needs_confirmation: 0, quote_not_found: 0, value_mismatch: 0, illegible: 0 } },
    judgment: {
      caseId: "vasquez-mariela",
      asOf: TODAY,
      person: { name: "Mariela Vasquez", dateOfBirth: "1990-05-01" },
      arrests: [
        { id: "a1", arrestDate: "2021-03-02", agency: null, charges: [charge("c1", "Theft of property", ["dismissal-order.pdf", "booking.pdf"], status), charge("c2", "Criminal mischief", ["booking.pdf"], "not_eligible")] },
        { id: "a2", arrestDate: "2023-06-10", agency: null, charges: [charge("c3", "Possession of marijuana", ["judgment.pdf"])] },
      ],
      best: { chargeId: "c1", remedy: "expunction", status, eligibleOn, label: "" },
      nextCheckAt: null,
      ignored: 0,
    },
    lead: {
      stage,
      firstName: "Mariela",
      lastName: "Vasquez",
      email: "mariela@client-mail.test",
      canContact: status === "eligible" || status === "waiting",
      petitions: opts.petition ? [{ id: "vasquez-mariela__c1__expunction", status: opts.petition, history: [] }] : [],
      ...(opts.paid ? { payment: { caseId: "vasquez-mariela", amount: 1500, method: "check", at: "2026-12-14T15:00:00.000Z" } } : {}),
    },
    confirmations: {},
    source: "cases",
  } as unknown as CaseView;
}

const page = (theCase: CaseView, props: { initialCharge?: string; initialDoc?: string } = {}) =>
  text(
    renderToStaticMarkup(
      <AppContext.Provider value={state(() => {}, theCase)}>
        <CasePage caseId={theCase.caseId} {...props} />
      </AppContext.Provider>,
    ),
  );
const docRows = (html: string) => [...html.matchAll(/data-doc="([^"]+)"/g)].map((m) => m[1]);

describe("the case page lists the client's charges", () => {
  it("shows each charge with its result and no documents until one is picked", () => {
    const html = page(multi("new"));
    for (const o of ["Theft of property", "Criminal mischief", "Possession of marijuana"]) expect(html).toContain(o);
    const rows = html.split('class="charge-row').slice(1);
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(r).toMatch(/class="pill tone-/);
    expect(docRows(html)).toEqual([]);
  });

  it("lists exactly the picked charge's own documents", () => {
    expect(docRows(page(multi("new"), { initialCharge: "c1" }))).toEqual(["dismissal-order.pdf", "booking.pdf"]);
    expect(docRows(page(multi("new"), { initialCharge: "c3" }))).toEqual(["judgment.pdf"]);
  });

  it("shows a document's facts once its row is opened", () => {
    expect(page(multi("new"), { initialCharge: "c1" })).not.toContain("BOOKED 03/02/2021");
    expect(page(multi("new"), { initialCharge: "c1", initialDoc: "booking.pdf" })).toContain("BOOKED 03/02/2021");
  });
});

describe("the case page's next step follows the client's stage", () => {
  it("names the one thing to do now", () => {
    expect(topAction(multi("new"))?.label).toBe("Contact");
    expect(topAction(multi("new", { status: "waiting", eligibleOn: "2027-02-14" }))?.label).toBe("Scheduled for February 14, 2027");
    expect(topAction(multi("contacted"))?.label).toBe("Waiting for the client");
    expect(topAction(multi("said_yes"))?.label).toBe("Record payment");
    expect(topAction(multi("paid", { paid: true }))?.label).toBe("Start drafting");
    expect(topAction(multi("drafting", { paid: true, petition: "draft" }))?.label).toBe("Open draft");
    expect(topAction(multi("new", { status: "not_eligible" }))).toBeNull();
  });

  it("tells a client who paid but qualifies later when drafting opens, without promising an email", () => {
    const html = text(page(multi("paid", { paid: true, status: "waiting", eligibleOn: "2027-02-14" })));
    expect(topAction(multi("paid", { paid: true, status: "waiting", eligibleOn: "2027-02-14" }))?.label).toBe("Drafting opens February 14, 2027");
    expect(html).not.toContain("emailed once they qualify");
  });

  it("sends Contact to that client's email on the Outreach page", () => {
    expect(topAction(multi("new"))).toMatchObject({ href: "#/outreach?tab=ready&open=vasquez-mariela" });
  });

  it("records a check, cash or a waiver, with a note, from a dialog", () => {
    const html = text(
      renderToStaticMarkup(
        <AppContext.Provider value={state(() => {}, multi("said_yes"))}>
          <RecordPayment c={multi("said_yes")} onClose={() => {}} />
        </AppContext.Provider>,
      ),
    );
    expect(html).toContain('role="dialog"');
    for (const v of ["check", "cash", "waived"]) expect(html).toMatch(new RegExp(`<input[^>]*type="radio"[^>]*value="${v}"`));
    expect(html).toMatch(/<input[^>]*aria-label="Note"/);
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Record payment/s);
  });
});
