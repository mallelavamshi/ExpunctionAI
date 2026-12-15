import { createContext, useContext, type ReactNode } from "react";
import {
  ArrowLeft,
  CalendarClock,
  FileUp,
  ChevronsUpDown,
  ClipboardCheck,
  CreditCard,
  FileText,
  FolderOpen,
  House,
  Inbox,
  Landmark,
  Plug,
  Scale,
  Search,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import type { Confirmation } from "@expunction/judge";
import type { CheckResponse, Confirmations } from "./api.ts";
import { addDays, daysBetween, isClosedModel, modelName, type Day, type Tone } from "./lib.ts";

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
  asOf: Day;
  setAsOf: (d: Day | null) => void;
  confirmations: Confirmations;
  answer: (caseId: string, key: string, a: Confirmation | null) => void;
  recheck: () => void;
  checking: boolean;
  checkedAt: number;
  query: string;
  setQuery: (q: string) => void;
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

type NavItem = { label: string; icon: typeof House; href?: string; page?: Route["page"]; count?: number };

export function Sidebar({ route, data }: { route: Route; data: CheckResponse | null }) {
  const cases = data?.cases ?? [];
  const models = [...cases.flatMap((c) => c.events.map((e) => e.model)), ...(data?.firm.aiEvents ?? []).filter((e) => e.model).map((e) => e.model)];
  const calls = models.length;
  const closed = models.filter(isClosedModel).length;
  const openPct = calls ? Math.round(((calls - closed) / calls) * 100) : 100;
  const current = route.page === "case" ? "library" : route.page;
  const toContact = cases.filter((c) => c.lead.canContact && !c.lead.outreach?.sentAt).length;
  const leads = cases.filter((c) => ["contacted", "opened", "verified", "said_yes", "paid"].includes(c.lead.stage)).length;
  const petitions = cases.flatMap((c) => c.lead.petitions);
  const unread = (data?.firm.messages ?? []).filter((m) => m.direction === "in" && !m.read).length;
  const some = (n: number) => (n ? n : undefined);

  const work: NavItem[] = [
    { label: "Home", icon: House, href: "#/", page: "home" },
    { label: "Case library", icon: FolderOpen, href: "#/library", page: "library", count: cases.length },
    { label: "Import", icon: FileUp, href: "#/import", page: "import" },
    { label: "Screening reports", icon: ClipboardCheck, href: "#/reports", page: "reports" },
    { label: "Outreach", icon: Send, href: "#/outreach", page: "outreach", count: some(toContact) },
    { label: "Leads", icon: Users, href: "#/leads", page: "leads", count: some(leads) },
    { label: "Petitions", icon: FileText, href: "#/petitions", page: "petitions", count: some(petitions.filter((p) => p.status === "draft" || p.status === "ready").length) },
    { label: "Court tracker", icon: Landmark, href: "#/court", page: "court", count: some(petitions.filter((p) => p.status === "filed" || p.status === "hearing_set").length) },
  ];
  const firm: NavItem[] = [
    { label: "Inbox", icon: Inbox, href: "#/inbox", page: "inbox", count: some(unread) },
    { label: "Payments", icon: CreditCard, href: "#/payments", page: "payments" },
    { label: "AI activity", icon: Sparkles, href: "#/ai", page: "ai" },
    { label: "Integrations", icon: Plug, href: "#/integrations", page: "integrations" },
  ];
  const item = (n: NavItem) =>
    n.href ? (
      <a key={n.label} className="nav-item" href={n.href} aria-current={current === n.page ? "page" : undefined}>
        <n.icon size={18} strokeWidth={1.9} />
        <span>{n.label}</span>
        {n.count !== undefined && <span className="nav-count num">{n.count}</span>}
      </a>
    ) : (
      <span key={n.label} className="nav-item" aria-disabled="true" title="Not built yet">
        <n.icon size={18} strokeWidth={1.9} />
        <span>{n.label}</span>
        <span className="nav-soon">Soon</span>
      </span>
    );

  return (
    <aside className="side">
      <div className="brand">
        <span className="brand-mark">
          <Scale size={18} strokeWidth={2.2} />
        </span>
        Expunction AI
      </div>
      <div className="firm">
        <span className="firm-mark">RD</span>
        <span className="stack">
          <b>Reyes Defense Law</b>
          <small>Houston · demo</small>
        </span>
        <ChevronsUpDown size={16} color="#625B8C" style={{ marginLeft: "auto" }} />
      </div>
      <nav className="nav" aria-label="Main">
        <p className="nav-head">Work</p>
        {work.map(item)}
        <p className="nav-head">Firm</p>
        {firm.map(item)}
      </nav>
      <div className="side-foot">
        <div className="usage">
          <div className="usage-top">
            <span>AI steps so far</span>
            <b className="num">{calls.toLocaleString()}</b>
          </div>
          <div className="usage-bar" aria-hidden="true">
            <span style={{ width: `${openPct}%` }} />
            <span style={{ width: `${100 - openPct}%` }} />
          </div>
          <div className="usage-legend">
            <span>
              <i className="dot" style={{ background: "#10B981" }} />
              {openPct}% open models
            </span>
            <span>
              <i className="dot" style={{ background: "#7C5CFF" }} />
              {100 - openPct}% Claude
            </span>
          </div>
          <p>Routed by Fireworks Nexus Auto · the eligibility rules use no AI</p>
        </div>
        <div className="me">
          <span className="me-mark">AR</span>
          <span className="stack">
            <b>Ana Reyes</b>
            <small>Attorney · admin</small>
          </span>
        </div>
      </div>
    </aside>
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

export function Top({ title, sub, back, children }: { title: ReactNode; sub?: ReactNode; back?: { href: string; label: string }; children?: ReactNode }) {
  const { query, setQuery } = useApp();
  return (
    <header className="top">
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
        {children}
      </div>
    </header>
  );
}
