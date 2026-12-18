import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CaseView, Outreach as OutreachRec } from "../src/api.ts";
import { maskId } from "../server/identity.ts";
import { DraftEditor } from "../src/pages/Outreach.tsx";
import { FactRow } from "../src/pages/CasePage.tsx";
import { Import } from "../src/pages/Import.tsx";
import { Petitions } from "../src/pages/Petitions.tsx";
import { AppContext, type AppState } from "../src/ui.tsx";

const TODAY = "2026-12-17";

type FirmOpts = { nexusConfigured?: boolean; hosted?: boolean; importsLeft?: number; draftsLeft?: number };
const firm = ({ nexusConfigured = true, hosted = false, importsLeft = 3, draftsLeft = 20 }: FirmOpts = {}) => ({
  nexusConfigured,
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

const c = { caseId: "adewale-tobi", lead: { stage: "drafted" } } as unknown as CaseView;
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
        <DraftEditor c={c} o={oRec} event={undefined} busy={null} run={async () => {}} redraft={async () => {}} />
      </AppContext.Provider>,
    ),
  );

describe("outreach draft source line", () => {
  const reset = "Today's 20 AI drafts for this workspace are used. They reset at midnight US Central time.";

  it("shows the budget message when the template was used because today's AI drafts are gone", () => {
    const html = outreach(o({ limited: reset }), firm({ draftsLeft: 0 }));
    expect(html).toContain(`Template: ${reset}`);
    expect(html).not.toContain("failed a check");
    expect(html).toContain("AI drafts for this workspace are used");
  });

  it("says no key is set when there is no Nexus key", () => {
    const html = outreach(o(), firm({ nexusConfigured: false }));
    expect(html).toContain("Template: no Nexus key is set, so no AI draft was made.");
    expect(html).not.toContain("failed a check");
  });

  it("still says the AI drafts failed a check when a key is set and the budget is not used", () => {
    const html = outreach(o(), firm({ draftsLeft: 12 }));
    expect(html).toContain("Fixed template (the AI drafts failed a check)");
  });

  it("shows how many AI drafts are left today next to New draft", () => {
    const html = outreach(o({ source: "ai", model: "glm-5" }), firm({ draftsLeft: 7 }));
    expect(html).toContain("7 AI drafts left today");
  });

  it("shows the reset message when no AI drafts are left", () => {
    const html = outreach(o({ source: "ai", model: "glm-5" }), firm({ draftsLeft: 0 }));
    expect(html).toContain("Today's AI drafts are used. They reset at midnight US Central time.");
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

describe("Import with and without a Nexus key", () => {
  it("tells a local user where to put the key", () => {
    const html = text(
      renderToStaticMarkup(
        <AppContext.Provider value={state(firm({ nexusConfigured: false, hosted: false }))}>
          <Import />
        </AppContext.Provider>,
      ),
    );
    expect(html).toContain("To read new files, put your Nexus key in packages/web/.dev.vars as NEXUS_API_KEY (see .dev.vars.example), then restart pnpm dev.");
  });

  it("tells a hosted visitor the site's key is not set", () => {
    const html = text(
      renderToStaticMarkup(
        <AppContext.Provider value={state(firm({ nexusConfigured: false, hosted: true }))}>
          <Import />
        </AppContext.Provider>,
      ),
    );
    expect(html).toContain("Reading new files needs the site's Nexus key, which isn't set right now. Everything already read works as usual.");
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
    const p = { id: "tanaka-kevin__c1__expunction", caseId: "tanaka-kevin", chargeId: "c1", remedy: "expunction", cite: "art. 55A", text: body, draftedAt: TODAY, status: "draft", history: [] };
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
  const readyButton = (html: string) => html.match(/<button[^>]*>(?:(?!<\/button>).)*Mark ready to file/s)?.[0] ?? "";

  it("can be marked ready when only the clerk's blanks are left, since the clerk fills them at filing", () => {
    const html = editor(petitionText());
    expect(readyButton(html)).not.toContain("disabled");
    expect(html).toContain("No fields left for you · The clerk fills: cause number, court number");
  });

  it("can't be marked ready while a blank for the lawyer is left, and offers the attestation that clears it", () => {
    const html = editor(petitionText("\n[lawyer to confirm against the client's full criminal history]"));
    expect(readyButton(html)).toContain("disabled");
    expect(readyButton(html)).toContain("Fill every [blank] first");
    expect(html).toContain("1 field for you");
    expect(html).toContain("I checked the criminal history");
  });

  it("shows the filled forms in the page, with Open and Download links", () => {
    const html = editor(petitionText());
    expect(html).toMatch(/<iframe[^>]+src="\/api\/petitions\/tanaka-kevin__c1__expunction\/packet\.pdf/);
    expect(html).toMatch(/<a[^>]+target="_blank"[^>]*>.*Open/s);
    expect(html).toMatch(/<a[^>]+download="tanaka-kevin__c1__expunction\.pdf"[^>]*>.*Download/s);
  });
});
