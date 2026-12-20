/** Outreach in bulk: one email the firm approves once, sent to many clients, with reminders. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followUpDue } from "../server/followup.ts";
import { browser, setup } from "./helpers.ts";

type Results = { results: { caseId: string; ok: boolean; error?: string }[] };
type Template = { first: { subject: string; body: string }; reminder: { subject: string; body: string }; checks: { first: { id: string; ok: boolean }[]; reminder: { id: string; ok: boolean }[] } };

let a: ReturnType<typeof browser>;
beforeEach(async () => {
  a = browser(await setup());
});
afterEach(() => vi.unstubAllGlobals());

const send = async (caseIds: string[], kind: "first" | "reminder") => (await (await a.req("/api/outreach/send", { json: { caseIds, kind } })).json()) as Results;
const byId = (r: Results) => Object.fromEntries(r.results.map((x) => [x.caseId, x]));

describe("bulk first email", () => {
  it("emails the eligible client and names why the others were skipped", async () => {
    const r = byId(await send(["bhatt-anish", "pacheco-veronica", "grissom-tara"], "first"));
    expect(r["bhatt-anish"]).toEqual({ caseId: "bhatt-anish", ok: true });
    expect(r["pacheco-veronica"]!.error).toMatch(/^Scheduled: Veronica qualifies on February 14, 2027\.$/);
    expect(r["grissom-tara"]!.error).toMatch(/nothing to offer/i);
    const lead = (await a.check()).cases.find((c) => c.caseId === "bhatt-anish")!.lead;
    expect(lead.stage).toBe("contacted");
    expect(lead.outreach!.source).toBe("template");
  });

  it("never emails a client twice", async () => {
    await send(["bhatt-anish"], "first");
    expect(byId(await send(["bhatt-anish", "bhatt-anish"], "first"))["bhatt-anish"]!.error).toBe("Already emailed.");
    const out = (await a.check()).firm.messages.filter((m) => m.caseId === "bhatt-anish" && m.direction === "out");
    expect(out).toHaveLength(1);
  });

  it("refuses to send while the template fails a check, naming it", async () => {
    const charge = (await a.check()).cases.find((c) => c.caseId === "bhatt-anish")!.judgment.arrests[0]!.charges[0]!;
    const t = (await (await a.req("/api/outreach/template")).json()) as Template;
    const body = `${t.first.body}\n\nAbout ${charge.causeNumber}.`;
    expect((await a.req("/api/outreach/template", { method: "PUT", json: { first: { subject: t.first.subject, body } } })).status).toBe(200);
    expect(byId(await send(["bhatt-anish"], "first"))["bhatt-anish"]!.error).toMatch(/^The email fails a check: Says nothing about the case/);
  });

  it("refuses a template holding another client's cause number, before sending it to anyone", async () => {
    const other = (await a.check()).cases.find((c) => c.caseId === "grissom-tara")!.judgment.arrests[0]!.charges[0]!.causeNumber!;
    expect(other).toBeTruthy();
    const t = (await (await a.req("/api/outreach/template")).json()) as Template;
    const saved = (await (await a.req("/api/outreach/template", { method: "PUT", json: { first: { subject: t.first.subject, body: `${t.first.body}\n\nRe: ${other}.` } } })).json()) as Template;
    expect(saved.checks.first.find((c) => c.id === "no_case_details")!.ok).toBe(false);
    expect(byId(await send(["bhatt-anish"], "first"))["bhatt-anish"]!.error).toMatch(/^The email fails a check: Says nothing about the case/);
    expect((await a.check()).firm.messages.filter((m) => m.direction === "out")).toHaveLength(0);
  });

  it("checks the template itself: a legal word fails it", async () => {
    const t = (await (await a.req("/api/outreach/template")).json()) as Template;
    expect(t.checks.first.every((c) => c.ok)).toBe(true);
    expect(t.checks.reminder.every((c) => c.ok)).toBe(true);
    const bad = (await (await a.req("/api/outreach/template", { method: "PUT", json: { first: { subject: t.first.subject, body: `${t.first.body} About your expunction.` } } })).json()) as Template;
    expect(bad.checks.first.find((c) => c.id === "no_case_details")!.ok).toBe(false);
  });

  it("won't email a client the firm already took a payment from", async () => {
    expect((await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "check" } })).status).toBe(200);
    expect(byId(await send(["bhatt-anish"], "first"))["bhatt-anish"]!.error).toBe("Already paid.");
    expect((await a.req("/api/outreach/bhatt-anish/draft", { method: "POST" })).status).toBe(409);
    expect((await a.check()).firm.messages.filter((m) => m.caseId === "bhatt-anish" && m.direction === "out")).toHaveLength(0);
  });

  it("drafts a client's email from the template without calling the model", async () => {
    const t = browser(await setup({ NEXUS_API_KEY: "test-key" }));
    const fetch = vi.fn(async () => {
      throw new Error("no model call expected");
    });
    vi.stubGlobal("fetch", fetch);
    const r = await t.req("/api/outreach/bhatt-anish/draft", { method: "POST" });
    expect(r.status).toBe(200);
    const o = (await r.json()) as { source: string; draft: { body: string } };
    expect(o.source).toBe("template");
    expect(o.draft.body).toMatch(/^Hi Anish,/);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("reminders", () => {
  it("reminds with the same private link, at most twice", async () => {
    await send(["bhatt-anish"], "first");
    const token = (await a.check()).cases.find((c) => c.caseId === "bhatt-anish")!.lead.outreach!.token!;
    expect(byId(await send(["bhatt-anish"], "reminder"))["bhatt-anish"]!.ok).toBe(true);
    expect(byId(await send(["bhatt-anish"], "reminder"))["bhatt-anish"]!.ok).toBe(true);
    expect(byId(await send(["bhatt-anish"], "reminder"))["bhatt-anish"]!.error).toBe("Already reminded twice.");
    const out = (await a.check()).firm.messages.filter((m) => m.caseId === "bhatt-anish" && m.direction === "out");
    expect(out).toHaveLength(3);
    for (const m of out) expect(m.body).toContain(`/portal/${token}`);
  });

  it("won't remind a client who paid by check after the email", async () => {
    await send(["bhatt-anish"], "first");
    expect((await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "check" } })).status).toBe(200);
    expect(byId(await send(["bhatt-anish"], "reminder"))["bhatt-anish"]!.error).toBe("Already paid.");
  });

  it("won't remind a client who was never emailed", async () => {
    expect(byId(await send(["bhatt-anish"], "reminder"))["bhatt-anish"]!.error).toBe("Send the first email before a reminder.");
  });
});

describe("followUpDue", () => {
  const sent = "2026-12-10T15:00:00.000Z"; // 9 am in Houston on December 10
  it("is due 5 days after an email nobody opened", () => {
    expect(followUpDue({ outreach: { sentAt: sent } }, "2026-12-14")).toBe(false);
    expect(followUpDue({ outreach: { sentAt: sent } }, "2026-12-15")).toBe(true);
  });
  it("is due 7 days after the link was opened without a yes", () => {
    const portal = { openedAt: "2026-12-11T15:00:00.000Z" };
    expect(followUpDue({ outreach: { sentAt: sent }, portal }, "2026-12-17")).toBe(false);
    expect(followUpDue({ outreach: { sentAt: sent }, portal }, "2026-12-18")).toBe(true);
  });
  it("counts from the last reminder, and stops after two or a yes", () => {
    expect(followUpDue({ outreach: { sentAt: sent, reminders: [{ at: "2026-12-16T15:00:00.000Z" }] } }, "2026-12-20")).toBe(false);
    expect(followUpDue({ outreach: { sentAt: sent, reminders: [{ at: "2026-12-16T15:00:00.000Z" }] } }, "2026-12-21")).toBe(true);
    expect(followUpDue({ outreach: { sentAt: sent, reminders: [{ at: sent }, { at: sent }] } }, "2027-01-30")).toBe(false);
    expect(followUpDue({ outreach: { sentAt: sent }, portal: { saidYesAt: sent } }, "2027-01-30")).toBe(false);
    expect(followUpDue({}, "2027-01-30")).toBe(false);
  });
  it("is never due for a client who has paid", () => {
    expect(followUpDue({ outreach: { sentAt: sent }, paid: true }, "2027-01-30")).toBe(false);
  });
});
