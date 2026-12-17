import { useState } from "react";
import { CalendarClock, ChevronRight, FileText, Gavel, Send } from "lucide-react";
import { call } from "../api.ts";
import type { CourtStatus, Petition } from "../api.ts";
import { daysBetween, fmtDay, initials, nameOf, plural, REMEDY, type Tone } from "../lib.ts";
import { Content, PAUSED_REASON, PausedReason, Pill, Top, useApp } from "../ui.tsx";

const COURT: Record<CourtStatus, { tone: Tone; text: string }> = {
  draft: { tone: "grey", text: "Draft" },
  ready: { tone: "violet", text: "Ready to file" },
  filed: { tone: "blue", text: "Filed" },
  hearing_set: { tone: "amber", text: "Hearing set" },
  granted: { tone: "green", text: "Granted" },
  denied: { tone: "pink", text: "Denied" },
};

const ORDER: Record<CourtStatus, number> = { draft: 0, ready: 1, filed: 2, hearing_set: 3, granted: 4, denied: 5 };

/** "in 3 days" / "9 days ago" from the day the app is judging as of. */
function whenHearing(asOf: string, d: string): string {
  const n = daysBetween(asOf, d);
  if (n === 0) return "today";
  return n > 0 ? `in ${plural(n, "day")}` : `${plural(-n, "day")} ago`;
}

export function Court() {
  const { data, asOf, recheck, paused } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<{ id: string; kind: "filed" | "hearing"; date: string; cause: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rows = data.cases
    .flatMap((c) => c.lead.petitions.map((p) => ({ c, p })))
    .sort((a, b) => ORDER[a.p.status] - ORDER[b.p.status] || nameOf(a.c).localeCompare(nameOf(b.c)));

  const readyToFile = rows.filter(({ p }) => p.status === "draft" || p.status === "ready").length;
  const filed = rows.filter(({ p }) => p.status === "filed").length;
  const hearings = rows.filter(({ p }) => p.status === "hearing_set");
  const nextHearing = hearings.map(({ p }) => p.hearingOn).filter((d): d is string => !!d).sort()[0];
  const granted = rows.filter(({ p }) => p.status === "granted").length;
  const denied = rows.filter(({ p }) => p.status === "denied").length;

  const send = async (p: Petition, status: CourtStatus, extra: { date?: string; causeNumber?: string } = {}) => {
    setError(null);
    setBusy(p.id);
    try {
      await call("POST", `/api/petitions/${encodeURIComponent(p.id)}/status`, { status, ...extra });
      setForm(null);
      recheck();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const openForm = (p: Petition, kind: "filed" | "hearing") => setForm({ id: p.id, kind, date: asOf, cause: "" });

  return (
    <>
      <Top title="Court tracker" sub="Every petition from draft to the judge's order" />
      <Content>
        <div className="grid-kpi">
          <Kpi label="Ready to file" icon={<FileText size={17} color="#0B9F8A" />} tint="#E3F6F2" value={readyToFile} sub="Drafts and approved petitions" delay={0} />
          <Kpi label="Filed and waiting" icon={<Send size={17} color="#0369A1" />} tint="#E2F3FE" value={filed} sub="With the court, no hearing yet" delay={80} />
          <Kpi
            label="Hearings set"
            icon={<CalendarClock size={17} color="#B45309" />}
            tint="#FFF3DC"
            value={hearings.length}
            sub={nextHearing ? `Next: ${fmtDay(nextHearing)}` : "None set"}
            delay={160}
          />
          <Kpi label="Decided" icon={<Gavel size={17} color="#047857" />} tint="#E3F8EF" value={granted + denied} sub={`${granted} granted, ${denied} denied`} delay={240} />
        </div>

        <section className="card" data-tour="court">
          <div className="card-head">
            <div>
              <h2>All petitions</h2>
              <p>{rows.length ? `${plural(rows.length, "petition")} across ${plural(new Set(rows.map(({ c }) => c.caseId)).size, "client")}` : "Nothing has been drafted yet"}</p>
            </div>
            {paused && <PausedReason />}
          </div>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th style={{ width: "17%" }}>Client</th>
                  <th style={{ width: "22%" }}>Petition</th>
                  <th style={{ width: "20%" }}>Status</th>
                  <th style={{ width: "12%" }}>Filed on</th>
                  <th style={{ width: "15%" }}>Hearing</th>
                  <th style={{ width: "14%" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ c, p }) => {
                  const rowBusy = busy === p.id;
                  const filedOn = p.history.find((h) => h.status === "filed")?.date;
                  const decidedOn = [...p.history].reverse().find((h) => h.status === p.status);
                  const open = form?.id === p.id ? form : null;
                  const saveDisabled = rowBusy || !open?.date;
                  return (
                    <tr key={p.id} style={{ cursor: "default" }}>
                      <td>
                        <a className="who" href={`#/cases/${c.caseId}`} style={{ color: "inherit" }}>
                          <span className="avatar">{initials(nameOf(c))}</span>
                          {nameOf(c)}
                        </a>
                      </td>
                      <td>
                        {REMEDY[p.remedy]}
                        <span className="cell-sub">{p.cite}</span>
                        {p.causeNumber && <span className="cell-sub">Cause {p.causeNumber}</span>}
                      </td>
                      <td>
                        <Pill tone={COURT[p.status].tone}>{COURT[p.status].text}</Pill>
                        {(p.status === "granted" || p.status === "denied") && decidedOn && (
                          <span className="cell-sub">Decided {fmtDay(decidedOn.date ?? decidedOn.at.slice(0, 10))}</span>
                        )}
                        <details className="details">
                          <summary>
                            <ChevronRight size={14} /> History
                          </summary>
                          <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 12.5, color: "var(--muted)", lineHeight: 1.6, fontWeight: 400 }}>
                            {p.history.map((h, i) => (
                              <li key={i}>
                                {fmtDay(h.at.slice(0, 10))} · {COURT[h.status].text}
                                {h.date && ` · ${fmtDay(h.date)}`}
                                {h.note && ` · ${h.note}`}
                              </li>
                            ))}
                          </ul>
                        </details>
                      </td>
                      <td>{filedOn ? fmtDay(filedOn) : "-"}</td>
                      <td>
                        {p.hearingOn ? (
                          <>
                            {fmtDay(p.hearingOn)}
                            <span className="cell-sub">{whenHearing(asOf, p.hearingOn)}</span>
                          </>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td>
                        {open ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 190 }}>
                            <input
                              type="date"
                              aria-label={open.kind === "hearing" ? "Hearing date" : "Filed date"}
                              value={open.date}
                              onChange={(e) => setForm({ ...open, date: e.target.value })}
                              style={{ height: 32, padding: "0 8px", fontSize: 13, border: "1px solid var(--line-2)", borderRadius: 8, background: "#fff" }}
                            />
                            {open.kind === "filed" && (
                              <input
                                type="text"
                                aria-label="Court cause no."
                                placeholder="Court cause no."
                                value={open.cause}
                                onChange={(e) => setForm({ ...open, cause: e.target.value })}
                                style={{ height: 32, padding: "0 8px", fontSize: 13, border: "1px solid var(--line-2)", borderRadius: 8, background: "#fff" }}
                              />
                            )}
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                className="btn primary small"
                                type="button"
                                disabled={saveDisabled || paused}
                                title={paused ? PAUSED_REASON : undefined}
                                onClick={() =>
                                  open.kind === "hearing"
                                    ? send(p, "hearing_set", { date: open.date })
                                    : send(p, "filed", { date: open.date, ...(open.cause.trim() ? { causeNumber: open.cause.trim() } : {}) })
                                }
                              >
                                Save
                              </button>
                              <button className="btn small" type="button" disabled={rowBusy} onClick={() => setForm(null)}>
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            {p.status === "draft" && (
                              <>
                                <a className="btn small" href={`#/petitions/${encodeURIComponent(p.id)}`}>
                                  Open draft
                                </a>
                                <button className="btn small" type="button" disabled={rowBusy || paused} title={paused ? PAUSED_REASON : undefined} onClick={() => send(p, "ready")}>
                                  Mark ready
                                </button>
                              </>
                            )}
                            {p.status === "ready" && (
                              <button className="btn small" type="button" disabled={rowBusy || paused} title={paused ? PAUSED_REASON : undefined} onClick={() => openForm(p, "filed")}>
                                Mark filed
                              </button>
                            )}
                            {p.status === "filed" && (
                              <>
                                <button className="btn small" type="button" disabled={rowBusy || paused} title={paused ? PAUSED_REASON : undefined} onClick={() => openForm(p, "hearing")}>
                                  Set hearing
                                </button>
                                <button className="btn small" type="button" disabled={rowBusy || paused} title={paused ? PAUSED_REASON : undefined} onClick={() => send(p, "granted", { date: asOf })}>
                                  Granted
                                </button>
                                <button className="btn small" type="button" disabled={rowBusy || paused} title={paused ? PAUSED_REASON : undefined} onClick={() => send(p, "denied", { date: asOf })}>
                                  Denied
                                </button>
                              </>
                            )}
                            {p.status === "hearing_set" && (
                              <>
                                <button className="btn small" type="button" disabled={rowBusy || paused} title={paused ? PAUSED_REASON : undefined} onClick={() => send(p, "granted", { date: asOf })}>
                                  Granted
                                </button>
                                <button className="btn small" type="button" disabled={rowBusy || paused} title={paused ? PAUSED_REASON : undefined} onClick={() => send(p, "denied", { date: asOf })}>
                                  Denied
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="empty">
                      No petitions yet. Draft one on the Petitions page once a client is eligible.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {error && <div style={{ padding: "10px 18px", borderTop: "1px solid var(--line)", fontSize: 13, color: "#D4351C" }}>{error}</div>}
          <div className="table-foot">
            <span>{rows.length ? `Showing ${plural(rows.length, "petition")}` : "None yet"}</span>
            <span>Click a client to open the case</span>
          </div>
        </section>
      </Content>
    </>
  );
}

function Kpi({ label, icon, tint, value, sub, delay }: { label: string; icon: React.ReactNode; tint: string; value: number | string; sub: string; delay: number }) {
  return (
    <section className="card kpi" style={{ animationDelay: `${delay}ms` }}>
      <div className="kpi-top">
        <span>{label}</span>
        <span className="kpi-icon" style={{ background: tint }}>
          {icon}
        </span>
      </div>
      <div className="kpi-value">{value}</div>
      <p>{sub}</p>
    </section>
  );
}
