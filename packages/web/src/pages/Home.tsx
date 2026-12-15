import { CalendarClock, CircleCheck, DollarSign, FileSearch, Hand, Play, RefreshCw, ScanText, Scale, TriangleAlert, Upload } from "lucide-react";
import type { Finding } from "@expunction/judge";
import type { CaseView } from "../api.ts";
import {
  addDays,
  chargesOf,
  fmtDay,
  fmtLong,
  fmtShort,
  initials,
  isClosedModel,
  monthDay,
  nameOf,
  offenseLabel,
  plural,
  relative,
  REMEDY,
  sentence,
  topFinding,
  whenText,
} from "../lib.ts";
import { ModelChip, Top, useApp } from "../ui.tsx";

/** Demo setting: the firm's flat fee for one expunction or nondisclosure. */
const FLAT_FEE = 1500;

type Item = { c: CaseView; offense: string; f: Finding };

function collect(cases: CaseView[]) {
  const eligible: Item[] = [];
  const waiting: Item[] = [];
  const todo: Item[] = [];
  for (const c of cases) {
    for (const ch of chargesOf(c)) {
      const offense = offenseLabel(ch);
      for (const f of ch.findings) {
        if (f.status === "eligible") eligible.push({ c, offense, f });
        if (f.status === "waiting") waiting.push({ c, offense, f });
      }
      const top = topFinding(ch);
      if (top && (top.status === "confirm_facts" || top.status === "needs_review" || top.status === "missing_facts")) todo.push({ c, offense, f: top });
    }
  }
  waiting.sort((a, b) => (a.f.eligibleOn ?? "").localeCompare(b.f.eligibleOn ?? ""));
  return { eligible, waiting, todo };
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function Home() {
  const { data, asOf, recheck, checking } = useApp();
  const { cases } = data;
  const { eligible, waiting, todo } = collect(cases);
  const eligibleClients = new Set(eligible.map((i) => i.c.caseId));
  const soon = waiting.filter((i) => i.f.eligibleOn && i.f.eligibleOn <= addDays(asOf, 90));
  const next = soon[0];
  const events = cases
    .slice()
    .sort((a, b) => b.readAt.localeCompare(a.readAt))
    .flatMap((c) => c.events.map((e) => ({ c, e })).reverse());
  const calls = events.length;
  const closed = events.filter(({ e }) => isClosedModel(e.model)).length;

  return (
    <>
      <Top title={`${greeting()}, Ana`} sub={`${fmtLong(asOf)} · ${todo.length ? `${plural(todo.length, "thing")} need${todo.length === 1 ? "s" : ""} you` : "nothing needs you"}`}>
        <a className="btn" href="#/import">
          <Upload size={16} /> Import cases
        </a>
        <button className="btn primary" type="button" onClick={recheck} disabled={checking}>
          {checking ? <RefreshCw size={16} className="spin" /> : <Play size={16} />} Run check
        </button>
      </Top>
      <div className="content">
        <div className="grid-kpi">
          <Kpi label="Eligible now" icon={<CircleCheck size={17} color="#047857" />} tint="#E3F8EF" value={eligibleClients.size} sub="Clients ready to contact" delay={0} />
          <Kpi
            label="Eligible in the next 90 days"
            icon={<CalendarClock size={17} color="#4A31C8" />}
            tint="#F0EDFF"
            value={new Set(soon.map((i) => i.c.caseId)).size}
            sub={next ? `Next: ${nameOf(next.c)} on ${fmtShort(next.f.eligibleOn!, asOf)}` : "None in the next 90 days"}
            delay={80}
          />
          <Kpi label="Needs you" icon={<Hand size={17} color="#B45309" />} tint="#FFF3DC" value={todo.length} sub="Facts to confirm or questions of law" delay={160} />
          <Kpi
            label="Fees at stake"
            icon={<DollarSign size={17} color="#0369A1" />}
            tint="#E2F3FE"
            value={`$${(eligibleClients.size * FLAT_FEE).toLocaleString()}`}
            sub={`${plural(eligibleClients.size, "eligible client")} × $${FLAT_FEE.toLocaleString()} flat fee`}
            delay={240}
          />
        </div>

        <div className="grid-2">
          <section className="card" style={{ animationDelay: "120ms" }}>
            <div className="card-head">
              <div>
                <h2>Needs you</h2>
                <p>Nothing reaches a client until you approve it</p>
              </div>
              <span className="right pill tone-amber">{todo.length} waiting</span>
            </div>
            <div className="rows">
              {todo.length === 0 && <div className="empty">Nothing to confirm or decide right now.</div>}
              {todo.map(({ c, offense, f }) => (
                <TodoRow key={`${c.caseId}-${offense}-${f.remedy}`} c={c} offense={offense} f={f} />
              ))}
            </div>
          </section>

          <section className="card" style={{ animationDelay: "180ms" }}>
            <div className="card-head">
              <div>
                <h2>Becoming eligible</h2>
                <p>Each result opens by itself on its date</p>
              </div>
            </div>
            <div className="rows">
              {waiting.length === 0 && <div className="empty">No waiting periods running.</div>}
              {waiting.slice(0, 6).map(({ c, offense, f }) => {
                const md = monthDay(f.eligibleOn!);
                return (
                  <a key={`${c.caseId}-${offense}-${f.remedy}`} className="row" href={`#/cases/${c.caseId}`}>
                    <span className="datebox">
                      <small>{md.month}</small>
                      <b className="num">{md.day}</b>
                    </span>
                    <span className="row-main">
                      <span className="row-title">{nameOf(c)}</span>
                      <span className="row-sub" style={{ display: "block" }}>
                        {REMEDY[f.remedy]} · {f.rule.title}
                      </span>
                    </span>
                    <span className="pill tone-violet">{relative(asOf, f.eligibleOn!)}</span>
                  </a>
                );
              })}
            </div>
          </section>
        </div>

        <div className="grid-2">
          <section className="card" style={{ animationDelay: "240ms" }}>
            <div className="card-head">
              <div>
                <h2>Eligible now</h2>
                <p>Every result rests on facts quoted from a court document</p>
              </div>
            </div>
            <div className="rows">
              {eligible.length === 0 && <div className="empty">No one is eligible as of {fmtDay(asOf)}.</div>}
              {eligible.map(({ c, offense, f }) => (
                <a key={`${c.caseId}-${offense}-${f.remedy}`} className="row" href={`#/cases/${c.caseId}`}>
                  <span className="avatar">{initials(nameOf(c))}</span>
                  <span className="row-main">
                    <span className="row-title">{nameOf(c)}</span>
                    <span className="row-sub" style={{ display: "block" }}>
                      {REMEDY[f.remedy]} · {offense} · {whenText(f, asOf).replace(/^./, (s) => s.toLowerCase())}
                    </span>
                  </span>
                  <span className="chip">{f.rule.cite}</span>
                </a>
              ))}
            </div>
          </section>

          <section className="card" style={{ animationDelay: "300ms" }}>
            <div className="card-head">
              <div>
                <h2>AI activity</h2>
                <p>Every AI step shows the model that ran it</p>
              </div>
              <span className="right pill tone-green">
                <span className="live-dot" /> {calls ? Math.round(((calls - closed) / calls) * 100) : 100}% open models
              </span>
            </div>
            <div className="rows">
              {events.slice(0, 7).map(({ c, e }, i) => (
                <div key={i} className="row">
                  <span className="row-icon" style={{ background: e.step === "classify" ? "#F0EDFF" : "#E2F3FE" }}>
                    {e.step === "classify" ? <ScanText size={16} color="#4A31C8" /> : <FileSearch size={16} color="#0369A1" />}
                  </span>
                  <span className="row-main">
                    <span className="row-title clip" style={{ fontWeight: 500 }}>
                      {e.step === "classify" ? "Sorted" : "Read facts from"} {e.target}
                    </span>
                    <span className="row-sub" style={{ display: "block" }}>
                      {nameOf(c)} · {(e.ms / 1000).toFixed(1)} s · {fmtShort(c.readAt.slice(0, 10), asOf)}
                    </span>
                  </span>
                  <ModelChip model={e.model} />
                </div>
              ))}
              <div className="row" style={{ fontSize: 12.5, color: "var(--muted)" }}>
                <Scale size={15} /> {plural(calls, "AI call")} read {plural(cases.length, "case")}. The eligibility rules run in code: {data.judgedInMs} ms, no AI.
              </div>
            </div>
          </section>
        </div>

        <Funnel />
      </div>
    </>
  );
}

/** Screened to granted: where every client stands, from the firm's records. */
function Funnel() {
  const { data } = useApp();
  const cs = data.cases;
  const reached = (stages: string[]) => cs.filter((c) => stages.includes(c.lead.stage)).length;
  const after = (i: number) => STAGES.slice(i);
  const rows = [
    { label: "Screened", n: cs.length, href: "#/library" },
    { label: "Have a result to offer", n: cs.filter((c) => c.lead.canContact).length, href: "#/outreach" },
    { label: "Emailed", n: reached(after(2)), href: "#/inbox" },
    { label: "Confirmed identity", n: reached(after(4)), href: "#/leads" },
    { label: "Said yes", n: reached(after(5)), href: "#/leads" },
    { label: "Paid", n: reached(after(6)), href: "#/payments" },
    { label: "Filed in court", n: reached(after(8)), href: "#/court" },
    { label: "Granted", n: reached(["granted"]), href: "#/court" },
  ];
  const max = Math.max(1, rows[0]!.n);
  return (
    <section className="card" style={{ animationDelay: "360ms" }}>
      <div className="card-head">
        <div>
          <h2>From file to order</h2>
          <p>Where every client stands. Each step moves by itself as clients act in the portal and you update the court tracker.</p>
        </div>
      </div>
      <div className="funnel">
        {rows.map((r) => (
          <a key={r.label} className="funnel-row" href={r.href} style={{ color: "inherit" }}>
            <span>{r.label}</span>
            <span className="funnel-bar">
              <span style={{ width: `${(r.n / max) * 100}%`, minWidth: r.n ? 4 : 0 }} />
            </span>
            <b className="num" style={{ textAlign: "right" }}>
              {r.n}
            </b>
          </a>
        ))}
      </div>
    </section>
  );
}

/** Lead stages in order; "denied" counts as filed. */
const STAGES = ["new", "drafted", "contacted", "opened", "verified", "said_yes", "paid", "petition", "filed", "hearing_set", "granted", "denied"];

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

function TodoRow({ c, offense, f }: Item) {
  const { asOf } = useApp();
  const name = nameOf(c);
  let title: string;
  let sub: string;
  let action: string;
  if (f.status === "confirm_facts") {
    title = `Confirm ${plural(f.unconfirmed.length, "fact")} read from scans: ${name}`;
    sub = `${offense} · ${whenText(f, asOf)}`;
    action = "Review";
  } else if (f.status === "needs_review") {
    title = `Your call on ${REMEDY[f.remedy].toLowerCase()}: ${name}`;
    sub = sentence(f.review[0] ?? offense);
    action = "Decide";
  } else {
    title = `Missing ${f.missing.join(", ")}: ${name}`;
    sub = `${offense} · find the document that shows it`;
    action = "Open";
  }
  return (
    <div className="row">
      <span className="row-icon" style={{ background: "#FFF3DC" }}>
        {f.status === "missing_facts" ? <TriangleAlert size={16} color="#B45309" /> : <Hand size={16} color="#B45309" />}
      </span>
      <span className="row-main">
        <span className="row-title">{title}</span>
        <span className="row-sub" style={{ display: "block" }}>
          {sub}
        </span>
      </span>
      <a className="btn small" href={`#/cases/${c.caseId}`}>
        {action}
      </a>
    </div>
  );
}
