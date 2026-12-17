import { describe, expect, it } from "vitest";
import { parseRoute } from "../src/App.tsx";
import { LIBRARY_TABS, SECTIONS, libraryHref, libraryTab, sectionOf } from "../src/nav.ts";

describe("navigation sections", () => {
  it("puts every lawyer page in exactly one section", () => {
    const pages = SECTIONS.flatMap((s) => s.pages.map((p) => p.page));
    expect(new Set(pages).size).toBe(pages.length);
    expect(pages.sort()).toEqual([
      "ai",
      "court",
      "firm-settings",
      "home",
      "import",
      "inbox",
      "integrations",
      "leads",
      "library",
      "mailbox",
      "outreach",
      "payments",
      "petitions",
      "reports",
    ]);
  });

  it("puts the client mailbox under Clients and firm settings under Firm, each in one section", () => {
    const sectionsWith = (label: string) => SECTIONS.filter((s) => s.pages.some((p) => p.label === label)).map((s) => s.id);
    expect(sectionsWith("Client mailbox")).toEqual(["clients"]);
    expect(sectionsWith("Firm settings")).toEqual(["firm"]);
  });

  it("maps routes to their section", () => {
    expect(sectionOf({ page: "case", caseId: "bell-marcus" })).toBe("cases");
    expect(sectionOf({ page: "reports", caseId: "bell-marcus" })).toBe("cases");
    expect(sectionOf({ page: "inbox" })).toBe("clients");
    expect(sectionOf({ page: "mailbox" })).toBe("clients");
    expect(sectionOf({ page: "court" })).toBe("filing");
    expect(sectionOf({ page: "integrations" })).toBe("firm");
    expect(sectionOf({ page: "firm-settings" })).toBe("firm");
    expect(sectionOf({ page: "home" })).toBe("home");
  });

  it("parses the mailbox and firm settings routes", () => {
    expect(parseRoute("#/mailbox")).toEqual({ page: "mailbox" });
    expect(parseRoute("#/mailbox/hargrove-daniel")).toEqual({ page: "mailbox", caseId: "hargrove-daniel" });
    expect(parseRoute("#/firm-settings")).toEqual({ page: "firm-settings" });
  });

  it("parses a portal link that came back from checkout with its query", () => {
    expect(parseRoute("#/portal/p_abc12345?paid=1")).toEqual({ page: "portal", token: "p_abc12345" });
  });

  it("reads the library tab from the URL and round-trips it", () => {
    expect(libraryTab("#/library")).toBe("all");
    expect(libraryTab("#/library?tab=later")).toBe("later");
    expect(libraryTab("#/library?tab=bogus")).toBe("all");
    for (const t of LIBRARY_TABS) expect(libraryTab(libraryHref(t.id))).toBe(t.id);
  });
});
