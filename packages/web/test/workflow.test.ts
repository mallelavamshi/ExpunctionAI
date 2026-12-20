/** The pipeline the platform exists for: eligible, then outreach, then a yes, then payment, then a petition. */
import { beforeEach, describe, expect, it } from "vitest";
import { browser, setup } from "./helpers.ts";

let a: ReturnType<typeof browser>;
let draft: { caseId: string; chargeId: string; remedy: string };

beforeEach(async () => {
  a = browser(await setup());
  const best = (await a.check()).cases.find((c) => c.caseId === "bhatt-anish")!.judgment.best!;
  draft = { caseId: "bhatt-anish", chargeId: best.chargeId, remedy: best.remedy };
});

const leadOf = async (caseId: string) => (await a.check()).cases.find((c) => c.caseId === caseId)!.lead;

describe("a petition waits for payment", () => {
  it("refuses a petition for a client who hasn't paid", async () => {
    const r = await a.req("/api/petitions", { json: draft });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { error: string }).error).toMatch(/paid or you've recorded a waiver/);
    expect((await leadOf("bhatt-anish")).petitions).toHaveLength(0);
  });

  it("drafts once a waiver is recorded, and the client is then drafting", async () => {
    expect((await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "waived" } })).status).toBe(200);
    expect((await a.req("/api/petitions", { json: draft })).status).toBe(200);
    const lead = await leadOf("bhatt-anish");
    expect(lead.stage).toBe("drafting");
    expect(lead.payment!.amount).toBe(0);
    expect(lead.payment!.method).toBe("waived");
  });

  it("won't start a petition over one already under way, keeping the lawyer's work", async () => {
    expect((await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "waived" } })).status).toBe(200);
    const first = (await (await a.req("/api/petitions", { json: draft })).json()) as { id: string; draftedAt: string };
    const again = await a.req("/api/petitions", { json: draft });
    expect(again.status).toBe(409);
    expect(((await again.json()) as { error: string }).error).toBe("This charge already has a petition. Open it on the Petitions page.");
    const petitions = (await leadOf("bhatt-anish")).petitions;
    expect(petitions).toHaveLength(1);
    expect(petitions[0]).toMatchObject({ id: first.id, draftedAt: first.draftedAt });
  });

  it("counts a client paid once a check, cash or waiver is recorded, with no portal payment", async () => {
    expect((await leadOf("bhatt-anish")).stage).toBe("new");
    expect((await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "check" } })).status).toBe(200);
    expect((await leadOf("bhatt-anish")).stage).toBe("paid");
  });

  it("records a check payment at the flat fee, once", async () => {
    const r = await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "check", note: "Check 1042" } });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { amount: number }).amount).toBeGreaterThan(0);
    expect((await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "cash" } })).status).toBe(409);
  });

  it("won't record a payment for a client with nothing to offer", async () => {
    expect((await a.req("/api/payments", { json: { caseId: "grissom-tara", method: "check" } })).status).toBe(409);
  });

  it("refuses an unknown payment method", async () => {
    expect((await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "card" } })).status).toBe(400);
  });
});

describe("clients who qualify later are scheduled", () => {
  it("won't draft a first email for a client who qualifies later", async () => {
    const r = await a.req("/api/outreach/pacheco-veronica/draft", { method: "POST" });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { error: string }).error).toMatch(/^Scheduled: Veronica qualifies on February 14, 2027\.$/);
  });
});
