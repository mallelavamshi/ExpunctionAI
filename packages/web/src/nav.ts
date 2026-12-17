/** The lawyer app's navigation: five sections on the icon bar, each with the pages of its section menu. */
import type { Bucket } from "./lib.ts";
import type { Route } from "./ui.tsx";

export type SectionId = "home" | "cases" | "clients" | "filing" | "firm" | "ai";
export type NavPage = { label: string; href: string; page: Route["page"] };
export type Section = { id: SectionId; label: string; pages: NavPage[] };

export const SECTIONS: Section[] = [
  { id: "home", label: "Home", pages: [{ label: "Home", href: "#/", page: "home" }] },
  {
    id: "cases",
    label: "Cases",
    pages: [
      { label: "Case library", href: "#/library", page: "library" },
      { label: "Import cases", href: "#/import", page: "import" },
      { label: "Screening reports", href: "#/reports", page: "reports" },
    ],
  },
  {
    id: "clients",
    label: "Clients",
    pages: [
      { label: "Outreach", href: "#/outreach", page: "outreach" },
      { label: "Leads", href: "#/leads", page: "leads" },
      { label: "Inbox", href: "#/inbox", page: "inbox" },
      { label: "Client mailbox", href: "#/mailbox", page: "mailbox" },
    ],
  },
  {
    id: "filing",
    label: "Filing",
    pages: [
      { label: "Petitions", href: "#/petitions", page: "petitions" },
      { label: "Court tracker", href: "#/court", page: "court" },
    ],
  },
  {
    id: "firm",
    label: "Firm",
    pages: [
      { label: "Payments", href: "#/payments", page: "payments" },
      { label: "Integrations", href: "#/integrations", page: "integrations" },
      { label: "Firm settings", href: "#/firm-settings", page: "firm-settings" },
    ],
  },
  { id: "ai", label: "AI activity", pages: [{ label: "AI activity", href: "#/ai", page: "ai" }] },
];

/** The section a route belongs to. A case page sits under Cases, next to the library it was opened from. */
export function sectionOf(route: Route): SectionId {
  const page = route.page === "case" ? "library" : route.page;
  return SECTIONS.find((s) => s.pages.some((p) => p.page === page))?.id ?? "home";
}

export const LIBRARY_TABS: { id: Bucket | "all"; label: string }[] = [
  { id: "all", label: "All cases" },
  { id: "now", label: "Eligible now" },
  { id: "later", label: "Eligible later" },
  { id: "needs", label: "Needs you" },
  { id: "missing", label: "Missing facts" },
  { id: "no", label: "Not eligible" },
];

/** The library filter in the URL (#/library?tab=later); anything else is "all". */
export function libraryTab(hash: string): Bucket | "all" {
  const tab = new URLSearchParams(hash.split("?")[1] ?? "").get("tab");
  return LIBRARY_TABS.find((t) => t.id === tab)?.id ?? "all";
}

export const libraryHref = (tab: Bucket | "all"): string => (tab === "all" ? "#/library" : `#/library?tab=${tab}`);
