/** The Outreach page: a collapsed list per tab, one open client at a time, and bulk sends that name who gets them. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CaseView, OutreachTemplateView } from "../src/api.ts";
import { bulkConfirmText, OutreachBoard, outreachTabs, sendBulk } from "../src/pages/Outreach.tsx";
import { AppContext, nextSelection, type AppState } from "../src/ui.tsx";

const TODAY = "2026-12-17";

type Over = { status?: string; eligibleOn?: string | null; sentAt?: string; openedAt?: string; reminders?: { at: string }[] };
function client(caseId: string, name: string, over: Over = {}): CaseView {
  const [first, last] = name.split(" ");
  const status = over.status ?? "eligible";
  return {
    caseId,
    judgment: {
      caseId,
      asOf: TODAY,
      person: { name, dateOfBirth: null },
      arrests: [],
      best: { chargeId: "c1", remedy: "expunction", status, eligibleOn: over.eligibleOn ?? "2024-01-01", label: "" },
      nextCheckAt: null,
      ignored: 0,
    },
    lead: {
      stage: over.sentAt ? "contacted" : "new",
      firstName: first,
      lastName: last,
      email: `${first}.${last}@client-mail.test`.toLowerCase(),
      canContact: status === "eligible" || status === "waiting",
      petitions: [],
      ...(over.sentAt
        ? { outreach: { caseId, draft: { subject: "s", body: "b" }, checks: [], source: "template", draftedAt: over.sentAt, sentAt: over.sentAt, token: "tok_abcdefgh", reminders: over.reminders ?? [] } }
        : {}),
      ...(over.openedAt ? { portal: { token: "tok_abcdefgh", caseId, openedAt: over.openedAt } } : {}),
    },
    confirmations: {},
    source: "cases",
  } as unknown as CaseView;
}

const TEMPLATE: OutreachTemplateView = {
  first: { subject: "A note from the firm", body: "Hi {{first_name}},\n\nPlease confirm it's you: {{portal_link}}\n\nAna" },
  reminder: { subject: "Following up", body: "Hi {{first_name}},\n\nJust following up: {{portal_link}}\n\nAna" },
  checks: { first: [{ id: "signed", ok: true, detail: "signed" }], reminder: [{ id: "signed", ok: true, detail: "signed" }] },
};

const anish = client("bhatt-anish", "Anish Bhatt");
const tobi = client("adewale-tobi", "Tobi Adewale");
const rhea = client("castillo-rhea", "Rhea Castillo");
const veronica = client("pacheco-veronica", "Veronica Pacheco", { status: "waiting", eligibleOn: "2027-02-14" });
const dev = client("mehta-dev", "Dev Mehta", { status: "waiting", eligibleOn: "2026-12-29" });
const tara = client("grissom-tara", "Tara Grissom", { status: "not_eligible", eligibleOn: null });
const naomi = client("fletcher-naomi", "Naomi Fletcher", { sentAt: "2026-12-10T15:00:00.000Z" });
const gabriel = client("mendoza-gabriel", "Gabriel Mendoza", { sentAt: "2026-12-15T15:00:00.000Z" });
const ALL = [anish, tobi, rhea, veronica, dev, tara, naomi, gabriel];

const state = (cases: CaseView[]): AppState =>
  ({
    asOf: TODAY,
    route: { page: "outreach" },
    paused: false,
    data: { today: TODAY, asOf: TODAY, firm: { messages: [], aiEvents: [] }, cases },
    query: "",
    setQuery: () => {},
    startTour: () => {},
    confirmations: {},
    answer: () => {},
    recheck: () => {},
  }) as unknown as AppState;

const render = (props: Partial<Parameters<typeof OutreachBoard>[0]> = {}) =>
  renderToStaticMarkup(
    <AppContext.Provider value={state(ALL)}>
      <OutreachBoard cases={ALL} template={TEMPLATE} {...props} />
    </AppContext.Provider>,
  ).replaceAll("&#x27;", "'");

describe("the Outreach tabs", () => {
  const tabs = outreachTabs(ALL, TODAY);

  it("puts clients who qualify today in Ready, later ones in Scheduled, the rest in Not ready", () => {
    expect(tabs.ready.map((c) => c.caseId)).toEqual(["bhatt-anish", "adewale-tobi", "castillo-rhea"]);
    expect(tabs.notready.map((c) => c.caseId)).toEqual(["grissom-tara"]);
  });

  it("lists Scheduled soonest first", () => {
    expect(tabs.scheduled.map((c) => c.caseId)).toEqual(["mehta-dev", "pacheco-veronica"]);
  });

  it("keeps a client who already paid out of Ready to contact and Follow-up due", () => {
    const paid = (c: CaseView) => ({ ...c, lead: { ...c.lead, stage: "paid", payment: { id: "pay_1", caseId: c.caseId, amount: 1500, at: "2026-12-12T15:00:00.000Z", method: "check" } } }) as unknown as CaseView;
    const walkIn = paid(client("ibarra-noemi", "Noemi Ibarra"));
    const emailedThenPaid = paid(client("doyle-megan", "Megan Doyle", { sentAt: "2026-12-01T15:00:00.000Z" }));
    const t = outreachTabs([walkIn, emailedThenPaid], TODAY);
    expect(Object.values(t).flat().map((c) => c.caseId)).toEqual(["doyle-megan"]);
    expect(t.sent.map((c) => c.caseId)).toEqual(["doyle-megan"]);
  });

  it("moves a client emailed 7 days ago who never opened the link to Follow-up due", () => {
    expect(tabs.followup.map((c) => c.caseId)).toEqual(["fletcher-naomi"]);
    expect(tabs.sent.map((c) => c.caseId)).toEqual(["mendoza-gabriel"]);
  });
});

describe("the Outreach list", () => {
  it("renders one collapsed row per client, with no email showing", () => {
    const html = render();
    expect(html.match(/data-client="/g)).toHaveLength(3);
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Hi Anish,");
  });

  it("opens only the clicked client's panel", () => {
    const html = render({ initialOpen: "bhatt-anish" });
    expect(html).toContain("Hi Anish,");
    expect(html).not.toContain("Hi Tobi,");
    expect(html.match(/class="lrow-panel"/g)).toHaveLength(1);
  });

  it("shows each scheduled client's date, soonest first", () => {
    const html = render({ initialTab: "scheduled" });
    const dec = html.indexOf("December 29, 2026");
    const feb = html.indexOf("February 14, 2027");
    expect(dec).toBeGreaterThan(-1);
    expect(feb).toBeGreaterThan(dec);
  });

  it("offers bulk sending only where an email can go", () => {
    expect(render()).toContain("Send first email");
    expect(render({ initialTab: "followup" })).toContain("Send reminder");
    expect(render({ initialTab: "scheduled" })).not.toMatch(/Send first email|Send reminder/);
  });
});

describe("bulk sending", () => {
  it("selects every client in the tab with Select all, and clears with Select none", () => {
    const ids = ["bhatt-anish", "adewale-tobi", "castillo-rhea"];
    const all = nextSelection(new Set<string>(), { type: "all" }, ids);
    expect([...all]).toEqual(ids);
    expect([...nextSelection(all, { type: "none" }, ids)]).toEqual([]);
    expect([...nextSelection(all, { type: "toggle", id: "adewale-tobi" }, ids)]).toEqual(["bhatt-anish", "castillo-rhea"]);
  });

  it("names everyone before sending", () => {
    expect(bulkConfirmText(["Anish Bhatt", "Tobi Adewale", "Rhea Castillo"], "first")).toBe(
      "Send the first email to 3 clients: Anish Bhatt, Tobi Adewale and Rhea Castillo?",
    );
    expect(bulkConfirmText(["Naomi Fletcher"], "reminder")).toBe("Send a reminder to 1 client: Naomi Fletcher?");
  });

  it("posts every selected id in one call", async () => {
    const calls: unknown[][] = [];
    const post = async (...args: unknown[]) => {
      calls.push(args);
      return { results: [{ caseId: "bhatt-anish", ok: true }, { caseId: "adewale-tobi", ok: false, error: "Already emailed." }] };
    };
    const r = await sendBulk(post, ["bhatt-anish", "adewale-tobi"], "first");
    expect(calls).toEqual([["POST", "/api/outreach/send", { caseIds: ["bhatt-anish", "adewale-tobi"], kind: "first" }]]);
    expect(r.results).toHaveLength(2);
  });
});
