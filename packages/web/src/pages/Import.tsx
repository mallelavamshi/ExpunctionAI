import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { CircleCheck, CircleX, CloudUpload, FileImage, FileText, FolderOpen, LoaderCircle, ScanText, X } from "lucide-react";
import { call } from "../api.ts";
import { dayOf, fmtShort, plural } from "../lib.ts";
import { Content, PAUSED_REASON, PausedReason, Pill, Top, useApp } from "../ui.tsx";
import { checkAll, inspectFile, prepareFiles, sendUpload, type Chosen } from "../upload/prepare.ts";

type Folder = { caseId: string; files: string[]; imported: boolean; running: boolean };

const mb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/**
 * A new client's papers from the lawyer's computer or phone: PDFs, photos and scans. The browser
 * prepares every page (src/upload/prepare.ts), the Worker keeps them and Nexus Auto reads them.
 */
function UploadPapers({ blocked, note }: { blocked: string | null; note: string }) {
  const { data, recheck, paused } = useApp();
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<(Chosen & { key: number })[]>([]);
  const [looking, setLooking] = useState(0);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const nextKey = useRef(0);
  const job = jobId ? data.firm.imports.find((j) => j.id === jobId) : undefined;
  const tooMuch = chosen.length ? checkAll(chosen) : null;
  const busy = step !== null || looking > 0;

  const add = async (files: File[]) => {
    setError(null);
    setLooking((n) => n + files.length);
    const problems: string[] = [];
    for (const file of files) {
      try {
        const c = await inspectFile(file);
        setChosen((list) => [...list, { ...c, key: nextKey.current++ }]);
      } catch (e) {
        problems.push(e instanceof Error ? e.message : String(e));
      } finally {
        setLooking((n) => n - 1);
      }
    }
    if (problems.length) setError(problems.join(" "));
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!blocked && !busy) void add([...e.dataTransfer.files]);
  };

  const read = async () => {
    setError(null);
    try {
      const pages = chosen.reduce((n, c) => n + c.pages, 0);
      let done = 0;
      setStep(`Preparing page 1 of ${pages}…`);
      const prepared = await prepareFiles(chosen, () => setStep(`Preparing page ${Math.min(++done + 1, pages)} of ${pages}…`));
      setStep("Sending…");
      const started = await sendUpload(name, prepared);
      setJobId(started.id);
      setName("");
      setChosen([]);
      recheck();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStep(null);
    }
  };

  const cantRead = blocked ?? (!name.trim() ? "Type the client's name first." : chosen.length === 0 ? "Add the client's papers first." : tooMuch);

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Upload a client's papers</h2>
          <p>PDFs, or photos and scans as JPG or PNG: everything for one client, up to 20 files and 60 pages.</p>
        </div>
        {paused && <PausedReason />}
      </div>
      <p className="row-sub" style={{ padding: "0 18px 12px", margin: 0 }}>
        {note}
      </p>
      <div style={{ padding: "0 18px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
        <label className="field" style={{ maxWidth: 360 }}>
          Client's name
          <input className="input" value={name} placeholder="First and last name" autoComplete="off" disabled={!!blocked || busy} onChange={(e) => setName(e.target.value)} />
        </label>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
          style={{
            border: `1.5px dashed ${over ? "var(--accent)" : "var(--line-2)"}`,
            background: over ? "var(--accent-soft)" : "transparent",
            borderRadius: 10,
            padding: "18px 16px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <CloudUpload size={22} color="#0B9F8A" />
          <span className="row-sub" style={{ margin: 0, flex: 1, minWidth: 180 }}>
            Drop the files here, or choose them. On a phone you can take a photo of each page.
          </span>
          <button className="btn small" type="button" disabled={!!blocked || busy} onClick={() => input.current?.click()} title={blocked ?? ""}>
            Choose files
          </button>
          <input
            ref={input}
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png"
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              void add(files);
            }}
          />
        </div>
        {(chosen.length > 0 || looking > 0) && (
          <div className="rows" style={{ border: "1px solid var(--line)", borderRadius: 10 }}>
            {chosen.map((c) => (
              <div key={c.key} className="row" style={{ padding: "8px 12px" }}>
                {c.kind === "pdf" ? <FileText size={16} color="#646983" /> : <FileImage size={16} color="#646983" />}
                <div className="row-main">
                  <div className="row-title clip">{c.file.name}</div>
                  <div className="row-sub">
                    {plural(c.pages, "page")} · {mb(c.file.size)}
                  </div>
                </div>
                <button className="btn ghost small" type="button" aria-label={`Remove ${c.file.name}`} title="Remove" disabled={busy} onClick={() => setChosen((list) => list.filter((x) => x.key !== c.key))}>
                  <X size={14} />
                </button>
              </div>
            ))}
            {looking > 0 && (
              <p className="empty" style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 12px" }}>
                <LoaderCircle size={15} className="spin" /> Opening {plural(looking, "file")}…
              </p>
            )}
          </div>
        )}
        <p className="row-sub" style={{ margin: 0 }}>
          Nexus Auto reads every page; scans and photos are read from the image, and anything it can't read is left for you to type.
        </p>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button className="btn primary small" type="button" disabled={!!cantRead || busy || paused} onClick={read} title={paused ? PAUSED_REASON : cantRead ?? ""}>
            {step ? <LoaderCircle size={15} className="spin" /> : <ScanText size={15} />} Read with Nexus Auto
          </button>
          {step && <span className="row-sub" style={{ margin: 0 }}>{step}</span>}
        </div>
        {tooMuch && <p className="err" style={{ margin: 0 }}>{tooMuch}</p>}
        {error && <p className="err" style={{ margin: 0 }}>{error}</p>}
        {job && (
          <div className="row" style={{ border: "1px solid var(--line)", borderRadius: 10, alignItems: "flex-start" }}>
            <span className="row-icon" style={{ background: job.status === "failed" ? "#FDE9E5" : "#E3F8EF" }}>
              {job.status === "running" ? <LoaderCircle size={16} className="spin" color="#0B9F8A" /> : job.status === "failed" ? <CircleX size={16} color="#D4351C" /> : <CircleCheck size={16} color="#047857" />}
            </span>
            <div className="row-main">
              <div className="row-title">{job.status === "running" ? `Reading ${job.caseId}…` : job.status === "done" ? `${job.caseId} is read` : `${job.caseId} wasn't read`}</div>
              <div className="row-sub">{job.status === "failed" ? job.error : job.progress.at(-1) ?? "Starting…"}</div>
            </div>
            {job.status === "done" && (
              <a className="btn small" href={`#/cases/${job.caseId}`}>
                <CircleCheck size={15} color="#047857" /> Open case
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** Read a new client's papers with Nexus Auto, uploaded or from a waiting folder; the result joins the case library. */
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
      <Top title="Import" sub="Read a client's papers with Nexus Auto, then check them like any other case" />
      <Content>
        <UploadPapers blocked={!nexus ? importNote : importsLeft === 0 ? IMPORTS_USED : null} note={importNote} />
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
                    {j.folder === "upload" ? "Uploaded" : "Started"} {fmtShort(dayOf(j.startedAt), asOf)} · {j.status === "running" ? "reading" : j.status}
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
