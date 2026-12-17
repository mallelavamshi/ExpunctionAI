import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CaseView, Outreach as OutreachRec } from "../src/api.ts";
import { lookingAhead } from "../src/lib.ts";
import { DraftEditor } from "../src/pages/Outreach.tsx";
import { AppContext, PAUSED_REASON, type AppState } from "../src/ui.tsx";

const TODAY = "2026-12-17";

const c = { caseId: "hargrove-daniel", lead: { stage: "drafted" } } as unknown as CaseView;
const o = {
  caseId: "hargrove-daniel",
  draft: { subject: "A second chance", body: "Hi Daniel, your old case may qualify. {{portal_link}}" },
  checks: [{ id: "signed", ok: true, detail: "signed" }],
  source: "ai",
  draftedAt: "2026-12-17T10:00:00.000Z",
} as unknown as OutreachRec;

const state = (asOf: string): AppState => ({ asOf, paused: asOf !== TODAY, data: { today: TODAY, asOf } } as unknown as AppState);

/** The outreach draft card, the smallest piece that holds the send button. */
const html = (asOf: string) =>
  renderToStaticMarkup(
    <AppContext.Provider value={state(asOf)}>
      <DraftEditor c={c} o={o} event={undefined} busy={null} run={async () => {}} redraft={async () => {}} />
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
    const send = button(moved, "Approve and send");
    expect(send).toBeTruthy();
    expect(send.includes("disabled")).toBe(true);
    expect(moved).toContain(PAUSED_REASON);
  });

  it("leaves the send button working on today", () => {
    const send = button(html(TODAY), "Approve and send");
    expect(send).toBeTruthy();
    expect(send.includes("disabled")).toBe(false);
  });
});
