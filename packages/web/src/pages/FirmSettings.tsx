import { useState } from "react";
import { ExternalLink, Plus, Save, Trash2 } from "lucide-react";
import { call, type Directory } from "../api.ts";
import { Content, PAUSED_REASON, PausedReason, Pill, Top, useApp } from "../ui.tsx";
import { titleCase } from "../../server/directory.ts";

type Row = { key: string; mail: string; email: string; source: string };

/** Keys are stored lower case for matching; show them as petitions print agency names. */
const rowsOf = (d: Directory): Row[] => Object.entries(d.agencies).map(([key, a]) => ({ key: titleCase(key), ...a }));
const isUrl = (s: string) => /^https?:\/\//.test(s.trim());

/** The bar number and agency addresses a petition fills its blanks from. */
export function FirmSettings() {
  const { data, recheck, paused } = useApp();
  const directory = data.firm.directory;
  const [seen, setSeen] = useState(JSON.stringify(directory));
  const [barNumber, setBarNumber] = useState(directory.barNumber);
  const [rows, setRows] = useState<Row[]>(rowsOf(directory));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The server's directory (after a save or a recheck) replaces what's on screen.
  const sig = JSON.stringify(directory);
  if (seen !== sig) {
    setSeen(sig);
    setBarNumber(directory.barNumber);
    setRows(rowsOf(directory));
    setNote(null);
  }

  const set = (i: number, part: Partial<Row>) => {
    setNote(null);
    setRows((rs) => rs.map((r, n) => (n === i ? { ...r, ...part } : r)));
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const agencies: Record<string, { mail: string; email: string; source: string }> = {};
      for (const r of rows) {
        const key = r.key.trim();
        if (!key) continue;
        agencies[key] = { mail: r.mail.trim(), email: r.email.trim(), source: r.source.trim() };
      }
      await call("PUT", "/api/directory", { barNumber: barNumber.trim(), agencies });
      setNote("Saved");
      recheck();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Top title="Firm settings" sub="The bar number and agency addresses petitions are filled from" />
      <Content>
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Firm directory</h2>
              <p>Petitions fill each agency's address from here. An address starts with the office's name, as on the envelope.</p>
            </div>
            {paused && <PausedReason />}
          </div>
          <div className="card-body">
            <label className="field" style={{ maxWidth: 320 }}>
              Bar number
              <input className="input" value={barNumber} onChange={(e) => (setBarNumber(e.target.value), setNote(null))} />
            </label>
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table className="t">
                <thead>
                  <tr>
                    <th style={{ width: "24%" }}>Agency</th>
                    <th style={{ width: "36%" }}>Envelope address</th>
                    <th style={{ width: "17%" }}>E-mail</th>
                    <th style={{ width: "17%" }}>Source</th>
                    <th style={{ width: "6%" }} aria-label="Remove row" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}>
                      <td>
                        <input className="input" aria-label="Agency name" value={r.key} onChange={(e) => set(i, { key: e.target.value })} />
                      </td>
                      <td>
                        <input className="input" aria-label="Envelope address" value={r.mail} onChange={(e) => set(i, { mail: e.target.value })} />
                      </td>
                      <td>
                        <input className="input" aria-label="Agency e-mail" value={r.email} onChange={(e) => set(i, { email: e.target.value })} placeholder="may be blank" />
                      </td>
                      <td>
                        <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <input className="input" aria-label="Source URL" value={r.source} onChange={(e) => set(i, { source: e.target.value })} />
                          {isUrl(r.source) && (
                            <a className="src" href={r.source.trim()} target="_blank" rel="noreferrer" title="Open the source">
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </span>
                      </td>
                      <td>
                        <button className="btn ghost small" type="button" onClick={() => (setNote(null), setRows((rs) => rs.filter((_, n) => n !== i)))} title="Remove this agency">
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="empty">
                        No agencies yet. Petitions leave an agency's address blank until it is filled here.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="actions" style={{ marginTop: 12 }}>
              <button className="btn small" type="button" onClick={() => (setNote(null), setRows((rs) => [...rs, { key: "", mail: "", email: "", source: "" }]))}>
                <Plus size={15} /> Add agency
              </button>
            </div>
          </div>
        </section>
        <div className="actions" style={{ padding: "0 4px" }}>
          <button className="btn primary small" type="button" disabled={busy || paused} title={paused ? PAUSED_REASON : undefined} onClick={save}>
            {busy ? "Saving…" : (<><Save size={15} /> Save</>)}
          </button>
          {note === "Saved" && !error && <Pill tone="green">Saved</Pill>}
          {error && <p className="err">{error}</p>}
        </div>
      </Content>
    </>
  );
}
