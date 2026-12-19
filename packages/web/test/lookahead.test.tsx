import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CaseView, Outreach as OutreachRec, OutreachTemplateView } from "../src/api.ts";
import { lookingAhead } from "../src/lib.ts";
import { ClientPanel } from "../src/pages/Outreach.tsx";
import { AppContext, PAUSED_REASON, type AppState } from "../src/ui.tsx";

const TODAY = "2026-12-17";

const o = {
  caseId: "hargrove-daniel",
  draft: { subject: "A note from the firm", body: "Hi Daniel, please confirm it's you. {{portal_link}}" },
  checks: [{ id: "signed", ok: true, detail: "signed" }],
  source: "edited",
  draftedAt: "2026-12-17T10:00:00.000Z",
} as unknown as OutreachRec;
const c = {
  caseId: "hargrove-daniel",
  judgment: { best: { status: "eligible", eligibleOn: "2024-01-01", remedy: "expunction", chargeId: "c1" }, person: { name: "Daniel Hargrove" }, arrests: [] },
  lead: { stage: "drafted", firstName: "Daniel", outreach: o },
} as unknown as CaseView;
const template = null as OutreachTemplateView | null;

const state = (asOf: string): AppState => ({ asOf, paused: asOf !== TODAY, data: { today: TODAY, asOf } } as unknown as AppState);

/** The open outreach row, the smallest piece that holds the send button. */
const html = (asOf: string) =>
  renderToStaticMarkup(
    <AppContext.Provider value={state(asOf)}>
      <ClientPanel c={c} template={template} />
    </AppContext.Provider>,
  );

/** The whole button element whose label is given. */
const button = (h: string, label: string) => {
  const m = h.match(new RegExp(`<button[^>]*>(?:(?!<\\/?button).)*${label}`, "s"));
  return m?.[0] ?? "";
};

describe("lookingAhead", () => {
  it("is true only for a day after today", () => {
    expect(lookingAhead("2026-12-24", TODAY)).toBe(true);
    expect(lookingAhead(TODAY, TODAY)).toBe(false);
    expect(lookingAhead("2026-12-10", TODAY)).toBe(false);
  });

  it("pauses the send button and shows the reason while the date is moved", () => {
    const moved = html("2026-12-24");
    const send = button(moved, "Send this email");
    expect(send).toBeTruthy();
    expect(send.includes("disabled")).toBe(true);
    expect(moved).toContain(PAUSED_REASON);
  });

  it("leaves the send button working on today", () => {
    const send = button(html(TODAY), "Send this email");
    expect(send).toBeTruthy();
    expect(send.includes("disabled")).toBe(false);
  });
});
