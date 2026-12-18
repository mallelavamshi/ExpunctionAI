import { useCallback, useEffect, useState } from "react";
import { CircleCheck, CircleX, FileText, FolderOpen, LoaderCircle, ScanText } from "lucide-react";
import { call } from "../api.ts";
import { dayOf, fmtShort, plural } from "../lib.ts";
import { Content, PAUSED_REASON, PausedReason, Pill, Top, useApp } from "../ui.tsx";

type Folder = { caseId: string; files: string[]; imported: boolean; running: boolean };

/** Read a new client's folder of PDFs with Nexus Auto; the result joins the case library. */
export function Import() {
  const { data, asOf, recheck, paused } = useApp();
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const jobs = data.firm.imports;
  const running = jobs.some((j) => j.status === "running");
  const nexus = data.firm.nexusConfigured;
  const importsLeft = data.firm.limits?.importsLeft ?? 0;
  const IMPORTS_USED = "Today's imports are used. They reset at midnight US Central time.";
  const importNote = !nexus
    ? data.firm.hosted
      ? "Reading new files needs the site's Nexus key, which isn't set right now. Everything already read works as usual."
      : "To read new files, put your Nexus key in packages/web/.dev.vars as NEXUS_API_KEY (see .dev.vars.example), then restart pnpm dev."
    : importsLeft > 0
      ? `${importsLeft} of 3 imports left today`
      : IMPORTS_USED;

  const load = useCallback(() => {
    call<{ folders: Folder[] }>("GET", "/api/imports/folders")
      .then((r) => setFolders(r.folders))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(load, [load]);

  // While a folder is being read, refresh every 1.5 s to show progress.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      recheck();
      load();
    }, 1500);
    return () => clearInterval(t);
  }, [running, recheck, load]);

  const start = async (caseId: string) => {
    setError(null);
    try {
      await call("POST", "/api/imports", { caseId });
      recheck();
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <Top title="Import" sub="Read a client's file of PDFs with Nexus Auto, then check it like any other case" />
      <Content>
        <section className="card" data-tour="import">
          <div className="card-head">
            <div>
              <h2>Folders waiting to be read</h2>
              <p>
                Each folder is one client's file, its pages prepared ahead of time. Nexus Auto sorts every page, reads the facts, and code checks each
                quote against the page.
              </p>
            </div>
            {paused && <PausedReason />}
          </div>
          <p className="row-sub" style={{ padding: "0 18px 12px", margin: 0 }}>
            {importNote}
          </p>
          <div className="rows">
            {folders === null && !error && (
              <p className="empty" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <LoaderCircle size={15} className="spin" /> Looking…
              </p>
            )}
            {folders?.map((f) => (
              <div key={f.caseId} className="row">
                <span className="row-icon" style={{ background: "#E3F6F2" }}>
                  <FolderOpen size={17} color="#0B9F8A" />
                </span>
                <div className="row-main">
                  <div className="row-title">{f.caseId}</div>
                  <div className="row-sub">
                    {plural(f.files.length, "PDF")}: {f.files.join(", ")}
                  </div>
                </div>
                {f.imported ? (
                  <a className="btn small" href={`#/cases/${f.caseId}`}>
                    <CircleCheck size={15} color="#047857" /> Open case
                  </a>
                ) : f.running ? (
                  <Pill tone="violet">
                    <LoaderCircle size={12} className="spin" /> Reading…
                  </Pill>
                ) : (
                  <button
                    className="btn primary small"
                    type="button"
                    disabled={!nexus || importsLeft === 0 || paused}
                    onClick={() => start(f.caseId)}
                    title={paused ? PAUSED_REASON : !nexus ? "NEXUS_API_KEY is not set" : importsLeft === 0 ? IMPORTS_USED : ""}
                  >
                    <ScanText size={15} /> Read with Nexus Auto
                  </button>
                )}
              </div>
            ))}
            {folders?.length === 0 && <p className="empty">No folders waiting to be read.</p>}
          </div>
          {error && <p className="err" style={{ padding: "0 18px 14px" }}>{error}</p>}
        </section>
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Recent imports</h2>
              <p>What Nexus Auto did, step by step.</p>
            </div>
          </div>
          <div className="rows">
            {jobs.map((j) => (
              <div key={j.id} className="row" style={{ alignItems: "flex-start" }}>
                <span className="row-icon" style={{ background: j.status === "failed" ? "#FDE9E5" : "#E3F8EF" }}>
                  {j.status === "running" ? <LoaderCircle size={16} className="spin" color="#0B9F8A" /> : j.status === "failed" ? <CircleX size={16} color="#D4351C" /> : <FileText size={16} color="#047857" />}
                </span>
                <div className="row-main">
                  <div className="row-title">
                    {j.status === "done" ? <a href={`#/cases/${j.caseId}`}>{j.caseId}</a> : j.caseId}
                  </div>
                  <div className="row-sub">
                    Started {fmtShort(dayOf(j.startedAt), asOf)} · {j.status === "running" ? "reading" : j.status}
                    {j.error && ` · ${j.error}`}
                  </div>
                  <ol className="mono" style={{ margin: "8px 0 0", paddingLeft: 18, color: "var(--muted)", lineHeight: 1.6 }}>
                    {j.progress.slice(-12).map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ol>
                </div>
              </div>
            ))}
            {jobs.length === 0 && <p className="empty">Nothing imported yet.</p>}
          </div>
        </section>
      </Content>
    </>
  );
}
