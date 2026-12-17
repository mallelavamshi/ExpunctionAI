import { createContext, Fragment, useContext, type ReactNode } from "react";
import {
  ArrowLeft,
  BriefcaseBusiness,
  CalendarClock,
  ClipboardCheck,
  Compass,
  CreditCard,
  FileText,
  FileUp,
  FolderOpen,
  House,
  Inbox,
  Landmark,
  Plug,
  Plus,
  Scale,
  Search,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import type { Confirmation } from "@expunction/judge";
import type { CheckResponse, Confirmations } from "./api.ts";
import { addDays, daysBetween, inLibraryTab, initials, isClosedModel, modelName, type Day, type Tone } from "./lib.ts";
import { LIBRARY_TABS, libraryHref, libraryTab, sectionOf, SECTIONS, type Section, type SectionId } from "./nav.ts";

export type Route =
  | { page: "home" }
  | { page: "library" }
  | { page: "case"; caseId: string }
  | { page: "import" }
  | { page: "reports"; caseId?: string }
  | { page: "outreach" }
  | { page: "leads" }
  | { page: "petitions"; id?: string }
  | { page: "court" }
  | { page: "inbox" }
  | { page: "payments" }
  | { page: "ai" }
  | { page: "integrations" }
  | { page: "portal"; token: string };

export type AppState = {
  data: CheckResponse;
  route: Route;
  asOf: Day;
  setAsOf: (d: Day | null) => void;
  confirmations: Confirmations;
  answer: (caseId: string, key: string, a: Confirmation | null) => void;
  recheck: () => void;
  checking: boolean;
  checkedAt: number;
  query: string;
  setQuery: (q: string) => void;
  startTour: () => void;
};

export const AppContext = createContext<AppState | null>(null);
export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp outside AppContext");
  return ctx;
}

export const Pill = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`pill tone-${tone}`}>{children}</span>;

export const ModelChip = ({ model }: { model: string }) => (
  <span className={`chip${isClosedModel(model) ? " closed" : ""}`} title={model}>
    {modelName(model)}
  </span>
);

type Icon = typeof House;

const SECTION_ICON: Record<SectionId, Icon> = {
  home: House,
  cases: FolderOpen,
  clients: Users,
  filing: Landmark,
  firm: BriefcaseBusiness,
  ai: Sparkles,
};

const PAGE_ICON: Record<Route["page"], Icon> = {
  home: House,
  library: FolderOpen,
  case: FolderOpen,
  import: FileUp,
  reports: ClipboardCheck,
  outreach: Send,
  leads: Users,
  inbox: Inbox,
  petitions: FileText,
  court: Landmark,
  payments: CreditCard,
  integrations: Plug,
  ai: Sparkles,
  portal: Scale,
};

/** Counts on the section menus; zero counts are left out. */
export function navCounts(data: CheckResponse): Partial<Record<Route["page"], number>> {
  const cases = data.cases;
  const toContact = cases.filter((c) => c.lead.canContact && !c.lead.outreach?.sentAt).length;
  const leads = cases.filter((c) => ["contacted", "opened", "verified", "said_yes", "paid"].includes(c.lead.stage)).length;
  const petitions = cases.flatMap((c) => c.lead.petitions);
  const unread = (data.firm.messages ?? []).filter((m) => m.direction === "in" && !m.read).length;
  const raw: Partial<Record<Route["page"], number>> = {
    library: cases.length,
    outreach: toContact,
    leads,
    inbox: unread,
    petitions: petitions.filter((p) => p.status === "draft" || p.status === "ready").length,
    court: petitions.filter((p) => p.status === "filed" || p.status === "hearing_set").length,
  };
  return Object.fromEntries(Object.entries(raw).filter(([, n]) => (n ?? 0) > 0)) as Partial<Record<Route["page"], number>>;
}

export function Rail({ route, data }: { route: Route; data: CheckResponse | null }) {
  const current = sectionOf(route);
  const page = route.page === "case" ? "library" : route.page;
  const counts = data ? navCounts(data) : {};
  const toContact = (data?.cases ?? []).filter((c) => c.lead.canContact && !c.lead.outreach?.sentAt).length;
  const closeOnEscape = (e: { key: string }) => {
    if (e.key === "Escape") (document.activeElement as HTMLElement | null)?.blur();
  };

  const link = (s: Section) => {
    const first = s.pages[0]!;
    const Icon = SECTION_ICON[s.id];
    const badge = s.id === "clients" && toContact > 0 ? toContact : undefined;
    const a = (
      <a key={s.id} className="rail-link" href={first.href} aria-current={current === s.id ? "page" : undefined}>
        <Icon size={20} strokeWidth={1.8} />
        <span>{s.label}</span>
        {badge !== undefined && <b className="rail-badge num">{badge}</b>}
      </a>
    );
    if (s.pages.length <= 1) return a;
    return (
      <div key={s.id} className="rail-item" onKeyDown={closeOnEscape}>
        {a}
        <div className="flyout" role="menu" aria-label={s.label}>
          <h4>{s.label}</h4>
          {s.pages.map((p) => {
            const PI = PAGE_ICON[p.page];
            const on = p.page === page;
            return (
              <a key={p.page} role="menuitem" href={p.href} className={on ? "hi" : undefined} aria-current={on ? "page" : undefined}>
                <PI size={17} strokeWidth={1.8} />
                {p.label}
                {counts[p.page] !== undefined && <small className="num">{counts[p.page]}</small>}
              </a>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <nav className="rail" aria-label="Main">
      <div className="logo" aria-hidden="true">
        <Scale size={26} strokeWidth={2} />
      </div>
      <a className="add" href="#/import" aria-label="Import cases" title="Import cases">
        <Plus size={20} strokeWidth={2.2} />
      </a>
      {SECTIONS.filter((s) => s.id !== "ai").map(link)}
      <div className="gap" />
      <div className="sep" aria-hidden="true" />
      {SECTIONS.filter((s) => s.id === "ai").map(link)}
      {data && (
        <div className="me" title={`${data.firm.firm.lawyer} · ${data.firm.firm.name}`}>
          {initials(data.firm.firm.lawyer)}
        </div>
      )}
    </nav>
  );
}

/** The section menu column beside each section's pages. */
export function SectionMenu() {
  const { route, data } = useApp();
  const section = SECTIONS.find((s) => s.id === sectionOf(route));
  if (!section) return null;
  const current = route.page === "case" ? "library" : route.page;
  const counts = data ? navCounts(data) : {};
  const cases = data?.cases ?? [];
  const tab = libraryTab(location.hash);
  return (
    <nav className="menu" aria-label={`${section.label} pages`}>
      {section.pages.map((p) => {
        const Icon = PAGE_ICON[p.page];
        const on = p.page === current;
        return (
          <Fragment key={p.page}>
            <a href={p.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
              <Icon size={18} strokeWidth={1.8} />
              {p.label}
              {counts[p.page] !== undefined && <span className="menu-count num">{counts[p.page]}</span>}
            </a>
            {p.page === "library" && (
              <div className="sub">
                {LIBRARY_TABS.map((t) => {
                  const n = cases.filter((c) => inLibraryTab(c, t.id)).length;
                  const tabOn = route.page === "library" && tab === t.id;
                  return (
                    <a key={t.id} href={libraryHref(t.id)} className={tabOn ? "on" : undefined} aria-current={tabOn ? "page" : undefined}>
                      {t.label}
                      <span className="num">{n}</span>
                    </a>
                  );
                })}
              </div>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}

export function Content({ children, className }: { children: ReactNode; className?: string }) {
  const { route } = useApp();
  const section = SECTIONS.find((s) => s.id === sectionOf(route));
  const withMenu = (section?.pages.length ?? 0) > 1;
  const cls = ["content", withMenu ? "with-menu" : "", className ?? ""].filter(Boolean).join(" ");
  if (!withMenu) return <div className={cls}>{children}</div>;
  return (
    <div className={cls}>
      <SectionMenu />
      <div className="content-body">{children}</div>
    </div>
  );
}

/** The demo clock: judge every case as of another day, to watch waiting periods end. */
function Clock() {
  const { asOf, data, setAsOf } = useApp();
  const shift = daysBetween(data.today, asOf);
  return (
    <div className="clock" title="Judge the cases as of another day">
      <CalendarClock size={16} />
      <input type="date" aria-label="Judge as of" value={asOf} onChange={(e) => e.target.value && setAsOf(e.target.value)} />
      {shift !== 0 && <span className="shift num">{shift > 0 ? `+${shift}` : shift}d</span>}
      <button type="button" onClick={() => setAsOf(addDays(asOf, 1))}>
        +1 day
      </button>
      <button type="button" onClick={() => setAsOf(addDays(asOf, 7))}>
        +1 week
      </button>
      {shift !== 0 && (
        <button type="button" onClick={() => setAsOf(null)}>
          Today
        </button>
      )}
    </div>
  );
}

export function Top({ title, sub, back, tabs, children }: { title: ReactNode; sub?: ReactNode; back?: { href: string; label: string }; tabs?: ReactNode; children?: ReactNode }) {
  const { query, setQuery, startTour } = useApp();
  return (
    <header className={tabs ? "top with-tabs" : "top"}>
      <div style={{ minWidth: 0 }}>
        {back && (
          <a className="back" href={back.href}>
            <ArrowLeft size={14} /> {back.label}
          </a>
        )}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="top-actions">
        <label className="search">
          <Search size={16} />
          <input
            type="search"
            aria-label="Search clients"
            placeholder="Search clients or cases"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (e.target.value && !location.hash.startsWith("#/library")) location.hash = "#/library";
            }}
          />
        </label>
        <Clock />
        <button className="btn" type="button" onClick={startTour} title="Take the tour of the dashboard">
          <Compass size={16} /> Tour
        </button>
        {children}
      </div>
      {tabs && <div className="top-tabs">{tabs}</div>}
    </header>
  );
}
