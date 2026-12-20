/** The Petitions page: a queue by stage, drafting only for paid clients, and the checklist before approval. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CaseView, Petition } from "../src/api.ts";
import { Checklist, PetitionsList, toDraft } from "../src/pages/Petitions.tsx";
import { AppContext, type AppState } from "../src/ui.tsx";

const TODAY = "2026-12-17";

type Over = { paid?: boolean; status?: string; eligibleOn?: string; petitions?: Partial<Petition>[] };
function client(caseId: string, name: string, over: Over = {}): CaseView {
  const status = over.status ?? "eligible";
  const eligibleOn = over.eligibleOn ?? "2024-01-01";
  const finding = { remedy: "expunction", status, eligibleOn, rule: { cite: "Tex. Code Crim. Proc. art. 55A.053" }, unconfirmed: [], reasons: [] };
  return {
    caseId,
    judgment: {
      caseId,
      asOf: TODAY,
      person: { name, dateOfBirth: null },
      arrests: [{ charges: [{ id: "c1", offense: "Theft of property", level: "MB", ended: "dismissed", endedOn: "2022-03-01", findings: [finding] }] }],
      best: { chargeId: "c1", remedy: "expunction", status, eligibleOn, label: "" },
      nextCheckAt: null,
      ignored: 0,
    },
    lead: {
      stage: over.paid ? "paid" : "contacted",
      firstName: name.split(" ")[0],
      lastName: name.split(" ")[1],
      email: "x@client-mail.test",
      canContact: true,
      petitions: (over.petitions ?? []).map((p) => ({ caseId, chargeId: "c1", remedy: "expunction", cite: "art. 55A.053", text: "", draftedAt: "2026-12-15T15:00:00.000Z", history: [], forms: [], ...p })),
      ...(over.paid ? { payment: { caseId, amount: 1500, method: "check", at: "2026-12-14T15:00:00.000Z" } } : {}),
    },
    confirmations: {},
    source: "cases",
  } as unknown as CaseView;
}

const paid = client("bhatt-anish", "Anish Bhatt", { paid: true });
const unpaid = client("adewale-tobi", "Tobi Adewale");
const paidWaiting = client("pacheco-veronica", "Veronica Pacheco", { paid: true, status: "waiting", eligibleOn: "2027-02-14" });
const drafting = client("whitfield-dana", "Dana Whitfield", { paid: true, petitions: [{ id: "whitfield-dana__c1__expunction", status: "draft" }] });
const approved = client("hargrove-daniel", "Daniel Hargrove", { paid: true, petitions: [{ id: "hargrove-daniel__c1__expunction", status: "ready" }] });
const ALL = [paid, unpaid, paidWaiting, drafting, approved];

const state = (cases: CaseView[]): AppState =>
  ({ asOf: TODAY, paused: false, data: { today: TODAY, asOf: TODAY, firm: {}, cases }, recheck: () => {} }) as unknown as AppState;

const render = (node: React.ReactNode) => renderToStaticMarkup(<AppContext.Provider value={state(ALL)}>{node}</AppContext.Provider>).replaceAll("&#x27;", "'");

/** The whole <div class="row"> holding a client's name, so each row's button can be read on its own. */
const rowOf = (html: string, name: string) => html.split('<div class="row"').find((r) => r.includes(name)) ?? "";

describe("To draft", () => {
  it("lists only clients who paid or have a waiver", () => {
    expect(toDraft(ALL).map((r) => r.c.caseId)).toEqual(["bhatt-anish", "pacheco-veronica"]);
    const html = render(<PetitionsList />);
    expect(html).toContain("Anish Bhatt");
    expect(html).not.toContain("Tobi Adewale");
  });

  it("shows when a paid client who is still waiting qualifies, with Start drafting turned off", () => {
    const html = render(<PetitionsList />);
    const row = rowOf(html, "Veronica Pacheco");
    expect(row).toContain("qualifies on February 14, 2027");
    expect(row).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Start drafting/s);
    expect(rowOf(html, "Anish Bhatt")).not.toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Start drafting/s);
  });
});

describe("the queue by stage", () => {
  it("names a draft In progress and an approved petition Approved", () => {
    expect(render(<PetitionsList initialTab="progress" />)).toContain("Dana Whitfield");
    expect(render(<PetitionsList initialTab="progress" />)).not.toContain("Daniel Hargrove");
    const ap = render(<PetitionsList initialTab="approved" />);
    expect(ap).toContain("Daniel Hargrove");
    expect(ap).toContain("Approved");
  });
});

describe("Before approval", () => {
  const p = { id: "x", status: "draft", text: "attest [I have checked the criminal history]", review: undefined } as unknown as Petition;

  it("lists the fields for you, the criminal-history check with why, and the consistency check", () => {
    const html = render(<Checklist p={p} forLawyer={2} attest={true} busy={null} onAttest={() => {}} />);
    expect(html).toContain("2 fields for you");
    expect(html).toContain("Criminal history checked with DPS");
    expect(html).toContain("A conviction or pending charge elsewhere can bar relief");
    expect(html).toContain("Consistency check");
  });

  it("says when the consistency check couldn't run, instead of claiming the forms agree", () => {
    const codeOnly = { ...p, review: { at: "2026-12-17T15:00:00.000Z", model: "code check", issues: [], dropped: 0 } } as unknown as Petition;
    const html = render(<Checklist p={codeOnly} forLawyer={0} attest={false} busy={null} onAttest={() => {}} />);
    expect(html).not.toContain("Names, dates and cause numbers agree");
    expect(html).toContain("The consistency check couldn't run");
    expect(html).not.toMatch(/Nexus|model|AI\b/);
  });

  it("ticks the fields line once none are left", () => {
    const html = render(<Checklist p={p} forLawyer={0} attest={false} busy={null} onAttest={() => {}} />);
    expect(html).toContain("No fields left for you");
    expect(html).not.toContain("Criminal history checked with DPS");
  });
});
