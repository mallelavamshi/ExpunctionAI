/** The Payments page: every payment, however it came in, named the way it came in. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CaseView } from "../src/api.ts";
import { Payments } from "../src/pages/Payments.tsx";
import { AppContext, type AppState } from "../src/ui.tsx";

const TODAY = "2026-12-17";
vi.stubGlobal("location", { hash: "#/payments" });
const person = (caseId: string, name: string) => ({ caseId, judgment: { caseId, person: { name } }, lead: { stage: "paid", petitions: [] } }) as unknown as CaseView;
const pay = (caseId: string, method: string, amount = 1500) => ({ id: `pay_${caseId}`, caseId, amount, at: "2026-12-12T15:00:00.000Z", method });
const CASES = [person("a-one", "Ann One"), person("b-two", "Ben Two"), person("c-three", "Cy Three"), person("d-four", "Di Four")];
const state = {
  asOf: TODAY,
  route: { page: "payments" },
  paused: false,
  query: "",
  setQuery: () => {},
  startTour: () => {},
  recheck: () => {},
  data: {
    today: TODAY,
    asOf: TODAY,
    cases: CASES,
    firm: { fee: 1500, channels: { payments: "in_app", email: "in_app" }, payments: [pay("a-one", "in_app_checkout"), pay("b-two", "check"), pay("c-three", "cash"), pay("d-four", "waived", 0)] },
  },
} as unknown as AppState;

describe("the Payments page", () => {
  const html = renderToStaticMarkup(
    <AppContext.Provider value={state}>
      <Payments />
    </AppContext.Provider>,
  );

  it("names a check, cash or waiver as what it was, not as the portal's checkout", () => {
    const rowOf = (name: string) => html.match(new RegExp(`<tr>(?:(?!</tr>).)*${name}(?:(?!</tr>).)*</tr>`, "s"))?.[0] ?? "";
    expect(rowOf("Ann One")).toContain("In-app checkout");
    expect(rowOf("Ben Two")).toContain("Check");
    expect(rowOf("Cy Three")).toContain("Cash");
    expect(rowOf("Di Four")).toContain("Fee waived");
    expect(rowOf("Ben Two")).not.toContain("In-app checkout");
  });

  it("doesn't say every payment was made in the portal", () => {
    expect(html).not.toContain("payments made in the client portal");
    expect(html).not.toMatch(/client(s)? in the portal/);
  });
});
