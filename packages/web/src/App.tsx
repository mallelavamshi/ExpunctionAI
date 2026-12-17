import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { LoaderCircle } from "lucide-react";
import type { Confirmation } from "@expunction/judge";
import { call, runCheck, type CheckResponse, type Confirmations } from "./api.ts";
import { AiActivity } from "./pages/AiActivity.tsx";
import { CasePage } from "./pages/CasePage.tsx";
import { Court } from "./pages/Court.tsx";
import { Home } from "./pages/Home.tsx";
import { Import } from "./pages/Import.tsx";
import { InboxPage } from "./pages/Inbox.tsx";
import { Integrations } from "./pages/Integrations.tsx";
import { Leads } from "./pages/Leads.tsx";
import { Library } from "./pages/Library.tsx";
import { Mailbox } from "./pages/Mailbox.tsx";
import { Outreach } from "./pages/Outreach.tsx";
import { Payments } from "./pages/Payments.tsx";
import { Petitions } from "./pages/Petitions.tsx";
import { Portal } from "./pages/Portal.tsx";
import { Reports } from "./pages/Reports.tsx";
import { FirmSettings } from "./pages/FirmSettings.tsx";
import { AppContext, Rail, type AppState, type Route } from "./ui.tsx";
import { Tour } from "./tour/Tour.tsx";
import { tourReducer } from "./tour/steps.ts";

const SIMPLE: Record<string, Route["page"]> = {
  "#/library": "library",
  "#/import": "import",
  "#/outreach": "outreach",
  "#/leads": "leads",
  "#/court": "court",
  "#/inbox": "inbox",
  "#/payments": "payments",
  "#/ai": "ai",
  "#/integrations": "integrations",
  "#/firm-settings": "firm-settings",
};

export function parseRoute(hash: string): Route {
  let m = /^#\/cases\/([a-z0-9-]+)/.exec(hash);
  if (m) return { page: "case", caseId: m[1]! };
  m = /^#\/portal\/([a-z0-9_]+)/.exec(hash);
  if (m) return { page: "portal", token: m[1]! };
  m = /^#\/reports(?:\/([a-z0-9-]+))?/.exec(hash);
  if (m) return m[1] ? { page: "reports", caseId: m[1] } : { page: "reports" };
  m = /^#\/petitions(?:\/([a-z0-9_-]+))?/.exec(hash);
  if (m) return m[1] ? { page: "petitions", id: m[1] } : { page: "petitions" };
  m = /^#\/mailbox(?:\/([a-z0-9-]+))?/.exec(hash);
  if (m) return m[1] ? { page: "mailbox", caseId: m[1] } : { page: "mailbox" };
  const base = hash.split("?")[0]!;
  const simple = SIMPLE[base];
  return simple ? ({ page: simple } as Route) : { page: "home" };
}

function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseRoute(location.hash));
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return route;
}

export function App() {
  const route = useRoute();
  if (route.page === "portal") return <Portal token={route.token} />;
  return <Firm route={route} />;
}

function Firm({ route }: { route: Exclude<Route, { page: "portal" }> }) {
  const [asOf, setAsOf] = useState<string | null>(null);
  const [data, setData] = useState<CheckResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkedAt, setCheckedAt] = useState(0);
  const [nonce, setNonce] = useState(0);
  const [query, setQuery] = useState("");
  const [tour, dispatchTour] = useReducer(tourReducer, { open: false, i: 0 });

  useEffect(() => {
    let live = true;
    setChecking(true);
    runCheck(asOf)
      .then((d) => {
        if (!live) return;
        setData(d);
        setError(null);
        setCheckedAt(Date.now());
      })
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => live && setChecking(false));
    return () => {
      live = false;
    };
  }, [asOf, nonce]);

  const recheck = useCallback(() => setNonce((n) => n + 1), []);
  const startTour = useCallback(() => dispatchTour("start"), []);
  const answer = useCallback(
    (caseId: string, key: string, a: Confirmation | null) => {
      call("POST", "/api/confirm", { caseId, key, answer: a })
        .then(recheck)
        .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    },
    [recheck],
  );

  const state = useMemo<AppState | null>(() => {
    if (!data) return null;
    const confirmations: Confirmations = Object.fromEntries(data.cases.map((c) => [c.caseId, c.confirmations]));
    return { data, route, asOf: data.asOf, setAsOf, paused: data.asOf !== data.today, confirmations, answer, recheck, checking, checkedAt, query, setQuery, startTour };
  }, [data, route, answer, recheck, checking, checkedAt, query, startTour]);

  let page;
  if (!state) {
    page = error ? (
      <div className="content">
        <div className="banner error">
          <div>
            <b>Couldn't load the cases</b>
            <p>{error}</p>
          </div>
        </div>
      </div>
    ) : (
      <div className="loading">
        <LoaderCircle className="spin" size={20} /> Checking cases…
      </div>
    );
  } else {
    switch (route.page) {
      case "case":
        page = <CasePage caseId={route.caseId} />;
        break;
      case "library":
        page = <Library />;
        break;
      case "import":
        page = <Import />;
        break;
      case "reports":
        page = <Reports caseId={route.caseId} />;
        break;
      case "outreach":
        page = <Outreach />;
        break;
      case "leads":
        page = <Leads />;
        break;
      case "petitions":
        page = <Petitions id={route.id} />;
        break;
      case "court":
        page = <Court />;
        break;
      case "inbox":
        page = <InboxPage />;
        break;
      case "mailbox":
        page = <Mailbox caseId={route.caseId} />;
        break;
      case "firm-settings":
        page = <FirmSettings />;
        break;
      case "payments":
        page = <Payments />;
        break;
      case "ai":
        page = <AiActivity />;
        break;
      case "integrations":
        page = <Integrations />;
        break;
      default:
        page = <Home />;
    }
  }

  return (
    <div className="app">
      <Rail route={route} data={data} />
      <main className="main">{state ? <AppContext.Provider value={state}>{page}</AppContext.Provider> : page}</main>
      <Tour state={tour} dispatch={dispatchTour} />
    </div>
  );
}
