import { useEffect, useState } from "react";
import { CalendarClock, ExternalLink, FileText, Gavel, Send } from "lucide-react";
import { call } from "../api.ts";
import type { CaseView, CourtStatus, LetterView, Petition } from "../api.ts";
import { dayOf, daysBetween, fmtDay, initials, plural, nameOf, type Tone, REMEDY } from "../lib.ts";
import { Content, ListRow, PAUSED_REASON, PausedReason, Pill, Top, useApp } from "../ui.tsx";

const COURT: Record<CourtStatus, { tone: Tone; text: string }> = {
  draft: { tone: "grey", text: "In progress" },
  ready: { tone: "violet", text: "Approved, to file" },
  filed: { tone: "blue", text: "Filed" },
  hearing_set: { tone: "amber", text: "Hearing set" },
  granted: { tone: "green", text: "Granted" },
  denied: { tone: "pink", text: "Denied" },
};

const ORDER: Record<CourtStatus, number> = {
  draft: 0,
  ready: 1,
  filed: 2,
  hearing_set: 3,
  granted: 4,
  denied: 5,
};

/** "in 3 days" / "9 days ago" from the day the app is judging as of. */
function whenHearing(asOf: string, d: string): string {
  const n = daysBetween(asOf, d);
  if (n === 0) return "today";
  return n > 0 ? `in ${plural(n, "day")}` : `${plural(-n, "day")} ago`;
}

/** "#/court?open=<petition id>" */
const openFromHash = (hash: string): string | null => new URLSearchParams(hash.split("?")[1] ?? "").get("open");

export function Court() {
  const { data } = useApp();
  const rows = data.cases.flatMap((c) => c.lead.petitions);
  const approved = rows.filter((p) => p.status === "ready").length;
  const filed = rows.filter((p) => p.status === "filed").length;
  const hearings = rows.filter((p) => p.status === "hearing_set");
  const nextHearing = hearings
    .map((p) => p.hearingOn)
    .filter((d): d is string => !!d)
    .sort()[0];
  const granted = rows.filter((p) => p.status === "granted").length;
  const denied = rows.filter((p) => p.status === "denied").length;

  return (
    <>
      <Top title="Court tracker" sub="Every approved petition, from filing to the judge's order" />
      <Content>
        <div className="grid-kpi">
          <Kpi label="Approved, to file" icon={<FileText size={17} color="#0B9F8A" />} tint="#E3F6F2" value={approved} sub="Approved on the Petitions page" delay={0} />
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
        <CourtList initialOpen={openFromHash(location.hash)} />
      </Content>
    </>
  );
}

/** One line per approved or filed petition; a line opens to record what the court did. Drafts stay on Petitions. */
export function CourtList({ initialOpen = null }: { initialOpen?: string | null }) {
  const { data, paused } = useApp();
  const [openId, setOpenId] = useState<string | null>(initialOpen);
  const all = data.cases.flatMap((c) => c.lead.petitions.map((p) => ({ c, p })));
  const inProgress = all.filter(({ p }) => p.status === "draft").length;
  const rows = all.filter(({ p }) => p.status !== "draft").sort((a, b) => ORDER[a.p.status] - ORDER[b.p.status] || nameOf(a.c).localeCompare(nameOf(b.c)));

  return (
    <section className="card" data-tour="court">
      <div className="card-head">
        <div>
          <h2>Petitions with the court</h2>
          <p>
            {rows.length
              ? `${plural(rows.length, "petition")} across ${plural(new Set(rows.map(({ c }) => c.caseId)).size, "client")}. Open one to record the filing, a hearing or the order.`
              : "Nothing approved yet."}
            {inProgress > 0 && (
              <>
                {" "}
                <a href="#/petitions?tab=progress">{plural(inProgress, "petition")} in progress</a> on the Petitions page.
              </>
            )}
          </p>
        </div>
        {paused && <PausedReason />}
      </div>
      <div className="lrows">
        {rows.map(({ c, p }) => (
          <ListRow
            key={p.id}
            id={p.id}
            label={`${nameOf(c)}'s ${REMEDY[p.remedy].toLowerCase()} petition`}
            lead={<span className="avatar">{initials(nameOf(c))}</span>}
            title={nameOf(c)}
            sub={
              <>
                {REMEDY[p.remedy]} · {p.cite}
                {p.causeNumber && ` · Cause ${p.causeNumber}`}
                {p.status === "hearing_set" && p.hearingOn && ` · Hearing ${fmtDay(p.hearingOn)}`}
              </>
            }
            right={<Pill tone={COURT[p.status].tone}>{COURT[p.status].text}</Pill>}
            open={openId === p.id}
            onOpen={() => setOpenId(openId === p.id ? null : p.id)}
          >
            <CourtPanel c={c} p={p} />
          </ListRow>
        ))}
        {rows.length === 0 && <p className="empty">Approve a petition on the Petitions page and it shows here, ready to file.</p>}
      </div>
    </section>
  );
}

const DATE_STYLE = {
  height: 32,
  padding: "0 8px",
  fontSize: 13,
  border: "1px solid var(--line-2)",
  borderRadius: 8,
  background: "#fff",
} as const;

function CourtPanel({ c, p }: { c: CaseView; p: Petition }) {
  const { asOf, recheck, paused } = useApp();
  const [date, setDate] = useState(p.status === "hearing_set" && p.hearingOn && p.hearingOn <= asOf ? p.hearingOn : asOf);
  const [cause, setCause] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (status: CourtStatus, extra: { date?: string; causeNumber?: string } = {}) => {
    setError(null);
    setBusy(status);
    try {
      await call("POST", `/api/petitions/${encodeURIComponent(p.id)}/status`, {
        status,
        ...extra,
      });
      recheck();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const off = !!busy || paused || !date;
  const tip = paused ? PAUSED_REASON : undefined;
  const filedOn = p.history.find((h) => h.status === "filed")?.date;
  // The first entry with the decided status: letters sent after a grant are recorded under "granted" too.
  const decided = p.history.find((h) => h.status === p.status);

  return (
    <div className="panel-body">
      {p.status === "ready" && (
        <div className="court-form">
          <label>
            Filed on <input type="date" aria-label="Filed date" value={date} onChange={(e) => setDate(e.target.value)} style={DATE_STYLE} />
          </label>
          <label>
            Court cause no. <input type="text" aria-label="Court cause no." placeholder="e.g. 2026-CV-0417" value={cause} onChange={(e) => setCause(e.target.value)} style={DATE_STYLE} />
          </label>
          <button
            className="btn primary small"
            type="button"
            disabled={off}
            title={tip}
            onClick={() =>
              send("filed", {
                date,
                ...(cause.trim() ? { causeNumber: cause.trim() } : {}),
              })
            }
          >
            <Send size={15} /> Record the filing
          </button>
        </div>
      )}
      {(p.status === "filed" || p.status === "hearing_set") && (
        <div className="court-form">
          <label>
            Date <input type="date" aria-label={p.status === "filed" ? "Hearing or order date" : "Order date"} value={date} onChange={(e) => setDate(e.target.value)} style={DATE_STYLE} />
          </label>
          {p.status === "filed" && (
            <button className="btn small" type="button" disabled={off} title={tip} onClick={() => send("hearing_set", { date })}>
              <CalendarClock size={15} /> Set the hearing for this date
            </button>
          )}
          <button className="btn small" type="button" disabled={off} title={tip} onClick={() => send("granted", { date })}>
            Granted on this date
          </button>
          <button className="btn small" type="button" disabled={off} title={tip} onClick={() => send("denied", { date })}>
            Denied on this date
          </button>
        </div>
      )}
      <div className="panel-note">
        <p>
          {filedOn && `Filed ${fmtDay(filedOn)}. `}
          {p.hearingOn && `Hearing ${fmtDay(p.hearingOn)} (${whenHearing(asOf, p.hearingOn)}). `}
          {(p.status === "granted" || p.status === "denied") && decided && `${COURT[p.status].text} ${fmtDay(decided.date ?? dayOf(decided.at))}. `}
          <a href={`#/petitions/${encodeURIComponent(p.id)}`}>Open the petition</a> · <a href={`#/cases/${c.caseId}`}>Open the case</a>
        </p>
      </div>
      {p.status === "granted" && <Letters p={p} />}
      <ul className="timeline">
        {p.history.map((h, i) => {
          // A letter after the grant keeps the "granted" status; its note says what happened.
          const same = i > 0 && p.history[i - 1]!.status === h.status && !!h.note;
          const parts = [fmtDay(dayOf(h.at)), ...(same ? [] : [COURT[h.status].text]), ...(h.date && h.date !== dayOf(h.at) ? [fmtDay(h.date)] : []), ...(h.note ? [h.note] : [])];
          return <li key={i}>{parts.join(" · ")}</li>;
        })}
      </ul>
      {error && <p className="err">{error}</p>}
    </div>
  );
}

/**
 * After a grant: the firm's letter to each office the order names, and one for background-check
 * companies (Gov't Code § 411.0851). The clerk sends the order itself; these ask each office to
 * confirm it complied, and the lawyer marks each one sent, then confirmed.
 */
export function Letters({ p, initial }: { p: Petition; initial?: LetterView[] }) {
  const { asOf, recheck, paused } = useApp();
  const [letters, setLetters] = useState<LetterView[] | null>(initial ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = encodeURIComponent(p.id);

  useEffect(() => {
    if (initial) return;
    call<LetterView[]>("GET", `/api/petitions/${id}/letters`).then(setLetters, (e: Error) => setError(e.message));
  }, [id, p.history.length, initial]);

  const mark = async (key: string, event: "sent" | "confirmed") => {
    setBusy(key);
    setError(null);
    try {
      await call("POST", `/api/petitions/${id}/notices`, { key, event, date: asOf });
      recheck();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!letters) return error ? <p className="err">{error}</p> : <p className="muted">Loading the letters…</p>;
  const sent = letters.filter((l) => l.sentOn).length;
  const confirmed = letters.filter((l) => l.confirmedOn).length;
  return (
    <div className="letters">
      <div className="letters-head">
        <h3>Letters after the order</h3>
        <span className="muted">
          {sent} of {letters.length} sent, {confirmed} confirmed
        </span>
      </div>
      <p className="muted">The clerk sends the order to every office it names. The firm's letter asks each one to confirm it complied; mark each as it goes out and as the office answers.</p>
      <ul className="doclist">
        {letters.map((l) => (
          <li key={l.key}>
            <FileText size={16} />
            <span className="doclist-name">{l.to}</span>
            {l.confirmedOn ? <Pill tone="green">Confirmed {fmtDay(l.confirmedOn)}</Pill> : l.sentOn ? <Pill tone="blue">Sent {fmtDay(l.sentOn)}</Pill> : <Pill tone="grey">Not sent</Pill>}
            <a className="btn ghost small" href={`/api/petitions/${id}/letters/${l.key}.pdf`} target="_blank" rel="noreferrer">
              <ExternalLink size={14} /> Open
            </a>
            {!l.sentOn && (
              <button className="btn small" type="button" disabled={!!busy || paused} title={paused ? PAUSED_REASON : undefined} onClick={() => mark(l.key, "sent")}>
                Mark sent
              </button>
            )}
            {l.sentOn && !l.confirmedOn && (
              <button className="btn small" type="button" disabled={!!busy || paused} title={paused ? PAUSED_REASON : undefined} onClick={() => mark(l.key, "confirmed")}>
                Mark confirmed
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="err">{error}</p>}
    </div>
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
