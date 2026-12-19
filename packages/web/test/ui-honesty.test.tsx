import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CaseView, Outreach as OutreachRec } from "../src/api.ts";
import { maskId } from "../server/identity.ts";
import { ClientPanel } from "../src/pages/Outreach.tsx";
import { FactRow } from "../src/pages/CasePage.tsx";
import { Import } from "../src/pages/Import.tsx";
import { Petitions } from "../src/pages/Petitions.tsx";
import { AppContext, type AppState } from "../src/ui.tsx";

const TODAY = "2026-12-17";

type FirmOpts = { readerReady?: boolean; hosted?: boolean; importsLeft?: number; draftsLeft?: number };
const firm = ({ readerReady = true, hosted = false, importsLeft = 3, draftsLeft = 20 }: FirmOpts = {}) => ({
  readerReady,
  hosted,
  limits: { importsLeft, draftsLeft },
  imports: [],
});

const state = (f = firm()): AppState =>
  ({
    asOf: TODAY,
    route: { page: "home" },
    paused: false,
    data: { today: TODAY, asOf: TODAY, firm: f, cases: [] },
    query: "",
    setQuery: () => {},
    startTour: () => {},
    confirmations: {},
    answer: () => {},
    recheck: () => {},
  }) as unknown as AppState;

const o = (over: Partial<OutreachRec> = {}) =>
  ({
    caseId: "adewale-tobi",
    draft: { subject: "A second chance", body: "Hi Tobi, your old case may qualify. {{portal_link}}" },
    checks: [{ id: "signed", ok: true, detail: "signed" }],
    source: "template",
    draftedAt: "2026-12-17T10:00:00.000Z",
    ...over,
  }) as unknown as OutreachRec;

/** Rendered HTML with React's escaped apostrophes decoded, so text can be matched as written. */
const text = (html: string) => html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"');

const outreach = (oRec: OutreachRec, f = firm()) =>
  text(
    renderToStaticMarkup(
      <AppContext.Provider value={state(f)}>
        <ClientPanel
          c={
            {
              caseId: "adewale-tobi",
              judgment: { best: { status: "eligible", eligibleOn: "2024-01-01", remedy: "expunction", chargeId: "c1" }, person: { name: "Tobi Adewale" }, arrests: [] },
              lead: { stage: "drafted", firstName: "Tobi", outreach: oRec },
            } as unknown as CaseView
          }
          template={{
            first: { subject: "A note", body: "Hi {{first_name}}, please confirm it's you: {{portal_link}}" },
            reminder: { subject: "Following up", body: "Hi {{first_name}}: {{portal_link}}" },
            checks: { first: [{ id: "signed", ok: true, detail: "signed" }], reminder: [{ id: "signed", ok: true, detail: "signed" }] },
          }}
        />
      </AppContext.Provider>,
    ),
  );

describe("outreach draft source line", () => {
  it("names the firm's template as the source", () => {
    const html = outreach(o());
    expect(html).toContain("The firm's email template");
  });

  it("says when the email was edited for this one client", () => {
    expect(outreach(o({ source: "edited" }))).toContain("Edited for this client");
  });

  it("never mentions AI drafts, a model or a key", () => {
    for (const f of [firm(), firm({ readerReady: false }), firm({ draftsLeft: 0 })]) {
      const html = outreach(o({ limited: "Today's 20 AI drafts for this workspace are used." }), f);
      expect(html).not.toMatch(/\bAI\b|Nexus|model|tokens/);
    }
  });
});

describe("identity numbers on the case page", () => {
  const ssn = "000-74-8057";
  const fact = {
    key: "ssn",
    field: "ssn",
    value: ssn,
    file: "intake-sheet.pdf",
    page: 1,
    quote: `Social Security No.: ${ssn}`,
    verification: "verified",
  };
  const html = renderToStaticMarkup(
    <AppContext.Provider value={state()}>
      <FactRow caseId="adewale-tobi" fact={fact as never} />
    </AppContext.Provider>,
  );

  it("masks the value to the last four digits", () => {
    expect(html).toContain(maskId(ssn));
    expect(html).not.toContain(ssn);
  });

  it("masks the quote the same way", () => {
    expect(html).toContain(`Social Security No.: ${maskId(ssn)}`);
  });

  it("masks a driver's license number too", () => {
    const dl = "99309842";
    const h = renderToStaticMarkup(
      <AppContext.Provider value={state()}>
        <FactRow caseId="adewale-tobi" fact={{ ...fact, key: "dl", field: "dl_number", value: dl, quote: `Driver's license (Texas): ${dl}` } as never} />
      </AppContext.Provider>,
    );
    expect(h).toContain(maskId(dl));
    expect(h).not.toContain(dl);
  });
});

describe("Import with reading switched on or off", () => {
  it("tells a local user where the reading key goes", () => {
    const html = text(
      renderToStaticMarkup(
        <AppContext.Provider value={state(firm({ readerReady: false, hosted: false }))}>
          <Import />
        </AppContext.Provider>,
      ),
    );
    expect(html).toContain("To read new files, add the reading key to packages/web/.dev.vars as .dev.vars.example shows, then restart pnpm dev.");
    expect(html).not.toMatch(/Nexus/);
  });

  it("tells a hosted visitor reading is switched off", () => {
    const html = text(
      renderToStaticMarkup(
        <AppContext.Provider value={state(firm({ readerReady: false, hosted: true }))}>
          <Import />
        </AppContext.Provider>,
      ),
    );
    expect(html).toContain("Reading new files is switched off on this site right now. Everything already read works as usual.");
    expect(html).not.toMatch(/Nexus/);
  });

  it("shows how many imports are left today when configured", () => {
    const html = text(
      renderToStaticMarkup(
        <AppContext.Provider value={state(firm({ importsLeft: 2 }))}>
          <Import />
        </AppContext.Provider>,
      ),
    );
    expect(html).toContain("2 of 3 imports left today");
  });

  it("shows the reset message when no imports are left", () => {
    const html = text(
      renderToStaticMarkup(
        <AppContext.Provider value={state(firm({ importsLeft: 0 }))}>
          <Import />
        </AppContext.Provider>,
      ),
    );
    expect(html).toContain("Today's imports are used. They reset at midnight US Central time.");
  });
});

describe("petition blanks", () => {
  const petitionText = (extra = "") =>
    `CAUSE NO. [assigned by the district clerk]\nIN THE DISTRICT COURT [court number, assigned at filing]\nPetitioner Kevin Tanaka asks the court.${extra}`;
  const editor = (body: string) => {
    const p = { id: "tanaka-kevin__c1__expunction", caseId: "tanaka-kevin", chargeId: "c1", remedy: "expunction", cite: "art. 55A", forms: ["crt-acr-101", "crt-acr-102"], text: body, draftedAt: TODAY, status: "draft", history: [] };
    const kc = { caseId: "tanaka-kevin", judgment: { person: { name: "Kevin Tanaka" } }, lead: { stage: "paid", petitions: [p] } } as unknown as CaseView;
    const s = state();
    (s.data as unknown as { cases: CaseView[] }).cases = [kc];
    return text(
      renderToStaticMarkup(
        <AppContext.Provider value={s}>
          <Petitions id={p.id} />
        </AppContext.Provider>,
      ),
    );
  };
  const readyButton = (html: string) => html.match(/<button[^>]*>(?:(?!<\/button>).)*Approve for filing/s)?.[0] ?? "";

  it("lists the cover letter to the clerk first among the documents, even before the fields load", () => {
    const html = editor(petitionText());
    expect(html).toContain("Cover letter to the clerk");
    expect(html.indexOf("Cover letter to the clerk")).toBeLessThan(html.indexOf("crt-acr-101"));
  });

  it("can be approved when only the clerk's blanks are left, since the clerk fills them at filing", () => {
    const html = editor(petitionText());
    expect(readyButton(html)).not.toContain("disabled");
    expect(html).toContain("No fields left for you");
    expect(html).toContain("The clerk fills the cause number and court number");
  });

  it("can't be approved while a blank for the lawyer is left, and offers the attestation that clears it", () => {
    const html = editor(petitionText("\n[lawyer to confirm against the client's full criminal history]"));
    expect(readyButton(html)).toContain("disabled");
    expect(readyButton(html)).toContain("Fill every field for you first");
    expect(html).toContain("1 field for you");
    expect(html).toContain("I checked it");
  });

  it("shows the filled forms in the page, with Open and Download links", () => {
    const html = editor(petitionText());
    expect(html).toMatch(/<iframe[^>]+src="\/api\/petitions\/tanaka-kevin__c1__expunction\/packet\.pdf/);
    expect(html).toMatch(/<a[^>]+target="_blank"[^>]*>.*Open/s);
    expect(html).toMatch(/<a[^>]+download="tanaka-kevin__c1__expunction\.pdf"[^>]*>.*Download/s);
  });
});
