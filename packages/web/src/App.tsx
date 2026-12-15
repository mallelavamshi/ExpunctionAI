import { useCallback, useEffect, useMemo, useState } from "react";
import { LoaderCircle } from "lucide-react";
import type { Confirmation } from "@expunction/judge";
import { runCheck, type CheckResponse, type Confirmations } from "./api.ts";
import { CasePage } from "./pages/CasePage.tsx";
import { Home } from "./pages/Home.tsx";
import { Library } from "./pages/Library.tsx";
import { AppContext, Sidebar, type AppState, type Route } from "./ui.tsx";

function parseRoute(hash: string): Route {
  const m = /^#\/cases\/([a-z0-9-]+)/.exec(hash);
  if (m) return { page: "case", caseId: m[1]! };
  if (hash.startsWith("#/library")) return { page: "library" };
  return { page: "home" };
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
  const [asOf, setAsOf] = useState<string | null>(null);
  const [confirmations, setConfirmations] = useState<Confirmations>({});
  const [data, setData] = useState<CheckResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkedAt, setCheckedAt] = useState(0);
  const [nonce, setNonce] = useState(0);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let live = true;
    setChecking(true);
    runCheck(asOf, confirmations)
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
  }, [asOf, confirmations, nonce]);

  const answer = useCallback((caseId: string, key: string, a: Confirmation | null) => {
    setConfirmations((prev) => {
      const forCase = { ...prev[caseId] };
      if (a) forCase[key] = a;
      else delete forCase[key];
      return { ...prev, [caseId]: forCase };
    });
  }, []);

  const state = useMemo<AppState | null>(
    () =>
      data && {
        data,
        asOf: data.asOf,
        setAsOf,
        confirmations,
        answer,
        recheck: () => setNonce((n) => n + 1),
        checking,
        checkedAt,
        query,
        setQuery,
      },
    [data, confirmations, answer, checking, checkedAt, query],
  );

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
  } else if (route.page === "case") page = <CasePage caseId={route.caseId} />;
  else if (route.page === "library") page = <Library />;
  else page = <Home />;

  return (
    <div className="app">
      <Sidebar route={route} data={data} />
      <main className="main">{state ? <AppContext.Provider value={state}>{page}</AppContext.Provider> : page}</main>
    </div>
  );
}
